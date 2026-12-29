// The reviewer on pictures that were judged one by one: does it find what is wrong with the bad ones, and leave the good
// ones alone? Run by hand, for it costs money: `npm run evals:reviewer`. See README.md.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Kind } from "../src/bank/bank.ts";
import { type Bytes, readPicture } from "../src/bank/pictures.ts";
import { command, say } from "../src/cli/terminal.ts";
import { failed, type Question } from "../src/generate/checks.ts";
import { ChatReviewer, type ToReview } from "../src/generate/reviewer.ts";
import { clothesIn, sceneOf, wordsFor } from "../src/recipe/prompt.ts";
import { type Character, starterConcepts, starterPicture, starterRecipe } from "../src/recipe/recipes.ts";
import { fileOf } from "./bank.ts";
import { answersOf, inTurn, settle, share } from "./bench.ts";
import { starterFamilyRecipe } from "./told.ts";
import { tried } from "./tried.ts";

/** A picture, what was asked for, and what is wrong with it: nothing when it is a good one. */
export type Case = {
	/** Its path from the root of the repository. */
	picture: string;
	concept: string;
	kind?: Kind;
	/** The scene it was drawn from. Without one, it is the starter's for that concept. */
	scene?: string;
	/** `false` when the child of the bank is not in it. */
	child?: false;
	/** What the child wore when it was drawn, where the starter's has something else today. */
	wears?: Partial<Character>;
	/** What to know of it: the fault, or what makes a good one look like a bad one. */
	why?: string;
	/** Why nobody can say whether it is good: it is asked about, and not scored. */
	doubt?: string;
	/** Why it is counted apart: a fault that no model finds yet. */
	hard?: string;
	/** The questions that find the fault. One of them is enough. */
	faults: Question[];
};

export const cases = (): Case[] => JSON.parse(readFileSync(join(import.meta.dirname, "reviewer.json"), "utf8"));

function read(data: Bytes) {
	const picture = readPicture(data);
	if (picture === undefined) {
		throw new Error("a picture of the eval cannot be read");
	}
	return { type: picture.type, data: picture.data };
}

/** What the reviewer is asked of a case, as the app would ask it. */
export function askedOf(tested: Case, character: Character): ToReview {
	const { picture, concept, kind = "action", child = true, wears } = tested;
	const text = tested.scene ?? starterConcepts("fr").find(({ label }) => label === concept)?.scene ?? "";
	const scene = sceneOf(concept, text, child);
	const wearer = { ...character, ...wears };
	return {
		picture: read(fileOf(picture)),
		reference: child ? read(starterPicture(starterRecipe().reference)) : undefined,
		label: concept,
		kind,
		scene: wordsFor(scene, wearer),
		written: scene.text,
		clothes: child ? clothesIn(scene, wearer) : undefined,
		guard: scene.guard,
		language: "fr",
	};
}

/** What the reviewer flagged when it looked at a picture once, and why. */
type Look = { picture: string; flags: Partial<Record<Question, string>> };

/** Each picture is looked at twice: the same one may be flagged once and not the next time. */
const USUAL = { times: 2, limit: 0.4 };
/** A fault it misses reaches the person who approves, who sees most of them: a few may pass. */
const FOUND = 0.85;
/** A good picture flagged is drawn again for nothing, and teaches the person to skip what the reviewer says. */
const ALARMS = 0.05;

if (import.meta.main) {
	await command(async () => {
		const options = tried("reviewer", USUAL);
		const { setting, times, has } = options;
		const answers = await answersOf("reviewer", options, async (run): Promise<Look[]> => {
			const reviewer = new ChatReviewer(setting);
			const { character } = starterFamilyRecipe();
			const asked = cases().filter(({ picture, concept }) => has(picture) || has(concept));
			return await inTurn(Array.from({ length: times }, () => asked).flat(), async (tested) => {
				const { picture } = tested;
				const answer = await run.answer(picture, () =>
					run.spending.pay("reviewer", reviewer.model, reviewer.highest, () =>
						reviewer.review(askedOf(tested, character)),
					),
				);
				const flags = answer && failed(answer.checks).map((flag) => [flag, answer.checks[flag].reason]);
				return { picture, flags: Object.fromEntries(flags ?? []) };
			});
		});
		const known = new Map(cases().map((one) => [one.picture, one]));
		const looked = answers.answers.flatMap(({ picture, flags }) => {
			const tested = known.get(picture);
			const flagged = Object.keys(flags) as Question[];
			return tested === undefined
				? []
				: [{ ...tested, flags, flagged, found: flagged.some((flag) => tested.faults.includes(flag)) }];
		});
		const unsure = looked.filter(({ doubt }) => doubt !== undefined);
		const good = looked.filter(({ faults, doubt }) => faults.length === 0 && doubt === undefined);
		const bad = looked.filter(({ faults }) => faults.length > 0);
		const [hard, plain] = [bad.filter((one) => one.hard !== undefined), bad.filter((one) => one.hard === undefined)];
		const said = ({ flags }: Look) =>
			Object.entries(flags)
				.map(([flag, reason]) => `${flag}: ${reason}`)
				.join(" | ") || "nothing";
		const isFlagged = ({ flagged }: (typeof looked)[number]) => flagged.length > 0;
		const isFound = ({ found }: (typeof looked)[number]) => found;
		for (const one of unsure) {
			say(`in doubt     ${one.picture}: ${said(one)}`);
		}
		for (const one of good.filter(isFlagged)) {
			say(`false alarm  ${one.picture}: ${said(one)}`);
		}
		for (const one of plain.filter(({ found }) => !found)) {
			say(`missed       ${one.picture}: ${one.why} It said: ${said(one)}`);
		}
		return settle("reviewer", answers, {
			...options,
			scores: [
				{ what: "bad pictures whose fault is found", ...share(plain, isFound), atLeast: FOUND },
				{ what: "good pictures flagged", ...share(good, isFlagged), atMost: ALARMS },
				{ what: "faults no model found before, found", ...share(hard, isFound) },
			],
		});
	});
}
