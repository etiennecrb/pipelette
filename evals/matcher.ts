// The matcher on what an adult says, against the starter's cards: does it find the card that means the same, and none
// for the rest? A wrong card costs the most. Run by hand, for it costs money: `npm run evals:matcher`. See README.md.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Matcher } from "../src/live/match.ts";
import { Meaning } from "../src/live/meaning.ts";
import { starterConcepts } from "../src/recipe/recipes.ts";
import { speech } from "../src/shared/speech/index.ts";
import { tried } from "./tried.ts";

/** What is said, and the card that means it, or none. `doubt`: that card or none, since families differ. */
type Case = { said: string; card?: string; doubt?: boolean };

const { setting, times } = tried("MATCHER");
const cases = JSON.parse(readFileSync(join(import.meta.dirname, "matcher.json"), "utf8")) as Case[];
const cards = starterConcepts("fr").map(({ label, kind, aliases }, index) => ({
	id: index + 1,
	label,
	kind,
	aliases: [...new Set([label, ...aliases])],
}));
const words = new Matcher(cards, speech("fr"));

const count = { right: 0, missed: 0, wrong: 0, unread: 0, asked: 0, byWords: 0 };
const waits: number[] = [];
let cost = 0;

async function look({ said, card, doubt }: Case, meaning: Meaning): Promise<void> {
	const match = words.match(said);
	const left = match === undefined ? words.left(said) : undefined;
	if (left === undefined) {
		count.byWords++;
		return;
	}
	const from = performance.now();
	let found: string[];
	try {
		const answer = await meaning.find(left.said, left.cards, async (_most, request) => {
			const answered = await request();
			cost += answered.cost ?? 0;
			return answered;
		});
		found = answer.map(({ label }) => label);
	} catch (error) {
		count.unread++;
		console.log(`no answer  ${said}: ${(error as Error).message}`);
		return;
	} finally {
		count.asked++;
		waits.push(performance.now() - from);
	}
	const right = found.join() === (card ?? "") || (doubt === true && found.length === 0);
	const failure = found.length === 0 ? "missed" : "wrong";
	count[right ? "right" : failure]++;
	if (!right) {
		console.log(`${failure.padEnd(10)} ${said}: ${found.join(", ") || "none"}, expected ${card ?? "none"}`);
	}
}

for (let time = 0; time < times; time++) {
	// Each time anew: an answer is remembered otherwise.
	const meaning = new Meaning(setting);
	const queue = [...cases];
	await Promise.all(
		Array.from({ length: 6 }, async () => {
			for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
				await look(next, meaning);
			}
		}),
	);
}
waits.sort((a, b) => a - b);
const at = (part: number) => `${((waits[Math.floor(waits.length * part)] ?? 0) / 1000).toFixed(1)} s`;
console.log(`${setting.model}, reasoning ${setting.reasoning ?? "unset"}, ${times} times each:
  right: ${count.right} of ${count.asked}; wrong card: ${count.wrong}; card missed: ${count.missed}; no answer: ${count.unread}
  answered in ${at(0.5)} half of the time, and in ${at(0.95)} for 95 of 100
  found by plain code, and not asked: ${count.byWords}; cost: $${cost.toFixed(4)}`);
