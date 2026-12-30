// Every picture ever drawn, kept or not, and why not: what a person looks at to see what goes wrong most, and to ask
// for better. Nothing here is deleted by the app, but a child who was not fully dressed, whose place stays.

import type { Database } from "../db/database.ts";
import { placeIn } from "../recipe/places.ts";
import { peopleIn } from "../recipe/prompt.ts";
import { recipeVersion } from "../recipe/recipes.ts";
import { type About, batchOf, type Candidate, CLOSED, drawnCandidate, drawnCandidates, sceneById } from "./batches.ts";
import { type Defect, defectsOf } from "./checks.ts";

/**
 * What became of a picture. `kept` was approved, `rejected` by a person, `aside` drawn again after the check flagged
 * it, `passed` left for another one or left aside, `waiting` is still to decide, and `deleted` was not fully dressed.
 */
export const OUTCOMES = ["kept", "waiting", "rejected", "aside", "passed", "deleted"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const isOutcome = (value: unknown): value is Outcome => (OUTCOMES as readonly unknown[]).includes(value);

export type Past = Candidate & {
	outcome: Outcome;
	/** What a person rejected it for, or else what the reviewer flagged. */
	defects: readonly Defect[];
	/** What was asked for, or `undefined` for a proposal, which has its draft. */
	concept: { id: number; label: string } | undefined;
	draftId: number | null;
	/** Whom of the family, or which place, a proposal shows, when it is not the child. */
	about: Pick<About, "subject" | "name"> | undefined;
};

type Origin = {
	conceptId: number | null;
	label: string | null;
	draftId: number | null;
	subject: About["subject"] | null;
	name: string | null;
	settled: number;
};

/** Where the pictures of a batch come from. It is settled once a person is done with it. */
const ORIGIN = `SELECT batches.id, concept_id AS conceptId, concepts.label, draft_id AS draftId, subject, drafts.name,
		${CLOSED} AS settled
	FROM batches LEFT JOIN concepts ON concepts.id = batches.concept_id LEFT JOIN drafts ON drafts.id = batches.draft_id`;

function outcomeOf({ state, decision, replaced }: Candidate, settled: boolean): Outcome {
	if (state === "deleted") {
		return "deleted";
	}
	if (decision !== null) {
		return decision === "approved" ? "kept" : "rejected";
	}
	if (replaced) {
		return "aside";
	}
	return settled ? "passed" : "waiting";
}

const past = (candidate: Candidate, { conceptId, label, draftId, subject, name, settled }: Origin): Past => ({
	...candidate,
	outcome: outcomeOf(candidate, settled === 1),
	defects: candidate.reason === null ? defectsOf(candidate.checks) : [candidate.reason],
	concept: conceptId === null || label === null ? undefined : { id: conceptId, label },
	draftId,
	about: subject === null || name === null ? undefined : { subject, name },
});

/** Every picture drawn, the latest first. */
export function pastPictures(db: Database): Past[] {
	const batches = new Map(db.all<Origin & { id: number }>(ORIGIN).map((batch) => [batch.id, batch]));
	return drawnCandidates(db).flatMap((candidate) => {
		const batch = batches.get(candidate.batchId);
		return batch === undefined ? [] : past(candidate, batch);
	});
}

/** One of them, by its candidate's id. */
export function pastPicture(db: Database, id: number): Past | undefined {
	const candidate = drawnCandidate(db, id);
	const batch = candidate && db.get<Origin>(`${ORIGIN} WHERE batches.id = :id`, { id: candidate.batchId });
	return batch && past(candidate, batch);
}

/** A picture that went with a request, for the look of whom or of where it shows. The child of the bank has no name. */
export type Reference = { pictureId: number; name: string | undefined };

/** The pictures of whom and of where that went with the request for one that was drawn. */
export function referencesOf(db: Database, { batchId, sceneId, referenceId, sent, concept }: Past): Reference[] {
	if (concept === undefined) {
		return [];
	}
	const scene = sceneById(db, sceneId ?? 0)?.text ?? "";
	const character = recipeVersion(db, batchOf(db, batchId)?.recipeVersion ?? 0)?.character;
	const people = character === undefined ? [] : [...peopleIn(scene, character)];
	const names = new Map(people.map(([word, { name }]) => [word, name]));
	names.set("place", placeIn(db, scene)?.name ?? "");
	return [
		...(referenceId === null ? [] : [{ pictureId: referenceId, name: undefined }]),
		...Object.entries(sent).map(([word, pictureId]) => ({ pictureId, name: names.get(word) ?? "" })),
	];
}
