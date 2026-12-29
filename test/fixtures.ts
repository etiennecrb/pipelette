// What several tests start from: a bank on the starter character, providers that answer as told, and a picture.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Bytes } from "../src/bank/pictures.ts";
import { Spending } from "../src/bank/spending.ts";
import type { Providers } from "../src/config.ts";
import { Database } from "../src/db/database.ts";
import { type Checks, QUESTIONS, type Question } from "../src/generate/checks.ts";
import { Harness, type HarnessOptions } from "../src/generate/harness.ts";
import { FakeImages } from "../src/generate/images/fake.ts";
import type { ImageProvider, ImageRequest } from "../src/generate/images/provider.ts";
import type { Reviewer, ToReview } from "../src/generate/reviewer.ts";
import type { Idea, Told, Writer, Written } from "../src/generate/writer.ts";
import { useStarterRecipe } from "../src/recipe/recipes.ts";
import { type Services, services } from "../src/server/services.ts";

export const BY = "parent@example.org";
/** A made-up family, whose names are its own words. */
export const ADULTS = [
	{ id: 1, name: "Mamie", description: "a woman with short white hair, green jumper, black trousers" },
	{ id: 2, name: "Tonton", description: "un homme chauve à lunettes, pull marron, pantalon gris" },
];
export const SIBLINGS = [
	{ id: 1, name: "Grand frère", description: "un garçon de 8 ans aux cheveux roux, pull bleu marine" },
	{ id: 2, name: "Bébé", description: "a baby with fair hair, white dungarees" },
];

/** A JPEG that is not the reference: one of the evals'. */
export const jpeg = (): Bytes =>
	new Uint8Array(readFileSync(join(import.meta.dirname, "../evals/pictures/putting-on-jumper.jpg")));

let given = 0;
/** A small PNG, not the same twice: some tests know a picture by its bytes. Its number is past its end, where nothing reads. */
export async function png(): Promise<Bytes> {
	const { data } = await new FakeImages().draw({ prompt: "", pictures: [] });
	return new Uint8Array(Buffer.concat([data, Buffer.from(String(++given))]));
}

/** Checks that all pass but `questions`. */
export const checksBut = (...questions: Question[]): Checks =>
	Object.fromEntries(
		QUESTIONS.map((question) => [
			question,
			questions.includes(question) ? { ok: false, reason: `bad ${question}` } : { ok: true, reason: "" },
		]),
	) as Checks;

/** A picture provider that notes each request, and fails when `fail` throws. It counts `cost` when there is one. */
export function images(
	highest = 0.01,
	fail: (asked: number) => void | Promise<void> = () => {},
	cost: number | undefined = undefined,
) {
	const asked: ImageRequest[] = [];
	const provider: ImageProvider = {
		name: "test",
		model: "test-1",
		highest,
		takesSeveral: true,
		async draw(request) {
			asked.push(request);
			await fail(asked.length);
			return { data: await png(), cost };
		},
	};
	return { provider, asked };
}

/** A reviewer that gives `answers` in turn, then passes everything. */
export function reviewer(answers: Checks[] = [], highest = 0.001) {
	const asked: ToReview[] = [];
	const provider: Reviewer = {
		model: "test-eye",
		highest,
		async review(request) {
			asked.push(request);
			return { checks: answers[asked.length - 1] ?? checksBut(), cost: highest / 2 };
		},
	};
	return { provider, asked };
}

export function writer(written: Partial<Written> = {}) {
	const asked: Told[] = [];
	const others: (readonly Idea[])[] = [];
	const tightened: (readonly string[])[] = [];
	const revised: { scene: string; asked: string }[] = [];
	let ideas = 0;
	const provider: Writer = {
		model: "test-pen",
		highest: 0.001,
		async write(told) {
			asked.push(told);
			const value: Written = {
				kind: "action",
				withCharacter: true,
				scene: "The child jumps, seen from the side, in {their} {top}.",
				aliases: ["sauter", "saute"],
				...written,
			};
			return { value, cost: 0.0005 };
		},
		async others(_told, scenes, count) {
			others.push(scenes);
			const value = Array.from({ length: count }, () => ({
				scene: `The child jumps another way, number ${++ideas}.`,
				withCharacter: true,
			}));
			return { value, cost: 0.0005 };
		},
		async tighten(_label, scene, problems) {
			tightened.push(problems);
			return { value: { scene: `${scene} Both feet leave the floor.` }, cost: 0.0005 };
		},
		async revise(_label, { scene, withCharacter }, change) {
			revised.push({ scene, asked: change });
			return { value: { scene: `As changed ${revised.length}: ${scene}`, withCharacter }, cost: 0.0005 };
		},
	};
	return { provider, asked, others, tightened, revised };
}

/** A harness on a database of its own, with the starter character unless `recipe` is false. */
export function bench(options: Partial<HarnessOptions> & { limit?: number; recipe?: boolean; now?: () => Date } = {}): {
	db: Database;
	harness: Harness;
	spending: Spending;
	logged: string[];
} {
	const { limit = 2, recipe = true, now, ...given } = options;
	const db = given.db ?? new Database(":memory:");
	if (recipe) {
		useStarterRecipe(db, BY, { adults: ADULTS, siblings: SIBLINGS });
	}
	const spending = new Spending(db, { limit: () => limit, timeZone: "Europe/Paris", ...(now ? { now } : {}) });
	const logged: string[] = [];
	const harness = new Harness({
		db,
		spending,
		language: () => "fr",
		images: undefined,
		writer: undefined,
		reviewer: undefined,
		log: (what, error) => logged.push(`${what}: ${error instanceof Error ? error.message : error}`),
		...given,
	});
	return { db, harness, spending, logged };
}

/** What the app runs on with no setting at all: every provider's fake, on a database of its own. */
export const fakeServices = (providers: Partial<Providers> = {}): Services =>
	services(
		new Database(":memory:"),
		{ images: "fake", writer: "fake", reviewer: "fake", transcription: "fake", matcher: "fake", ...providers },
		"Europe/Paris",
	);
