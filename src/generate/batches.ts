// The rows of the generation: batches, their scenes and their candidates. The harness (`harness.ts`) moves them on, the
// studio shows them, and what a person decides is written here.

import { addCard, type Card, cardToReplace, conceptOf, takeBackCard } from "../bank/bank.ts";
import { NameTaken, Refused } from "../bank/refused.ts";
import type { Database } from "../db/database.ts";
import type { Text } from "../i18n.ts";
import { changePlace, places } from "../recipe/places.ts";
import type { Scene } from "../recipe/prompt.ts";
import { addRecipe, type Character, currentRecipe, type Role, storedCharacter } from "../recipe/recipes.ts";
import type { SpokenLanguage } from "../shared/speech/index.ts";
import { type Checks, type Defect, failed, isFaulty } from "./checks.ts";

export type SceneRow = Scene & { id: number; number: number; source: "starter" | "writer" | "person" | "tightened" };

/** Whom a person chose to be with the child, by their numbers in the recipe, and where, by the name of the place. */
export type Company = { [role in Role]?: readonly number[] } & { place?: string };

export type Batch = {
	id: number;
	conceptId: number | null;
	draftId: number | null;
	sceneId: number | null;
	recipeVersion: number | null;
	photoId: number | null;
	parentId: number | null;
	/** Chosen for its scenes. Otherwise the adults take turns, and another child is there when the words name them. */
	company: Company;
	instruction: string | null;
	/** What a person asked for in their own words: the whole picture, or a change to the one it starts from. */
	asked: string | null;
	/** A picture it starts from that is no candidate's: its composition is kept, or it is the one to change. */
	modelId: number | null;
	/** 1 once the scene says what was asked to be changed, and not what the picture showed before. */
	revised: 0 | 1;
	wanted: number;
	state: "running" | "paused" | "done";
	problem: Text | null;
};

/** Why a batch stops at an abstract word before anything is drawn: a sign may say it better than a picture. */
export const SUGGESTION = "abstractWord" satisfies Text;
export const isSuggestion = ({ problem }: Batch): boolean => problem === SUGGESTION;

export type Candidate = {
	id: number;
	batchId: number;
	round: number;
	place: number;
	sceneId: number | null;
	state: "waiting" | "drawn" | "ready" | "failed" | "deleted";
	pictureId: number | null;
	provider: string | null;
	model: string | null;
	prompt: string | null;
	referenceId: number | null;
	/** The pictures of the family and of the place that went with its request, by the words its scene has for them. */
	sent: Readonly<Record<string, number>>;
	cost: number;
	checks: Checks | undefined;
	problem: Text | null;
	decision: "approved" | "rejected" | null;
	reason: Defect | null;
	/** Another picture of the same idea counts in its place: a later one, unless there is nothing of that one to see. */
	replaced: boolean;
	drawnAt: string | null;
};

const now = () => new Date().toISOString();

const SCENE = "SELECT id, number, text, with_character AS withCharacter, source FROM scenes";
type SceneRecord = Omit<SceneRow, "withCharacter"> & { withCharacter: number };
const sceneRow = (row: SceneRecord): SceneRow => ({ ...row, withCharacter: row.withCharacter === 1 });

export function sceneById(db: Database, id: number): SceneRow | undefined {
	const row = db.get<SceneRecord>(`${SCENE} WHERE id = :id`, { id });
	return row === undefined ? undefined : sceneRow(row);
}

/** Every scene a concept had, the latest first. */
export function scenesOf(db: Database, conceptId: number): SceneRow[] {
	return db
		.all<SceneRecord>(`${SCENE} WHERE concept_id = :conceptId ORDER BY number DESC`, { conceptId })
		.map(sceneRow);
}

/**
 * The scene a concept's pictures are drawn from now: its last batch's, since a person may go back to an earlier one. A
 * scene that the writer wrote for a change is only about that picture, which the person may not want.
 */
