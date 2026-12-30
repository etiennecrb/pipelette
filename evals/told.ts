// What the models are told, as a fingerprint: the words the app writes itself, on a few made-up questions that reach
// each of its rules. A result holds for one wording only. No model is asked here: what would be sent is kept instead.
// What no eval tries is not in it: what puts a fault right that a person ticked, the portraits and the pictures of places,
// and all the assistant is asked.

import { createHash } from "node:crypto";
import type { Picture } from "../src/bank/pictures.ts";
import type { ChatSetting } from "../src/config.ts";
import { starterFor } from "../src/generate/likeness.ts";
import { ChatReviewer, type ToReview } from "../src/generate/reviewer.ts";
import { ChatWriter } from "../src/generate/writer.ts";
import { Meaning } from "../src/live/meaning.ts";
import { changed, fixPrompt, picturePrompt, sceneOf } from "../src/recipe/prompt.ts";
import { currentRecipe, type Recipe } from "../src/recipe/recipes.ts";
import type { Send } from "../src/shared/request.ts";
import { asked, newBank } from "./bank.ts";

export const EVALS = ["reviewer", "writer", "matcher", "pictures"] as const;
export type EvalName = (typeof EVALS)[number];

const SETTING: ChatSetting = {
	baseUrl: "https://nobody.invalid/v1",
	model: "any",
	pricePerMillionInput: 0,
	pricePerMillionOutput: 0,
};

/** The requests that `ask` makes, which nobody answers. */
async function sent(ask: (send: Send) => readonly Promise<unknown>[]): Promise<string[]> {
	const bodies: string[] = [];
	await Promise.allSettled(
		ask(async (_url, request) => {
			bodies.push(String(request?.body));
			return new Response("", { status: 400 });
		}),
	);
	return bodies;
}

const NO_PICTURE: Picture = { type: "image/png", data: new Uint8Array() };
const REVIEW: Omit<ToReview, "written"> = {
	picture: NO_PICTURE,
	reference: NO_PICTURE,
	label: "mot",
	kind: "action",
	scene: "The child sits on a chair.",
	clothes: "a top",
	guard: undefined,
	language: "fr",
};
const WITHOUT_CHILD = { reference: undefined, clothes: undefined, kind: "place" } as const;
/** One review for each rule that only some pictures need. */
const REVIEWS: Partial<ToReview>[] = [
	{},
	{ scene: "The child and an adult walk hand in hand." },
	{ scene: "The child puts on a coat, one arm in its sleeve." },
	{ scene: "The child is sad, the eyebrows raised." },
	{ scene: "The child sits between {adult_1} and {adult_2}." },
	{ kind: "core" },
	{ kind: "place" },
	{ kind: "object" },
	{ kind: "place", guard: "swimwear" },
	{ ...WITHOUT_CHILD, scene: "Travellers wait on a platform." },
	{ ...WITHOUT_CHILD, scene: "A tree in a field." },
	{ ...WITHOUT_CHILD, scene: "A bath.", kind: "object", guard: "nobody" },
];

const reviewed = () =>
	sent((send) => {
		const reviewer = new ChatReviewer(SETTING, send);
		return REVIEWS.map((one) => {
			const review = { ...REVIEW, ...one };
			return reviewer.review({ ...review, written: review.scene });
		});
	});

const written = () =>
	sent((send) => {
		const writer = new ChatWriter(SETTING, send);
		const told = { label: "mot", kind: undefined };
		const everyone = { adults: 1, adultsNamed: 1, siblings: 1 };
		const place = { name: "lieu", description: "a place" };
		const several = { adults: 3, adultsNamed: 1, siblings: 2, place };
		const scene = { scene: "A scene.", withCharacter: true, place };
		return [
			writer.write(told, "fr", false),
			writer.write({ ...told, ...everyone, kind: "place", places: [place] }, "fr", true),
			writer.write({ ...told, ...several }, "fr", false),
			writer.write({ ...told, adults: 1 }, "fr", false),
			writer.write({ ...told, wish: "souhait" }, "fr", false),
			writer.write({ ...told, wish: "souhait" }, "fr", true),
			writer.others({ ...told, kind: "action" }, [scene], 2, "fr"),
			writer.others({ ...told, kind: "place" }, [scene], 2, "fr"),
			writer.others({ ...told, kind: "place" }, [{ ...scene, withCharacter: false }], 2, "fr"),
			writer.others({ ...told, kind: "place", adults: 1 }, [scene], 2, "fr"),
			writer.tighten("mot", "A scene.", ["fault"], "fr"),
			writer.revise("mot", scene, "changement", "fr"),
		];
	});

const matched = () =>
	sent((send) => [
		new Meaning(SETTING, send).find(
			"phrase",
			[{ id: 1, label: "mot", kind: "action", aliases: ["mot", "autre"] }],
			async (_most, request) => await request(),
		),
	]);

/** The starter's recipe with its made-up family, as a new bank has them. */
export const starterFamilyRecipe = (): Recipe => currentRecipe(newBank("en")) as Recipe;

/** What the image model is told, for each kind of scene, and to change a picture. And the starter's scenes it draws. */
function drawn(): string[] {
	const recipe = starterFamilyRecipe();
	const alone = sceneOf("mot", "The child, in {top}, sits on a chair.", true);
	const together = sceneOf("mot", "The child, in {top}, and {adult} read a book beside {sibling}.", true);
	const several = sceneOf("mot", "{Adult_1} and {adult_2} walk with the child, {sibling_1} and {sibling_2}.", true);
	const water = sceneOf("nager", "The child, in {top}, sits by a pool.", true);
	const people = sceneOf("mot", "Travellers wait on a platform.", false);
	const nobody = sceneOf("mot", "A tree in a field.", false);
	return [
		picturePrompt(recipe, alone, "action", { style: true }),
		picturePrompt(recipe, together, "action", { style: true }),
		picturePrompt(recipe, together, "place", { style: true }),
		picturePrompt(recipe, together, "object", { style: true }),
		picturePrompt(recipe, together, "action", { model: true, style: true, moved: true }),
		picturePrompt(recipe, several, "action", { style: true }),
		picturePrompt(recipe, water, "action"),
		picturePrompt(recipe, people, "place", { photo: true, style: true }),
		picturePrompt(recipe, nobody, "place", { style: true }),
		fixPrompt(recipe, { ...alone, text: changed(alone.text, ["change"]) }, { asked: "change", repair: "repair." }),
		fixPrompt(recipe, water, { repair: "repair." }),
		fixPrompt(recipe, together, { asked: "change", revised: true }),
		fixPrompt(recipe, people, { asked: "change", revised: true }),
		fixPrompt(recipe, nobody, { asked: "change" }),
		...asked.words.flatMap(({ label }) => starterFor([label], "fr")?.scene ?? []),
	];
}

const WORDS: Record<EvalName, () => Promise<string[]> | string[]> = {
	reviewer: reviewed,
	writer: written,
	matcher: matched,
	pictures: drawn,
};

/** The fingerprint of what the model of `name` is told today. */
export async function told(name: EvalName): Promise<string> {
	return createHash("sha256")
		.update((await WORDS[name]()).join("\n"))
		.digest("hex")
		.slice(0, 12);
}
