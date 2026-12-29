// The matcher on what an adult says, against the starter's cards: does it find the card that means the same, and none
// for the rest? A wrong card costs the most. Run by hand, for it costs money: `npm run evals:matcher`. See README.md.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { command, say } from "../src/cli/terminal.ts";
import { Matcher } from "../src/live/match.ts";
import { Meaning } from "../src/live/meaning.ts";
import { starterConcepts } from "../src/recipe/recipes.ts";
import { speech } from "../src/shared/speech/index.ts";
import { answersOf, inTurn, settle, share } from "./bench.ts";
import { tried } from "./tried.ts";

/** What is said, and the card that means it, or none. `doubt`: that card or none, since families differ. */
export type Case = { said: string; card?: string; doubt?: boolean };
/** The cards that the model chose for what was said. */
type Shown = { said: string; shown: string[] };

export const cases = (): Case[] => JSON.parse(readFileSync(join(import.meta.dirname, "matcher.json"), "utf8"));

const USUAL = { times: 2, limit: 0.15 };
/** A wrong card teaches a wrong word: none may be. */
const WRONG = 0;
/** One that is missed shows nothing, which costs little. */
const FOUND = 0.7;

if (import.meta.main) {
	await command(async () => {
		const options = tried("matcher", USUAL);
		const { setting, times, has } = options;
		const answers = await answersOf("matcher", options, async (run): Promise<Shown[]> => {
			const cards = starterConcepts("fr").map(({ label, kind, aliases }, index) => ({
				id: index + 1,
				label,
				kind,
				aliases: [...new Set([label, ...aliases])],
			}));
			const words = new Matcher(cards, speech("fr"));
			// What plain code finds is not asked of the model.
			const asked = cases().flatMap(({ said }) => {
				const left = has(said) && words.match(said) === undefined ? words.left(said) : undefined;
				return left === undefined ? [] : [{ said, left }];
			});
			return await inTurn(Array.from({ length: times }, () => asked).flat(), async ({ said, left }) => {
				// Anew each time: an answer is remembered otherwise.
				const meaning = new Meaning(setting);
				const found = await run.answer(said, () =>
					meaning.find(left.said, left.cards, (most, request) =>
						run.spending.pay("matcher", meaning.model, most, request),
					),
				);
				return { said, shown: found?.map(({ label }) => label) ?? [] };
			});
		});
		const known = new Map(cases().map((one) => [one.said, one]));
		const looked = answers.answers.map((one) => {
			const { card, doubt = false } = known.get(one.said) ?? {};
			return { ...one, card, doubt, right: one.shown.join() === (card ?? "") };
		});
		const wrong = looked.filter(({ shown, right }) => shown.length > 0 && !right);
		const meant = looked.filter(({ card, doubt }) => card !== undefined && !doubt);
		for (const { said, shown, card } of wrong) {
			say(`wrong card   ${said}: ${shown.join(", ")}, not ${card ?? "none"}`);
		}
		for (const { said, card } of meant.filter(({ shown }) => shown.length === 0)) {
			say(`missed       ${said}: ${card}`);
		}
		return settle("matcher", answers, {
			...options,
			scores: [
				{ what: "phrases shown a wrong card", count: wrong.length, of: looked.length, atMost: WRONG },
				{ what: "cards found, of those that mean what is said", ...share(meant, ({ right }) => right), atLeast: FOUND },
			],
		});
	});
}