export function currentScene(db: Database, conceptId: number): SceneRow | undefined {
	const row = db.get<{ sceneId: number }>(
		`SELECT scene_id AS sceneId FROM batches
		 WHERE concept_id = :conceptId AND scene_id IS NOT NULL AND instruction IS NULL AND revised = 0
		 ORDER BY id DESC LIMIT 1`,
		{ conceptId },
	);
	if (row !== undefined) {
		return sceneById(db, row.sceneId);
	}
	const changed = db.all<{ sceneId: number }>(
		"SELECT scene_id AS sceneId FROM batches WHERE concept_id = :conceptId AND revised = 1",
		{ conceptId },
	);
	return scenesOf(db, conceptId).find(({ id }) => !changed.some(({ sceneId }) => sceneId === id));
}

/** Keeps `scene` as the concept's next, or gives the one that already says the same. */
export function keepScene(db: Database, conceptId: number, scene: Scene, source: SceneRow["source"]): number {
	const kept = scenesOf(db, conceptId);
	const same = kept.find(({ text, withCharacter }) => text === scene.text && withCharacter === scene.withCharacter);
	return (
		same?.id ??
		db.insert(
			`INSERT INTO scenes (concept_id, number, text, with_character, source, created_at)
			 VALUES (:conceptId, :number, :text, :withCharacter, :source, :now)`,
			{
				conceptId,
				number: (kept[0]?.number ?? 0) + 1,
				text: scene.text,
				withCharacter: scene.withCharacter ? 1 : 0,
				source,
				now: now(),
			},
		)
	);
}

const BATCH = `SELECT id, concept_id AS conceptId, draft_id AS draftId, scene_id AS sceneId,
	recipe_version AS recipeVersion, photo_id AS photoId, parent_id AS parentId, company, instruction, asked,
	model_id AS modelId, revised, wanted, state, problem
	FROM batches`;
type BatchRecord = Omit<Batch, "company"> & { company: string | null };
const batchRow = ({ company, ...row }: BatchRecord): Batch => ({
	...row,
	company: company === null ? {} : (JSON.parse(company) as Company),
});
const batchRows = (db: Database, where: string, values = {}): Batch[] =>
	db.all<BatchRecord>(`${BATCH} WHERE ${where}`, values).map(batchRow);

/** `company` as a batch keeps it: `null` when nothing was chosen. */
export function companyKept({ adult = [], sibling = [], place = "" }: Company): string | null {
	const chosen = {
		...(adult.length > 0 && { adult }),
		...(sibling.length > 0 && { sibling }),
		...(place !== "" && { place }),
	};
	return Object.keys(chosen).length === 0 ? null : JSON.stringify(chosen);
}

/** Whether a batch changes a picture that is there, rather than draw a scene. */
export const isEdit = ({ instruction, modelId, asked }: Batch): boolean =>
	instruction !== null || (modelId !== null && asked !== null);

/** Whether a batch starts from a picture whose composition a person approved, which another scene would lose. */
const startsFromPicture = (batch: Batch): boolean => isEdit(batch) || batch.modelId !== null;

/** Whether an idea is drawn once more, from a scene that avoids what the reviewer found. */
export const isRedrawn = (batch: Batch, { checks, round, sceneId }: Candidate): boolean =>
	isFaulty(checks) && round === 1 && sceneId !== null && batch.conceptId !== null && !startsFromPicture(batch);

export const batchOf = (db: Database, id: number): Batch | undefined => batchRows(db, "id = :id", { id })[0];

/** A concept's batches, the latest first. */
export const batchesOf = (db: Database, conceptId: number): Batch[] =>
	batchRows(db, "concept_id = :conceptId ORDER BY id DESC", { conceptId });

export const draftBatches = (db: Database, draftId: number): Batch[] =>
	batchRows(db, "draft_id = :draftId ORDER BY id DESC", { draftId });

export const runningBatches = (db: Database): Batch[] => batchRows(db, "state = 'running' ORDER BY id");

const REPLACED = `EXISTS (SELECT 1 FROM candidates AS other
	WHERE other.batch_id = candidates.batch_id AND other.place = candidates.place
		AND (other.state NOT IN ('failed', 'deleted'), other.round)
			> (candidates.state NOT IN ('failed', 'deleted'), candidates.round))`;
const CANDIDATE = `SELECT id, batch_id AS batchId, round, place, scene_id AS sceneId, state, picture_id AS pictureId,
	provider, model, prompt, reference_id AS referenceId, sent, cost, checks, problem, decision, reason,
	drawn_at AS drawnAt, ${REPLACED} AS replaced FROM candidates`;
