// The harness: one click makes a batch, which then runs by itself. The writer makes the scene, the app builds the
// request from the recipe, each picture comes and is checked, one with a fault is drawn once more, and it stops.
// The studio and the command line both use it, on the same rules.
//
// A batch is a few rows that say how far it is, so running it again goes on from there: what stopped it, a restart
// or the daily limit, costs no picture that was received.

import {
	type Concept,
	changeConceptAliases,
	changeKind,
	chosenKind,
	conceptOf,
	describeConcept,
	findConcept,
	type Kind,
	keepConcept,
} from "../bank/bank.ts";
import { type Bytes, keepPicture, modelPicture, type Picture, withoutMetadata } from "../bank/pictures.ts";
import { Refused } from "../bank/refused.ts";
import { LimitReached, type Spending } from "../bank/spending.ts";
import type { Database } from "../db/database.ts";
import type { Text } from "../i18n.ts";
import { isAboutSwimming, neverWithAChild } from "../recipe/decency.ts";
import {
	describePlace,
	hasPlace,
	keepPlace,
	knownPlaces,
	placed,
	placeNamed,
	withoutPlace,
	withPlace,
} from "../recipe/places.ts";
import {
	characterPrompt,
	clothesIn,
	fixPrompt,
	hasRelative,
	picturePrompt,
	relativeIn,
	type Scene,
	sceneOf,
	withAnyone,
	withRelative,
	wordsFor,
} from "../recipe/prompt.ts";
import {
	type Character,
	characterOf,
	currentRecipe,
	type Recipe,
	type Role,
	recipeVersion,
	starterConcepts,
	styleOf,
} from "../recipe/recipes.ts";
import { keepWording, wordingOf } from "../recipe/wording.ts";
import { ProviderFailed } from "../shared/request.ts";
import { compared, type SpokenLanguage } from "../shared/speech/index.ts";
import {
	type Batch,
	batchesOf,
	batchOf,
	type Candidate,
	candidateOf,
	candidatesOf,
	currentScene,
	draftOf,
	isSuggestion,
	keepScene,
	runningBatches,
	SUGGESTION,
	sceneById,
	scenesOf,
} from "./batches.ts";
import { type Checks, type Defect, defectsOf, failed, repairOf } from "./checks.ts";
import type { ImageProvider } from "./images/provider.ts";
import type { Reviewer, ToReview } from "./reviewer.ts";
import type { Idea, Told, Writer, Written } from "./writer.ts";

/** How many ideas a person chooses from, each with a scene of its own and one picture. */
export const WANTED = 3;
export const WANTED_MAX = 8;
/** How many proposals a new character gets: there the words are the same, and the faces are not. */
const PROPOSALS = 4;
/** How many of a concept's scenes the writer is shown, to write others. */
const SCENES_SHOWN = 6;
/** The picture that went with a request, unless it was deleted meanwhile, as the drawing of a character is. */
const KEPT_REFERENCE = "(SELECT id FROM pictures WHERE id = :referenceId)";
/** How many requests are out at once, over all batches. */
const AT_ONCE = 4;

const companyOf = ({ adult, sibling }: Batch): Company => ({
	adult: adult ?? undefined,
	sibling: sibling ?? undefined,
});

/** Runs at most `count` jobs at a time, the others in order. */
function gate(count: number): <T>(job: () => Promise<T>) => Promise<T> {
	let free = count;
	const waiting: (() => void)[] = [];
	return async (job) => {
		if (free === 0) {
			await new Promise<void>((resolve) => waiting.push(resolve));
		} else {
			free--;
		}
		try {
			return await job();
		} finally {
			const next = waiting.shift();
			if (next === undefined) {
				free++;
			} else {
				next();
			}
		}
	};
}

/** Why a picture or a batch has a problem, in words the interface has. */
function problemOf(error: unknown): Text {
	if (error instanceof Refused) {
		return error.text;
	}
	if (error instanceof ProviderFailed) {
		const texts = {
			key: "problemKey",
			credit: "problemCredit",
			refused: "problemRefused",
			busy: "problemBusy",
			blocked: "problemBlocked",
			unreadable: "problemUnreadable",
			unknown: "problemUnknown",
		} as const;
		return texts[error.failure];
	}
	return "error";
}

/** What a candidate is drawn from, and what it is checked against. */
type Request = Omit<ToReview, "picture" | "language"> & {
	prompt: string;
	pictures: Picture[];
	referenceId: number | null;
};

/** The scene of a family's own place or object, when nobody writes one. */
const PHOTO_SCENE = "The place or the object of the photo, seen from the same angle. The place is empty.";

export type HarnessOptions = {
	db: Database;
	spending: Spending;
	language: () => SpokenLanguage;
	images: ImageProvider | undefined;
	writer: Writer | undefined;
	reviewer: Reviewer | undefined;
	/** Told what fails, for the log. */
	log?: (what: string, error: unknown) => void;
};

