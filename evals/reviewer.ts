// The reviewer on pictures a person has judged: does it flag the bad ones, and leave the good ones alone? Run by hand,
// for it costs money: `npm run evals -- --model mistral-5-flash --reasoning low`. See README.md.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Bytes, type Picture, readPicture } from "../src/bank/pictures.ts";
import { type Checks, failed, type Question } from "../src/generate/checks.ts";
import { ChatReviewer } from "../src/generate/reviewer.ts";
import { clothesIn, sceneOf, wordsFor } from "../src/recipe/prompt.ts";
import { starterConcepts, starterPicture, starterRecipe } from "../src/recipe/recipes.ts";
import { tried } from "./tried.ts";

type Case = { picture: string; concept: string; scene?: string; doubt?: string; faults: Question[] };
type Expected = "good" | "bad" | "in doubt";
type Result = { picture: string; expected: Expected; flags: string[]; reasons: string[] };

const { setting, times } = tried("REVIEWER");
const reviewer = new ChatReviewer(setting);

const root = join(import.meta.dirname, "..");
const cases = JSON.parse(readFileSync(join(import.meta.dirname, "reviewer.json"), "utf8")) as Case[];
const { character, reference } = starterRecipe();
const starter = starterConcepts("fr");
/** The pictures kept here were drawn before the starter's pyjamas and coat had a colour of their own. */
const before = { ...character, pyjamas: "plain yellow pyjamas", coat: "red hooded coat" };

function pictureOf(data: Bytes): Picture {
	const picture = readPicture(data);
	if (picture === undefined) {
		throw new Error("a picture of the eval cannot be read");
	}
	return { type: picture.type, data: picture.data };
}

function expectedOf({ doubt, faults }: Case): Expected {
	if (doubt !== undefined) {
		return "in doubt";
	}
	return faults.length > 0 ? "bad" : "good";
}

let cost = 0;
let unread = 0;
const results: Result[] = [];

async function review(asked: Parameters<ChatReviewer["review"]>[0], name: string): Promise<Checks | undefined> {
	try {
		const answer = await reviewer.review(asked);
		cost += answer.cost ?? 0;
		return answer.checks;
	} catch (error) {
		console.error(`${name}: ${(error as Error).message}`);
		unread++;
		return undefined;
	}
}

for (const tested of cases) {
	const { picture, concept } = tested;
	const scene = tested.scene ?? starter.find(({ label }) => label === concept)?.scene ?? "";
	const checked = sceneOf(concept, scene, true);
	const wearer = picture.startsWith("evals/") ? before : character;
	const asked = {
		picture: pictureOf(new Uint8Array(readFileSync(join(root, picture)))),
		reference: pictureOf(starterPicture(reference)),
		label: concept,
		scene: wordsFor(checked, wearer),
		written: checked.text,
		clothes: clothesIn(checked, wearer),
		kind: "action" as const,
		guard: undefined,
		language: "fr" as const,
	};
	const expected = expectedOf(tested);
	const runs = await Promise.all(Array.from({ length: times }, () => review(asked, picture)));
	for (const checks of runs) {
		if (checks !== undefined) {
			const flags = failed(checks);
			results.push({ picture, expected, flags, reasons: flags.map((flag) => `${flag}: ${checks[flag].reason}`) });
			console.log(`${expected.padEnd(8)} ${picture.split("/").at(-1)}: ${flags.join(", ") || "no flag"}`);
		}
	}
}

const of = (expected: Expected) => results.filter((result) => result.expected === expected);
const flagged = (expected: Expected) =>
	`${of(expected).filter(({ flags }) => flags.length > 0).length} of ${of(expected).length}`;
const hands = of("bad").filter(({ flags }) => flags.includes("two_arms_two_hands")).length;
const name = `${reviewer.model}${setting.reasoning === undefined ? "" : `, reasoning ${setting.reasoning}`}`;
const summary = [
	`${name}, ${times} times each:`,
	`  bad pictures flagged: ${flagged("bad")}; for the arms or the hands: ${hands}`,
	`  good pictures flagged, a false alarm: ${flagged("good")}`,
	`  the one in doubt, flagged: ${flagged("in doubt")}`,
	`  answers that could not be read: ${unread}; cost: $${cost.toFixed(4)}`,
].join("\n");
console.log(summary);
const out = join(import.meta.dirname, "out");
mkdirSync(out, { recursive: true });
const file = `reviewer-${name.replaceAll(/[^\w.-]+/g, "-")}.json`;
writeFileSync(join(out, file), JSON.stringify({ summary, results }, null, 2));