type CandidateRecord = Omit<Candidate, "sent" | "checks" | "replaced"> & {
	sent: string | null;
	checks: string | null;
	replaced: number;
};
const candidate = (row: CandidateRecord): Candidate => ({
	...row,
	sent: row.sent === null ? {} : (JSON.parse(row.sent) as Record<string, number>),
	checks: row.checks === null ? undefined : (JSON.parse(row.checks) as Checks),
	replaced: row.replaced === 1,
});

export function candidateOf(db: Database, id: number): Candidate | undefined {
	const row = db.get<CandidateRecord>(`${CANDIDATE} WHERE id = :id`, { id });
	return row === undefined ? undefined : candidate(row);
}

/** The candidate that picture `pictureId` was drawn for, when it was drawn here. */
export function candidateOfPicture(db: Database, pictureId: number): Candidate | undefined {
	const row = db.get<CandidateRecord>(`${CANDIDATE} WHERE picture_id = :pictureId`, { pictureId });
	return row === undefined ? undefined : candidate(row);
}

const DRAWN = `${CANDIDATE} WHERE state IN ('drawn', 'ready', 'deleted')`;

/** Every candidate that got a picture, one deleted since included, the latest first. */
export function drawnCandidates(db: Database): Candidate[] {
	return db.all<CandidateRecord>(`${DRAWN} ORDER BY id DESC`).map(candidate);
}

export function drawnCandidate(db: Database, id: number): Candidate | undefined {
	const row = db.get<CandidateRecord>(`${DRAWN} AND id = :id`, { id });
	return row === undefined ? undefined : candidate(row);
}

/**
 * Whether a person is done with a batch: they left it aside, or added one of its pictures or of a later one's. For a word
 * they were told to sign, a card of their own does too.
 */
export const CLOSED = `(batches.dropped_at IS NOT NULL
	OR EXISTS (SELECT 1 FROM candidates AS approved JOIN batches AS later ON later.id = approved.batch_id
		WHERE approved.decision = 'approved' AND later.id >= batches.id
			AND later.concept_id IS batches.concept_id AND later.draft_id IS batches.draft_id)
	OR (batches.problem IS '${SUGGESTION}' AND EXISTS (SELECT 1 FROM cards
		WHERE cards.concept_id = batches.concept_id AND cards.approved_at >= batches.created_at)))`;

/** The batch that suggests a sign, while it is the last thing asked for a word: `batches` are the word's, the latest first. */
export const suggestionOf = ([latest]: readonly Batch[]): Batch | undefined =>
	latest !== undefined && isSuggestion(latest) ? latest : undefined;

/** The batches of a concept that nobody is done with, the latest first. */
export const openBatches = (db: Database, conceptId: number): Batch[] =>
	batchRows(db, `concept_id = :conceptId AND NOT ${CLOSED} ORDER BY id DESC`, { conceptId });

/** How good a candidate looks to the reviewer: 0 for no flag, and one not checked comes after those. */
function rank({ state, checks }: Candidate): number {
	if (state !== "ready" && state !== "drawn") {
		return state === "waiting" ? 90 : 100;
	}
	return checks === undefined ? 0.5 : failed(checks).length;
}

/** A batch's candidates, best first. */
export function candidatesOf(db: Database, batchId: number): Candidate[] {
	return db
		.all<CandidateRecord>(`${CANDIDATE} WHERE batch_id = :batchId ORDER BY round, place`, { batchId })
		.map(candidate)
		.sort((a, b) => rank(a) - rank(b));
}

/** What a batch's pictures and their checks cost. */
export const costOf = (candidates: readonly Candidate[]): number => candidates.reduce((sum, { cost }) => sum + cost, 0);

/** How long a try that gave no picture at all stays in the list: long enough to be seen. */
const FAILURE_MS = 7 * 24 * 60 * 60 * 1000;

/** A concept that waits for a person. `drawing`: something of it is still being drawn. */
export type ToReview = { id: number; label: string; drawing: boolean };

/**
 * The concepts that wait for a person: pictures to decide on, a word that a sign would say better, or a try that stopped
 * or gave none. Those one can decide on come before those being drawn, and the latest first.
 */