/** What a person asks for: a concept alone is enough. */
/** Who a person chose to be with the child, by their number in the recipe. */
export type Company = { [role in Role]?: number | undefined };

export type Order = {
	label: string;
	by: string;
	wanted?: number;
	/** The scene, when they wrote it or changed it. */
	scene?: { text: string; withCharacter: boolean };
	aliases?: readonly string[];
	kind?: Kind;
	/** Otherwise the adults take turns where one is needed, and another child is there when the words name them. */
	company?: Company;
	/** A photo of their own place or object, which goes to the picture provider. */
	photo?: Bytes;
};

export class Harness {
	readonly #db: Database;
	readonly #spending: Spending;
	readonly #language: () => SpokenLanguage;
	readonly #log: (what: string, error: unknown) => void;
	readonly #gate = gate(AT_ONCE);
	readonly #running = new Map<number, Promise<void>>();
	readonly images: ImageProvider | undefined;
	readonly writer: Writer | undefined;
	readonly reviewer: Reviewer | undefined;

	constructor({ db, spending, language, images, writer, reviewer, log }: HarnessOptions) {
		this.#db = db;
		this.#spending = spending;
		this.#language = language;
		this.#log = log ?? ((what, error) => console.error(what, error instanceof Error ? error.message : error));
		this.images = images;
		this.writer = writer;
		this.reviewer = reviewer;
	}

	/** How many ideas a click asks for: without a writer there is one scene, and a scene is drawn once. */
	get ideas(): number {
		return this.writer === undefined ? 1 : WANTED;
	}

	/** The most a batch of `wanted` ideas may cost: their scenes, and each one drawn, checked, and once more of both. */
	highestCost(wanted: number = this.ideas): number {
		const writer = this.writer?.highest ?? 0;
		const written = (wanted > 1 ? 2 : 1) * writer;
		return written + wanted * (this.reviewer === undefined ? this.fixCost() : 2 * this.fixCost() + writer);
	}

	/** The most one fix, a single picture, may cost. */
	fixCost(): number {
		return (this.images?.highest ?? 0) + (this.reviewer?.highest ?? 0);
	}

	/** The most a character's proposals may cost. */
	characterCost(): number {
		return PROPOSALS * this.fixCost();
	}

	/** The scene that ships for `label`, if it is one of the starter's. */
	starterFor(label: string) {
		const language = this.#language();
		const normal = compared(label, language);
		return starterConcepts(language).find((starter) => compared(starter.label, language) === normal);
	}

