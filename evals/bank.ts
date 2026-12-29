// What families ask for (`asked.json`), and a bank to ask it of, as a new family has it. The writer's eval and the
// pictures' both go through the app's own harness with these, so what goes wrong at home is added once.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Kind, keepConcept } from "../src/bank/bank.ts";
import { type Bytes, keepPicture } from "../src/bank/pictures.ts";
import { LimitReached } from "../src/bank/spending.ts";
import { Database } from "../src/db/database.ts";
import {
	batchOf,
	type Candidate,
	type Company,
	candidatesOf,
	isSuggestion,
	keepScene,
	type SceneRow,
	sceneById,
} from "../src/generate/batches.ts";
import { Harness, type HarnessOptions } from "../src/generate/harness.ts";
import { t } from "../src/i18n.ts";
import { keepPlace, type Place, placed, withPlace } from "../src/recipe/places.ts";
import { starterFamily, useStarterRecipe } from "../src/recipe/recipes.ts";
import type { Language } from "../src/shared/language.ts";

/** Regular expressions, by what each one stands for. */
type Patterns = Record<string, string>;
/** What a scene has to say. */
export type Held = { needs: Patterns; never?: Patterns };
/** A word that families type. */
export type Word = Held & {
	label: string;
	/** Whom a person chose to be there, by their numbers in the family of a new bank. */
	company?: Company;
	/** What its picture may be called by someone who is not told the word: one is enough. Without any, it is not drawn. */
	named?: string[];
	/** What must be true of its picture. */
	seen?: string[];
	/** A place made by its people, which is drawn without the child too: that is the app's second idea of a place. */
	withoutChild?: true;
};
export type Change = Held & { asked: string; seen: string[] };
/** A picture that is there, and what a family asks to change in it, one thing after the other. */
export type Changed = {
	label: string;
	kind: Kind;
	/** Its path from the root of the repository. */
	picture: string;
	scene: string;
	/** `false` when the child of the bank is not in it. */
	child?: false;
	place?: Place;
	changes: Change[];
};
/** `never`: what no scene may say. */
export type Asked = { never: Patterns; words: Word[]; changes: Changed[] };

export const asked: Asked = JSON.parse(readFileSync(join(import.meta.dirname, "asked.json"), "utf8"));

/** What `scene` leaves out, and what it says that it may not. */
export function faultsOf(scene: string, { needs, never }: Held): string[] {
	const says = ([, pattern]: [string, string]) => new RegExp(pattern, "i").test(scene);
	return [
		...Object.entries(needs).flatMap((one) => (says(one) ? [] : [`without ${one[0]}`])),
		...Object.entries({ ...asked.never, ...never }).flatMap((one) => (says(one) ? [`with ${one[0]}`] : [])),
	];
}

export const BY = "evals@localhost";

/** A bank with the starter's child and two made-up adults, described in `language`, and nothing else yet. In memory. */
export function newBank(language: Language = "fr"): Database {
	const db = new Database(":memory:");
	useStarterRecipe(db, BY, { adults: starterFamily(language) });
	return db;
}

/** A bank, and the harness that draws for it. */
export type Bank = { db: Database; harness: Harness };
/** A new bank with a harness of its own, on what is `given`: what a bank knows changes what is written and drawn next. */
export function bankOn(given: Omit<HarnessOptions, "db" | "language">): Bank {
	const db = newBank();
	return { db, harness: new Harness({ db, language: () => "fr", ...given }) };
}

export const fileOf = (path: string): Bytes => new Uint8Array(readFileSync(join(import.meta.dirname, "..", path)));

/** Puts the picture of `changed` in a bank, as if it had just been drawn there, and gives its candidate's number. */
export function drawnBefore(db: Database, { label, kind, picture, scene, child, place }: Changed): number {
	const now = new Date().toISOString();
	const concept = keepConcept(db, { label, kind, aliases: [] }, "fr");
	const text = place === undefined ? scene : withPlace(scene, keepPlace(db, "fr", place));
	const sceneId = keepScene(db, concept.id, { text, withCharacter: child !== false }, "writer");
	const batch = db.insert(
		`INSERT INTO batches (concept_id, scene_id, recipe_version, wanted, state, created_by, created_at)
		 VALUES (:concept, :sceneId, 1, 1, 'done', :by, :now)`,
		{ concept: concept.id, sceneId, by: BY, now },
	);
	return db.insert(
		`INSERT INTO candidates (batch_id, round, place, scene_id, state, picture_id, drawn_at)
		 VALUES (:batch, 1, 1, :sceneId, 'ready', :picture, :now)`,
		{ batch, sceneId, picture: keepPicture(db, "generated", fileOf(picture)), now },
	);
}

/** What batch `id` came to, once it is done. When something stopped it, there is nothing to score: that is thrown. */
export async function resultOf({ db, harness }: Bank, id: number): Promise<Candidate[]> {
	await harness.settled(id);
	const batch = batchOf(db, id);
	if (batch !== undefined && isSuggestion(batch)) {
		harness.goOn(id);
		await harness.settled(id);
	}
	const problem = batchOf(db, id)?.problem ?? null;
	if (problem === "limitReached") {
		throw new LimitReached(problem);
	}
	if (problem !== null) {
		throw new Error(t("en", problem));
	}
	return candidatesOf(db, id);
}

/** The scene of a candidate, its place described as the model that draws reads it. */
export function sceneOfCandidate(db: Database, { sceneId }: Candidate): SceneRow | undefined {
	const scene = sceneId === null ? undefined : sceneById(db, sceneId);
	return scene === undefined ? undefined : { ...scene, text: placed(db, scene.text) };
}