export function toReview(db: Database, at: number = Date.now()): ToReview[] {
	return db
		.all<{ id: number; label: string; drawing: number }>(
			`SELECT concepts.id, concepts.label, max(batches.state = 'running') AS drawing,
				max(candidates.state IN ('drawn', 'ready') AND candidates.decision IS NULL AND NOT ${REPLACED}) AS undecided,
				max(batches.state IN ('running', 'paused')) AS unfinished,
				max(batches.created_at > :since
					AND batches.id = (SELECT max(id) FROM batches AS last WHERE last.concept_id = concepts.id)
					AND NOT EXISTS (SELECT 1 FROM candidates AS seen
						WHERE seen.batch_id = batches.id AND seen.picture_id IS NOT NULL)) AS failed
			 FROM batches JOIN concepts ON concepts.id = batches.concept_id
				LEFT JOIN candidates ON candidates.batch_id = batches.id
			 WHERE NOT ${CLOSED}
			 GROUP BY concepts.id HAVING undecided OR unfinished OR failed ORDER BY drawing, max(batches.id) DESC`,
			{ since: new Date(at - FAILURE_MS).toISOString() },
		)
		.map(({ id, label, drawing }) => ({ id, label, drawing: drawing === 1 }));
}

/** Those a person can decide on now: nothing more is on its way for them. */
export const toChoose = (db: Database): ToReview[] => toReview(db).filter(({ drawing }) => !drawing);

/**
 * A person adds a candidate to the bank: `by` is that person. When there is a card of that name, which it may have got
 * since the page was drawn, they are asked before it is `replaced`. Gives that one, and the new card's id.
 */
export function approve(
	db: Database,
	id: number,
	{ by, replace }: { by: string; replace: boolean },
	language: SpokenLanguage,
): { cardId: number; replaced: Card | undefined } {
	return db.transaction(() => {
		const chosen = candidateOf(db, id);
		const batch = chosen === undefined ? undefined : batchOf(db, chosen.batchId);
		const concept = batch?.conceptId == null ? undefined : conceptOf(db, batch.conceptId);
		if (chosen?.state !== "ready" || chosen.pictureId === null || batch === undefined || concept === undefined) {
			throw new Refused("gone");
		}
		const replaced = cardToReplace(db, concept, language);
		if (replaced !== undefined && !replace) {
			throw new NameTaken(replaced.label);
		}
		const cardId = addCard(
			db,
			{
				conceptId: concept.id,
				pictureId: chosen.pictureId,
				source: "candidate",
				candidateId: id,
				by,
				replace,
				recipeVersion: batch.recipeVersion ?? undefined,
			},
			language,
		);
		db.run(
			"UPDATE candidates SET decision = 'approved', reason = NULL, decided_by = :by, decided_at = :now WHERE id = :id",
			{ id, by, now: now() },
		);
		dropPhotos(db, concept.id);
		return { cardId, replaced };
	});
}

/**
 * Takes back a card a person just added. A picture drawn here waits for them again, unless it was that of another card
 * before: gives the concept it was drawn for, or `undefined`.
 */
export function takeBack(db: Database, cardId: number, language: SpokenLanguage): number | undefined {
	return db.transaction(() => {
		const { candidateId } = takeBackCard(db, cardId, language);
		const waits = db.run(
			`UPDATE candidates SET decision = NULL, reason = NULL, decided_by = NULL, decided_at = NULL
			 WHERE id = :candidateId AND decision = 'approved'
				AND NOT EXISTS (SELECT 1 FROM cards WHERE candidate_id = :candidateId)`,
			{ candidateId },
		);
		return waits === 0
			? undefined
			: db.get<{ conceptId: number }>(
					`SELECT concept_id AS conceptId FROM candidates JOIN batches ON batches.id = batch_id
					 WHERE candidates.id = :candidateId`,
					{ candidateId },
				)?.conceptId;
	});
}

/** A person wants none of a concept's new pictures: they wait no more. Those still being drawn are not theirs to judge yet. */
export function leaveAside(db: Database, conceptId: number): void {
	db.transaction(() => {
		const open = openBatches(db, conceptId);
		if (open.length === 0 || open.some(({ state }) => state === "running")) {
			throw new Refused("gone");
		}
		db.run(`UPDATE batches SET dropped_at = :now WHERE concept_id = :conceptId AND NOT ${CLOSED}`, {
			conceptId,
			now: now(),
		});
		dropPhotos(db, conceptId);
	});
}