	/** What the writer would draw for `label`, for a person who wants to change it before anything is drawn. */
	async write(label: string): Promise<Written> {
		return await this.#written(this.#told(label, undefined, {}), false).catch((error: unknown) => {
			throw error instanceof ProviderFailed ? new Refused(problemOf(error)) : error;
		});
	}

	#told(label: string, kind: Kind | undefined, company: Company): Told {
		const namesAdult = this.#namedIn(label, "adult") !== undefined;
		return {
			label,
			kind,
			namesAdult,
			withSibling: this.#siblingFor(label, company) !== undefined,
			places: knownPlaces(this.#db, this.#language()),
		};
	}

	/** What the writer says of `label`, its scene checked. `withPhoto`: a photo of the place goes with it. */
	async #written(told: Told, withPhoto: boolean): Promise<Written> {
		const { writer } = this;
		if (writer === undefined) {
			throw new Refused("sceneNeeded");
		}
		const { value } = await this.#spending.pay("writer", writer.model, writer.highest, () =>
			this.#gate(() => writer.write(told, this.#language(), withPhoto)),
		);
		// A bath has nobody in it, whatever the writer says of its kind.
		const withCharacter = value.withCharacter && !neverWithAChild(told.label) && !withPhoto;
		return { ...value, withCharacter, scene: this.#settled(told.label, { ...value, withCharacter }, withPhoto) };
	}

	/**
	 * The text of an idea, its place remembered. It is checked as it will be drawn, so before the place is kept. With a
	 * photo the place is the one of the photo.
	 */
	#settled(label: string, { scene, shown, withCharacter, place: named }: Idea, withPhoto = false): string {
		const [db, language] = [this.#db, this.#language()];
		const place = withPhoto || !hasPlace(scene) ? undefined : placeNamed(db, language, named);
		sceneOf(label, describePlace(scene, place?.description ?? "the place"), withCharacter);
		if (place === undefined) {
			const text = sceneOf(label, describePlace(scene, "the place"), withCharacter).text;
			keepWording(db, language, text, shown === undefined ? undefined : describePlace(shown, "le lieu"));
			return text;
		}
		if (named !== undefined && place.description === named.description.replaceAll(/\s+/g, " ").trim()) {
			keepWording(db, language, place.description, named.shown);
		}
		keepWording(db, language, scene, shown);
		return sceneOf(label, withPlace(scene, keepPlace(db, language, place)), withCharacter).text;
	}

	/** Starts a batch for a concept, new or not, and gives its id. It runs by itself from there: see `settled`. */
	order({ label, by, scene, aliases, kind, photo, company = {}, ...asked }: Order): number {
		// A person who wrote the scene, or gave the photo, has the idea already.
		const wanted = asked.wanted ?? (scene === undefined && photo === undefined ? this.ideas : 1);
		const db = this.#db;
		const language = this.#language();
		const recipe = this.#ready(wanted);
		const starter = this.starterFor(label);
		const known = findConcept(db, label, language);
		const last = known === undefined ? undefined : currentScene(db, known.id);
		let chosen: Scene | undefined;
		if (scene !== undefined) {
			chosen = sceneOf(label, scene.text, scene.withCharacter);
		} else if (last !== undefined && (photo === undefined || !last.withCharacter)) {
			chosen = last;
		} else if (starter !== undefined && photo === undefined) {
			chosen = sceneOf(starter.label, starter.scene, starter.child);
		} else if (this.writer === undefined && photo !== undefined) {
			chosen = { text: PHOTO_SCENE, withCharacter: false };
		} else if (this.writer === undefined) {
			throw new Refused("sceneNeeded");
		}
		// Typed again before anyone said to draw it: the same suggestion, with what they ask for now.
		const latest = known === undefined ? undefined : batchesOf(db, known.id)[0];
		const stillAbstract = scene === undefined && photo === undefined && (kind ?? known?.kind) === "core";
		const suggested = stillAbstract && latest !== undefined && isSuggestion(latest) ? latest : undefined;
		const sibling = this.#siblingFor(label, company);
		if (chosen !== undefined && scene === undefined && sibling !== undefined && this.writer !== undefined) {
			// A scene for the child alone is not one for two.
			chosen = hasRelative("sibling", chosen.text) ? chosen : undefined;
		}
		const cleanPhoto = photo === undefined ? undefined : withoutMetadata(photo);
		const id = db.transaction(() => {
			const concept = keepConcept(
				db,
				{ label, kind: kind ?? starter?.kind, aliases: aliases ?? starter?.aliases ?? [] },
				language,
			);
			if (aliases !== undefined) {
				changeConceptAliases(db, concept.id, aliases, language);
			}
			if (kind !== undefined) {
				changeKind(db, concept.id, kind);
			}
			const source = scene === undefined ? "starter" : "person";
			if (chosen !== undefined) {
				const text = scene === undefined ? this.#joined(chosen, sibling) : chosen.text;
				chosen = { ...chosen, text: this.#accompanied(text, label, company) };
			}
			const photoId =
				cleanPhoto === undefined
					? null
					: db.insert("INSERT INTO photos (type, data, created_at) VALUES ('image/jpeg', :data, :now)", {
							data: cleanPhoto,
							now: new Date().toISOString(),
						});
			const sceneId = chosen === undefined ? null : keepScene(db, concept.id, chosen, source);
			if (suggested !== undefined) {
				db.run(
					"UPDATE batches SET scene_id = :sceneId, adult = :adult, sibling = :sibling, wanted = :wanted WHERE id = :id",
					{ id: suggested.id, sceneId, adult: company.adult ?? null, sibling: company.sibling ?? null, wanted },
				);
				return suggested.id;
			}
			return this.#insert({
				conceptId: concept.id,
				sceneId,
				recipeVersion: recipe.version,
				photoId,
				company,
				wanted,
				by,
			});
		});
		if (suggested === undefined) {
			this.#start(id);
		}
		return id;
	}

	/** Whether another try brings other ideas. Otherwise, without a writer or with a photo, it is the same scene again. */
	hasOtherIdeas(conceptId: number): boolean {
		return this.writer !== undefined && this.#photoOf(conceptId) === null;
	}

	/** Draws a concept again, from ideas it has not had, or from the same scene when there are none to have. */
	retry(conceptId: number, by: string): number {
		const scene = currentScene(this.#db, conceptId);
		if (scene === undefined) {
			throw new Refused("gone");
		}
		return this.hasOtherIdeas(conceptId)
			? this.#again(conceptId, by, null, WANTED)
			: this.#again(conceptId, by, scene.id, 1);
	}

	#again(conceptId: number, by: string, sceneId: number | null, wanted: number): number {
		const recipe = this.#ready(wanted);
		const photoId = this.#photoOf(conceptId);
		const scene = sceneId === null ? undefined : sceneById(this.#db, sceneId);
		const last = this.#companyOf(conceptId);
		const company = {
			adult: relativeIn("adult", scene?.text ?? "") ?? last.adult,
			sibling: relativeIn("sibling", scene?.text ?? "") ?? last.sibling,
		};
		const id = this.#insert({ conceptId, sceneId, recipeVersion: recipe.version, photoId, company, wanted, by });
		this.#start(id);
		return id;
	}

	/** Draws one picture from a scene a person changed, or with someone else in it. The earlier scenes stay. */
	redraw(conceptId: number, by: string, text: string, withCharacter: boolean, company: Company = {}): number {
		const concept = conceptOf(this.#db, conceptId);
		if (concept === undefined) {
			throw new Refused("gone");
		}
		this.#ready(1);
		const scene = sceneOf(concept.label, this.#accompanied(text, concept.label, company), withCharacter);
		return this.#again(conceptId, by, keepScene(this.#db, conceptId, scene, "person"), 1);
	}

	/**
	 * Fixes one candidate: a single new picture, linked to it. The app writes the instruction, from what the person
	 * ticked or else from what the reviewer flagged.
	 */
	fix(candidateId: number, by: string, ticked: readonly Defect[]): number {
		const recipe = this.#ready(1);
		const parent = candidateOf(this.#db, candidateId);
		const batch = parent === undefined ? undefined : batchOf(this.#db, parent.batchId);
		if (parent?.state !== "ready" || parent.sceneId === null || batch === undefined || batch.conceptId === null) {
			throw new Refused("gone");
		}
		const defects = ticked.length > 0 ? ticked : defectsOf(parent.checks);
		if (defects.length === 0) {
			throw new Refused("nothingToFix");
		}
		const id = this.#insert({
			conceptId: batch.conceptId,
			sceneId: parent.sceneId,
			recipeVersion: recipe.version,
			photoId: null,
			wanted: 1,
			by,
			parentId: candidateId,
			instruction: repairOf(defects),
		});
		this.#start(id);
		return id;
	}

	/** Draws a few proposals for a new character, from its words and its drawing when there is one. Gives the draft. */
	propose(asked: { character: Character; style: string; drawing?: Bytes; by: string }): number {
		if (this.images === undefined) {
			throw new Refused("noImages");
		}
		const db = this.#db;
		const character = characterOf(asked.character);
		const style = styleOf(asked.style);
		const { id, draftId } = db.transaction(() => {
			const draftId = db.insert(
				`INSERT INTO drafts (character, style, drawing_id, created_by, created_at)
				 VALUES (:character, :style, :drawingId, :by, :now)`,
				{
					character: JSON.stringify(character),
					style,
					drawingId: asked.drawing === undefined ? null : keepPicture(db, "drawing", withoutMetadata(asked.drawing)),
					by: asked.by,
					now: new Date().toISOString(),
				},
			);
			return { draftId, id: this.#insert({ draftId, wanted: PROPOSALS, by: asked.by }) };
		});
		this.#start(id);
		return draftId;
	}

	/**
	 * Goes on with a paused batch, once the person says so: the limit was raised, the provider is back, or an abstract
	 * word is to be drawn all the same.
	 */
	goOn(id: number): void {
		const batch = batchOf(this.#db, id);
		if (batch !== undefined && isSuggestion(batch)) {
			// It may have waited for weeks, and nothing of it is drawn yet: the child is as they are now.
			const { version } = this.#ready(batch.wanted);
			this.#db.run("UPDATE batches SET recipe_version = :version WHERE id = :id", { id, version });
		}
		this.#db.run("UPDATE batches SET state = 'running', problem = NULL WHERE id = :id AND state = 'paused'", { id });
		if (batchOf(this.#db, id)?.state === "running") {
			this.#start(id);
		}
	}

	/** Goes on with every batch a stop of the app cut short. */
	resume(): void {
		for (const { id } of runningBatches(this.#db)) {
			this.#start(id);
		}
	}

	/** Resolves once batch `id` is no longer running here. */
	async settled(id: number): Promise<void> {
		await this.#running.get(id);
	}

	/** Resolves once nothing runs. */
	async idle(): Promise<void> {
		await Promise.all(this.#running.values());
	}

	/** The recipe, once all a batch needs is there. */
	#ready(wanted: number): Recipe {
		if (this.images === undefined) {
			throw new Refused("noImages");
		}
		if (!Number.isInteger(wanted) || wanted < 1 || wanted > WANTED_MAX) {
			throw new Refused("wrongCount", { max: WANTED_MAX });
		}
		const recipe = currentRecipe(this.#db);
		if (recipe === undefined) {
			throw new Refused("noRecipe");
		}
		return recipe;
	}

	/** Who a person last chose for a concept: other ideas keep them. */
	#companyOf(conceptId: number): Company {
		const last = batchesOf(this.#db, conceptId);
		return {
			adult: last.find(({ adult }) => adult !== null)?.adult ?? undefined,
			sibling: last.find(({ sibling }) => sibling !== null)?.sibling ?? undefined,
		};
	}

	/** Whom of the family `label` names, such as "papa" in "faire un câlin à papa". */
	#namedIn(label: string, role: Role): number | undefined {
		const language = this.#language();
		const words = ` ${compared(label, language)} `;
		return currentRecipe(this.#db)?.character[`${role}s`].find(({ name }) => {
			const normal = compared(name, language);
			return normal !== "" && words.includes(` ${normal} `);
		})?.id;
	}

	/** The other child to draw: chosen, or named by the words. There is none at the water, where only the character is. */
	#siblingFor(label: string, { sibling }: Company): number | undefined {
		if (neverWithAChild(label) || isAboutSwimming(label)) {
			return undefined;
		}
		const known = currentRecipe(this.#db)?.character.siblings.some(({ id }) => id === sibling);
		return known === true ? sibling : this.#namedIn(label, "sibling");
	}

	/** The text of `scene` with another child in it, whom a scene written for two may still have left out. */
	#joined({ text, withCharacter }: Scene, sibling: number | undefined): string {
		if (sibling === undefined || !withCharacter || hasRelative("sibling", text)) {
			return text;
		}
		const [db, language] = [this.#db, this.#language()];
		const joined = `${text} {Sibling} is right beside the child and does the same.`;
		const shown = wordingOf(db, language, text);
		const both = `${shown} {Sibling} est juste à côté de l’enfant et fait la même chose.`;
		keepWording(db, language, joined, shown === undefined ? undefined : both);
		return joined;
	}

	/** What the writer wrote for `batch`, with the family's own people in it. */
	#companied(batch: Batch, label: string, scene: Scene): string {
		const company = companyOf(batch);
		return this.#accompanied(this.#joined(scene, this.#siblingFor(label, company)), label, company);
	}

	/**
	 * `text` with the people of the family it needs. The adult is the one asked for, or already there, or whom the words
	 * name, or else the next in turn, so that a family sees each of its own: the count of scenes gives whose turn it is.
	 */
	#accompanied(text: string, label: string, asked: Company): string {
		const db = this.#db;
		const character = currentRecipe(db)?.character;
		const chosen = (role: Role) =>
			[asked[role], relativeIn(role, text), this.#namedIn(label, role)].find((id) =>
				character?.[`${role}s`].some((one) => one.id === id),
			);
		const adults = character?.adults ?? [];
		const count = db.get<{ count: number }>("SELECT count(*) AS count FROM scenes")?.count ?? 0;
		const adult = chosen("adult") ?? adults[count % adults.length]?.id;
		const sibling = chosen("sibling");
		const withThem = sibling === undefined ? text : withRelative("sibling", text, sibling);
		return adult === undefined ? withThem : withRelative("adult", withThem, adult);
	}

	#photoOf(conceptId: number): number | null {
		const row = this.#db.get<{ id: number }>(
			`SELECT photos.id FROM photos JOIN batches ON photo_id = photos.id WHERE concept_id = :conceptId
			 ORDER BY photos.id DESC LIMIT 1`,
			{ conceptId },
		);
		return row?.id ?? null;
	}

	#insert(batch: {
		conceptId?: number;
		draftId?: number;
		sceneId?: number | null;
		recipeVersion?: number;
		photoId?: number | null;
		parentId?: number;
		company?: Company;
		instruction?: string;
		wanted: number;
		by: string;
	}): number {
		return this.#db.insert(
			`INSERT INTO batches (concept_id, draft_id, scene_id, recipe_version, photo_id, parent_id, adult, sibling, instruction, wanted,
				created_by, created_at)
			 VALUES (:conceptId, :draftId, :sceneId, :recipeVersion, :photoId, :parentId, :adult, :sibling, :instruction, :wanted, :by, :now)`,
			{
				conceptId: batch.conceptId ?? null,
				draftId: batch.draftId ?? null,
				sceneId: batch.sceneId ?? null,
				recipeVersion: batch.recipeVersion ?? null,
				photoId: batch.photoId ?? null,
				parentId: batch.parentId ?? null,
				adult: batch.company?.adult ?? null,
				sibling: batch.company?.sibling ?? null,
				instruction: batch.instruction ?? null,
				wanted: batch.wanted,
				by: batch.by,
				now: new Date().toISOString(),
			},
		);
	}

	#start(id: number): void {
		if (this.#running.has(id)) {
			return;
		}
		const run = this.#run(id)
			.catch((error: unknown) => {
				if (!(error instanceof Refused)) {
					this.#log(`batch ${id} stopped`, error);
				}
				this.#db.run("UPDATE batches SET state = 'paused', problem = :problem WHERE id = :id", {
					id,
					problem: problemOf(error),
				});
			})
			.finally(() => this.#running.delete(id));
		this.#running.set(id, run);
	}

	/** Runs a batch from where it is to its end. What throws pauses it. */
	async #run(id: number): Promise<void> {
		const db = this.#db;
		if (candidatesOf(db, id).length === 0) {
			const batch = this.#batch(id);
			const { conceptId, wanted } = batch;
			const scenes = conceptId === null ? Array<null>(wanted).fill(null) : await this.#scenesFor(batch, conceptId);
			// The photo may have gone while the writer wrote: the batch then has its one candidate, which failed.
			if (candidatesOf(db, id).length === 0) {
				this.#addCandidates(batch, scenes);
			}
		}
		await this.#drawAll(this.#batch(id));
		db.run("UPDATE batches SET state = 'done' WHERE id = :id", { id });
	}

	#batch(id: number): Batch {
		const batch = batchOf(this.#db, id);
		if (batch === undefined) {
			throw new Refused("gone");
		}
		return batch;
	}

	/**
	 * The scenes of a batch's ideas, each drawn once: its own when it has one, or the first the concept ever gets, or
	 * that of a photo, and then others from the writer. Without any other, there is one idea, never the same one twice.
	 * An abstract word stops here the first time, for a person to sign it instead: its scene is kept, so that going on
	 * draws it.
	 */
	async #scenesFor(batch: Batch, conceptId: number): Promise<number[]> {
		const db = this.#db;
		const concept = conceptOf(db, conceptId) as Concept;
		const known = scenesOf(db, conceptId);
		let own = batch.sceneId ?? undefined;
		if (own === undefined && (known.length === 0 || batch.photoId !== null)) {
			own = await this.#firstScene(batch, concept);
			// Read again: the writer has just said what the concept is, unless a person had.
			if (batch.photoId === null && conceptOf(db, conceptId)?.kind === "core") {
				throw new Refused(SUGGESTION);
			}
		}
		const ideas = own === undefined ? [] : [own];
		if (ideas.length < batch.wanted) {
			ideas.push(...(await this.#others(batch, concept, batch.wanted - ideas.length)));
		}
		const scenes = ideas.length > 0 ? ideas : known.slice(0, 1).map(({ id }) => id);
		db.run("UPDATE batches SET scene_id = :sceneId WHERE id = :id", { id: batch.id, sceneId: scenes[0] ?? null });
		return scenes;
	}

	/** Has the writer make the concept's first scene, or that of its photo, and say what the concept is. */
	async #firstScene(batch: Batch, concept: Concept): Promise<number> {
		const db = this.#db;
		const { kind, aliases, scene, withCharacter } = await this.#written(
			this.#told(concept.label, chosenKind(db, concept.id), companyOf(batch)),
			batch.photoId !== null,
		);
		return db.transaction(() => {
			describeConcept(db, concept, { kind, aliases }, this.#language());
			const text = this.#companied(batch, concept.label, { text: scene, withCharacter });
			const sceneId = keepScene(db, concept.id, { text, withCharacter }, "writer");
			db.run("UPDATE batches SET scene_id = :sceneId WHERE id = :id", { id: batch.id, sceneId });
			return sceneId;
		});
	}

	/** At most `count` scenes the concept has not had. One that may not be drawn is left out, and so are all if it fails. */
	async #others(batch: Batch, { id }: Concept, count: number): Promise<number[]> {
		const db = this.#db;
		const { writer } = this;
		const known = scenesOf(db, id);
		// Read again: the writer may have just said what the concept is.
		const concept = conceptOf(db, id);
		if (writer === undefined || concept === undefined) {
			return [];
		}
		try {
			const shown = known
				.slice(0, SCENES_SHOWN)
				.map(({ text, withCharacter }) => ({ ...withoutPlace(db, withAnyone(text)), withCharacter }));
			const { value } = await this.#spending.pay("writer", writer.model, writer.highest, () =>
				this.#gate(() =>
					writer.others(this.#told(concept.label, concept.kind, companyOf(batch)), shown, count, this.#language()),
				),
			);
			const kept = value.flatMap(({ withCharacter: withChild, ...idea }) => {
				try {
					const withCharacter = withChild && !neverWithAChild(concept.label);
					const scene = this.#settled(concept.label, { ...idea, withCharacter });
					const text = this.#companied(batch, concept.label, { text: scene, withCharacter });
					return keepScene(db, id, sceneOf(concept.label, text, withCharacter), "writer");
				} catch (error) {
					this.#log(`a scene of concept ${id} was left out`, error);
					return [];
				}
			});
			return [...new Set(kept)].filter((sceneId) => !known.some((old) => old.id === sceneId));
		} catch (error) {
			if (error instanceof LimitReached) {
				throw error;
			}
			this.#log(`concept ${id} got no other scene`, error);
			return [];
		}
	}

	/** A candidate for each of `scenes`, a row before its picture is asked for. */
	#addCandidates({ id }: Batch, scenes: readonly (number | null)[]): void {
		this.#db.transaction(() => {
			for (const [index, sceneId] of scenes.entries()) {
				this.#addCandidate({ id, round: 1, place: index + 1, sceneId });
			}
		});
	}

	#addCandidate(row: { id: number; round: number; place: number; sceneId: number | null }) {
		return this.#db.insert(
			`INSERT INTO candidates (batch_id, round, place, scene_id)
			 VALUES (:id, :round, :place, :sceneId)`,
			row,
		);
	}

	/** Draws and checks what is left of each idea. One that fails never loses the others. */
	async #drawAll(batch: Batch): Promise<void> {
		const all = candidatesOf(this.#db, batch.id);
		// The last drawing of each, even one that failed: an idea is never drawn a third time.
		const ideas = all.filter((one) => !all.some(({ place, round }) => place === one.place && round > one.round));
		const results = await Promise.allSettled(ideas.map((candidate) => this.#drawIdea(batch, candidate)));
		const stopped = results.find((result) => result.status === "rejected");
		if (stopped !== undefined) {
			throw stopped.reason;
		}
	}

	/** Draws an idea, and once more when the reviewer finds a fault: its scene is then tightened on that fault. */
	async #drawIdea(batch: Batch, candidate: Candidate): Promise<void> {
		const { id, round, place } = candidate;
		await this.#gate(() => this.#drawOne(batch, id));
		const checks = candidateOf(this.#db, id)?.checks;
		const { conceptId, instruction } = batch;
		if (batch.photoId !== null && this.#batch(batch.id).photoId === null) {
			return;
		}
		const sound = checks === undefined || failed(checks).length === 0;
		if (sound || round > 1 || conceptId === null || instruction !== null || candidate.sceneId === null) {
			return;
		}
		const sceneId = await this.#tighten(conceptId, candidate.sceneId, checks);
		const again = this.#addCandidate({ id: batch.id, round: 2, place, sceneId });
		await this.#drawIdea(batch, candidateOf(this.#db, again) as Candidate);
	}

	/** Draws and checks one candidate, or only what is left of that. */
	async #drawOne(batch: Batch, id: number): Promise<void> {
		// Read once its turn has come: it may have been given up meanwhile.
		const candidate = candidateOf(this.#db, id);
		if (candidate?.state !== "waiting" && candidate?.state !== "drawn") {
			return;
		}
		const request = this.#requestOf(batch, candidate);
		let picture: Picture;
		if (candidate.pictureId === null) {
			const drawn = await this.#draw(candidate, request);
			if (drawn === undefined) {
				return;
			}
			picture = drawn;
		} else {
			picture = modelPicture(this.#db, candidate.pictureId);
		}
		await this.#check(batch, candidate, request, picture);
	}

	/** Everything a candidate's request is built from: its recipe, its scene, its photo and its parent. */
	#requestOf(batch: Batch, candidate: Candidate): Request {
		const db = this.#db;
		if (batch.draftId !== null) {
			const draft = draftOf(db, batch.draftId);
			if (draft === undefined) {
				throw new Refused("gone");
			}
			const { character, style, drawingId: drawing } = draft;
			return {
				prompt: characterPrompt(character, style, drawing !== null),
				pictures: drawing === null ? [] : [modelPicture(db, drawing)],
				referenceId: drawing,
				reference: undefined,
				label: character.description,
				kind: "action",
				scene: `The child stands facing us, in a ${character.top}, ${character.bottom} and ${character.shoes}.`,
				clothes: undefined,
				guard: undefined,
			};
		}
		const recipe = batch.recipeVersion === null ? undefined : recipeVersion(db, batch.recipeVersion);
		const row = candidate.sceneId === null ? undefined : sceneById(db, candidate.sceneId);
		const concept = batch.conceptId === null ? undefined : conceptOf(db, batch.conceptId);
		if (recipe === undefined || row === undefined || concept === undefined) {
			throw new Refused("gone");
		}
		// Read again, whatever wrote it: a request never leaves with a child where none may be.
		const scene = sceneOf(concept.label, placed(db, row.text), row.withCharacter);
		const reference = scene.withCharacter ? modelPicture(db, recipe.referenceId) : undefined;
		const photo =
			batch.photoId === null
				? undefined
				: db.get<Picture>("SELECT type, data FROM photos WHERE id = :id", { id: batch.photoId });
		const common = {
			referenceId: scene.withCharacter ? recipe.referenceId : null,
			reference,
			label: concept.label,
			kind: concept.kind,
			scene: wordsFor(scene, recipe.character),
			clothes: scene.withCharacter ? clothesIn(scene, recipe.character) : undefined,
			guard: scene.guard,
		};
		if (batch.instruction !== null && batch.parentId !== null) {
			const parent = candidateOf(db, batch.parentId);
			if (parent === undefined || parent.pictureId === null) {
				throw new Refused("gone");
			}
			return {
				...common,
				prompt: fixPrompt(recipe, scene, batch.instruction, reference !== undefined),
				pictures: [modelPicture(db, parent.pictureId), ...(reference === undefined ? [] : [reference])],
			};
		}
		return {
			...common,
			prompt: picturePrompt(recipe, scene, concept.kind, photo !== undefined),
			pictures: [reference, photo].filter((picture) => picture !== undefined),
		};
	}

	/** Draws a candidate and keeps its picture, or writes why there is none. */
	async #draw(candidate: Candidate, { prompt, pictures, referenceId }: Request): Promise<Picture | undefined> {
		const db = this.#db;
		const { images } = this;
		if (images === undefined) {
			throw new Refused("noImages");
		}
		const made = {
			provider: images.name,
			model: images.model,
			prompt,
			referenceId,
		};
		const request = this.#spending.reserve("picture", images.model, images.highest);
		try {
			const { data, cost = images.highest } = await images.draw({ prompt, pictures });
			return db.transaction(() => {
				this.#spending.settle(request, cost);
				db.run(
					`UPDATE candidates SET state = 'drawn', picture_id = :pictureId, provider = :provider, model = :model,
						prompt = :prompt, reference_id = ${KEPT_REFERENCE}, cost = :cost, drawn_at = :now
					 WHERE id = :id`,
					{
						...made,
						id: candidate.id,
						pictureId: keepPicture(db, "generated", data),
						cost,
						now: new Date().toISOString(),
					},
				);
				return modelPicture(db, candidateOf(db, candidate.id)?.pictureId ?? 0);
			});
		} catch (error) {
			const cost = (error instanceof ProviderFailed ? error.cost : undefined) ?? images.highest;
			this.#spending.settle(request, cost);
			this.#log(`candidate ${candidate.id} was not drawn`, error);
			db.run(
				`UPDATE candidates SET state = 'failed', problem = :problem, provider = :provider, model = :model,
					prompt = :prompt, reference_id = ${KEPT_REFERENCE}, cost = :cost WHERE id = :id`,
				{ ...made, id: candidate.id, problem: problemOf(error), cost },
			);
			return undefined;
		}
	}

	/** Has the reviewer look at a picture. Without one, or when it fails, the picture is shown unchecked. */
	async #check(
		batch: Batch,
		{ id }: Candidate,
		{ reference, label, kind, scene, clothes, guard }: Request,
		picture: Picture,
	): Promise<void> {
		const db = this.#db;
		const { reviewer } = this;
		let checks: Checks | undefined;
		let cost = 0;
		let problem: Text | null = null;
		if (reviewer !== undefined) {
			try {
				const answer = await this.#spending.pay("reviewer", reviewer.model, reviewer.highest, () =>
					reviewer.review({ picture, reference, label, kind, scene, clothes, guard, language: this.#language() }),
				);
				({ checks, cost } = answer);
			} catch (error) {
				if (error instanceof LimitReached) {
					throw error;
				}
				this.#log(`candidate ${id} of batch ${batch.id} was not checked`, error);
				problem = "problemUnchecked";
			}
		}
		if (checks !== undefined && !checks.fully_dressed.ok) {
			this.#delete(id, checks, cost);
			return;
		}
		db.run(
			"UPDATE candidates SET state = 'ready', checks = :checks, problem = :problem, cost = cost + :cost WHERE id = :id",
			{ id, checks: checks === undefined ? null : JSON.stringify(checks), problem, cost },
		);
	}

	/** Deletes the picture of a child who is not fully dressed. The row stays, and says so. */
	#delete(id: number, checks: Checks, cost: number): void {
		const db = this.#db;
		db.transaction(() => {
			const pictureId = candidateOf(db, id)?.pictureId ?? null;
			db.run(
				`UPDATE candidates SET state = 'deleted', picture_id = NULL, checks = :checks, cost = cost + :cost,
					problem = 'problemNotDressed' WHERE id = :id`,
				{ id, checks: JSON.stringify(checks), cost },
			);
			db.run("DELETE FROM pictures WHERE id = :pictureId", { pictureId });
		});
	}

	/** The scene again, on what was wrong: by the writer, or as it was when there is none or it fails. */
	async #tighten(conceptId: number, sceneId: number, checks: Checks): Promise<number> {
		const db = this.#db;
		const { writer } = this;
		const scene = sceneById(db, sceneId);
		const concept = conceptOf(db, conceptId);
		if (writer === undefined || scene === undefined || concept === undefined) {
			return sceneId;
		}
		const problems = failed(checks).map((question) => `${question}: ${checks[question].reason}`);
		try {
			const { value } = await this.#spending.pay("writer", writer.model, writer.highest, () =>
				this.#gate(() => writer.tighten(concept.label, scene.text, problems, this.#language())),
			);
			const [adult, sibling] = [relativeIn("adult", scene.text), relativeIn("sibling", scene.text)];
			const text = this.#accompanied(value.scene, concept.label, { adult, sibling });
			keepWording(db, this.#language(), text, value.shown);
			return keepScene(db, conceptId, sceneOf(concept.label, text, scene.withCharacter), "tightened");
		} catch (error) {
			if (error instanceof LimitReached) {
				throw error;
			}
			this.#log("the scene was not tightened", error);
			return sceneId;
		}
	}
}