/** Takes that back: the pictures left aside last wait again. */
export function takeUpAgain(db: Database, conceptId: number): void {
	db.run(
		`UPDATE batches SET dropped_at = NULL WHERE concept_id = :conceptId AND dropped_at =
			(SELECT max(dropped_at) FROM batches WHERE concept_id = :conceptId)`,
		{ conceptId },
	);
}

/**
 * Whose picture a draft proposes when it is not the child's: someone of the family, or a place, by their number, as they
 * were called and described when it was asked for.
 */
export type About = { subject: Role | "place"; id: number; name: string; description: string };
/**
 * Pictures being tried, of which one is chosen: those of a new character, or of what it is `about`, with the picture the
 * family gave to draw them from, if any, or else the page that shows them already, if any.
 */
export type Draft = {
	character: Character;
	style: string;
	drawingId: number | null;
	about: About | undefined;
	modelId: number | null;
};

type DraftRecord = Pick<Draft, "style" | "drawingId" | "modelId"> & {
	character: string;
	subject: About["subject"] | null;
	subjectId: number;
	name: string;
	description: string;
};

export function draftOf(db: Database, id: number): Draft | undefined {
	const row = db.get<DraftRecord>(
		`SELECT character, style, drawing_id AS drawingId, model_id AS modelId, subject, subject_id AS subjectId, name,
			description FROM drafts WHERE id = :id`,
		{ id },
	);
	if (row === undefined) {
		return undefined;
	}
	const { character, subject, subjectId, name, description, ...draft } = row;
	const about = subject === null ? undefined : { subject, id: subjectId, name, description };
	return { ...draft, character: storedCharacter(character), about };
}

/** The last pictures proposed for someone or a place, unless they were described in other words. */
export const lastDraftOf = (db: Database, { subject, id, description }: Omit<About, "name">): number | undefined =>
	db.get<{ id: number }>(
		`SELECT id FROM drafts WHERE subject = :subject AND subject_id = :id AND description = :description
		 ORDER BY id DESC LIMIT 1`,
		{ subject, id, description },
	)?.id;

/** Whether pictures were proposed for them already, in the same words. A try whose drawings all failed gave none. */
export const wasProposed = (db: Database, { subject, id, description }: Omit<About, "name">): boolean =>
	db.get(
		`SELECT 1 FROM drafts JOIN batches ON batches.draft_id = drafts.id JOIN candidates ON candidates.batch_id = batches.id
		 WHERE subject = :subject AND subject_id = :id AND description = :description AND candidates.state <> 'failed'
		 LIMIT 1`,
		{ subject, id, description },
	) !== undefined;

/**
 * What a picture that the family gave, to draw someone or a place from, is called among those sent. Its number stays there
 * once it is deleted.
 */
export const GIVEN = "given";

/** Whether the picture of someone or of a place was drawn from one the family gave: it shows more than their words say. */
export const isFromGiven = (db: Database, pictureId: number): boolean =>
	candidateOfPicture(db, pictureId)?.sent[GIVEN] !== undefined;

/** Gives what a draft is `about` the picture `pictureId`, with the words it was drawn from. */
function giveTheirs(db: Database, { subject, id, description }: About, pictureId: number, by: string): void {
	if (subject === "place") {
		const place = places(db).find((one) => one.id === id);
		if (place === undefined) {
			throw new Refused("gone");
		}
		changePlace(db, id, { name: place.name, description, pictureId });
		return;
	}
	const character = currentRecipe(db)?.character;
	const people = character?.[`${subject}s`];
	if (character === undefined || people?.some((one) => one.id === id) !== true) {
		throw new Refused("gone");
	}
	const now = people.map((one) => (one.id === id ? { ...one, description, pictureId } : one));
	addRecipe(db, { character: { ...character, [`${subject}s`]: now }, by });
}

/**
 * The owner chooses a proposal. A new character's becomes the reference of a new version of the recipe. That of someone of
 * the family, or of a place, goes from then on with each request that shows them. What the family gave to draw it from is
 * deleted.
 */
export function chooseProposal(db: Database, draftId: number, candidateId: number, by: string): void {
	db.transaction(() => {
		const chosen = candidateOf(db, candidateId);
		const draft = draftOf(db, draftId);
		if (
			chosen?.state !== "ready" ||
			chosen.pictureId === null ||
			draft === undefined ||
			batchOf(db, chosen.batchId)?.draftId !== draftId
		) {
			throw new Refused("gone");
		}
		if (draft.about === undefined) {
			// Only the child is new: the family and the style may have changed since the portraits were asked for.
			const { adults, siblings } = currentRecipe(db)?.character ?? draft.character;
			addRecipe(db, { character: { ...draft.character, adults, siblings }, referenceId: chosen.pictureId, by });
		} else {
			giveTheirs(db, draft.about, chosen.pictureId, by);
		}
		db.run("UPDATE candidates SET decision = 'approved', decided_by = :by, decided_at = :now WHERE id = :candidateId", {
			candidateId,
			by,
			now: now(),
		});
		// Those drawn again had a copy of it, and there may have been others.
		const { subject = null, id = null } = draft.about ?? {};
		dropDrawings(db, "subject IS :subject AND subject_id IS :id", { subject, id });
	});
}

/** How long what a person lent to draw from, a photo or a drawing, waits for them to decide. */
const LENT_MS = 24 * 60 * 60 * 1000;

/**
 * Gives up what is still to draw in the batches that `which` picks, whose photo or drawing is about to go: without it,
 * the picture would be of a place that is not theirs. One that is on its way is kept when it comes.
 */
function giveUp(db: Database, which: string, values: Record<string, string | number>): void {
	const unfinished = `SELECT id FROM batches WHERE state <> 'done' AND ${which}`;
	db.run(
		`INSERT INTO candidates (batch_id, round, place, scene_id, state, problem)
		 SELECT id, 1, 1, scene_id, 'failed', 'problemLentGone' FROM batches
		 WHERE id IN (${unfinished}) AND NOT EXISTS (SELECT 1 FROM candidates WHERE batch_id = batches.id)`,
		values,
	);
	db.run(
		`UPDATE candidates SET state = 'failed', problem = 'problemLentGone'
		 WHERE state = 'waiting' AND batch_id IN (${unfinished})`,
		values,
	);
}

function dropPhotosWhere(db: Database, which: string, values: Record<string, string | number>): void {
	db.transaction(() => {
		const batches = `photo_id IN (SELECT id FROM photos WHERE ${which})`;
		giveUp(db, batches, values);
		// A place has nobody in it to check, and a fault found now could not be drawn again.
		db.run(
			`UPDATE candidates SET state = 'ready', problem = 'problemUnchecked'
			 WHERE state = 'drawn' AND batch_id IN (SELECT id FROM batches WHERE ${batches})`,
			values,
		);
		db.run(`DELETE FROM photos WHERE ${which}`, values);
	});
}

/** Deletes a concept's photos, once a person is done with its pictures. */
export function dropPhotos(db: Database, conceptId: number): void {
	dropPhotosWhere(db, "id IN (SELECT photo_id FROM batches WHERE concept_id = :conceptId)", { conceptId });
}

/** Deletes the pictures the family gave to draw the proposals from of the drafts that `which` picks. */
function dropDrawings(db: Database, which: string, values: Record<string, string | number | null>): void {
	const drafts = db.all<{ id: number; drawingId: number }>(
		`SELECT id, drawing_id AS drawingId FROM drafts WHERE drawing_id IS NOT NULL AND ${which}`,
		values,
	);
	for (const { id, drawingId } of drafts) {
		giveUp(db, "draft_id = :id", { id });
		db.run("UPDATE candidates SET reference_id = NULL WHERE reference_id = :drawingId", { drawingId });
		db.run("UPDATE drafts SET drawing_id = NULL WHERE id = :id", { id });
		db.run("DELETE FROM pictures WHERE id = :drawingId", { drawingId });
	}
}

/** Deletes the photos and the drawings nobody decided about in a day. */
export function dropOldLoans(db: Database, at: number = Date.now()): void {
	const before = new Date(at - LENT_MS).toISOString();
	db.transaction(() => {
		dropPhotosWhere(db, "created_at < :before", { before });
		dropDrawings(db, "created_at < :before", { before });
	});
}
