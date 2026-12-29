// The model that draws, through the app's own harness: what a family gets for the words and the changes they ask for,
// scored by someone who is not told what each picture should show, and on a page a person looks at. Run by hand, for it
// costs money: `npm run evals:pictures`. See README.md.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type Picture, pictureOf, readPicture } from "../src/bank/pictures.ts";
import { Refused } from "../src/bank/refused.ts";
import { changeSettings } from "../src/bank/settings.ts";
import { command, say } from "../src/cli/terminal.ts";
import { config } from "../src/config.ts";
import {
	batchOf,
	candidateOf,
	candidatesOf,
	chooseCharacter,
	costOf,
	draftBatches,
	isSuggestion,
	sceneById,
} from "../src/generate/batches.ts";
import { failed, isFaulty } from "../src/generate/checks.ts";
import { PROPOSALS, WANTED } from "../src/generate/harness.ts";
import { starterFor } from "../src/generate/likeness.ts";
import { type Text, t } from "../src/i18n.ts";
import { type Child, starterPicture, starterRecipe } from "../src/recipe/recipes.ts";
import { sceneRead } from "../src/recipe/wording.ts";
import { services } from "../src/server/services.ts";
import { dollars, plain } from "../src/shared/language.ts";
import { asked, type Bank, BY, bankOn, type Changed, drawnBefore, newBank, resultOf, type Word } from "./bank.ts";
import { freshDay, inTurn, outcomeOf, outOf, Run, type Score, settle, share } from "./bench.ts";
import { type About, type Item, PARTS, type Part, pageOf } from "./page.ts";
import { isNamed, Stranger } from "./stranger.ts";
import { HOW, howOf } from "./tried.ts";

/** What is drawn for a person to look at, which nothing scores. */
type Drawings = {
	scenes: string[];
	feelings: string[];
	objects: string[];
	child: { character: Child; scenes: string[] };
};
/** Something asked for, in the bank it is drawn in, with what its picture is held to. */
type Ordered = Item & Pick<Word, "named" | "seen" | "withoutChild"> & { bank: Bank; time?: number };

const set = JSON.parse(readFileSync(join(import.meta.dirname, "pictures.json"), "utf8")) as Drawings;
const words = asked.words.filter(({ seen }) => seen !== undefined);

/** The parts with a score, which are drawn unless `--only` says otherwise. */
const SCORED: readonly Part[] = ["words", "changes"];
const USUAL = { times: 1, limit: 0.5 };
const NAMED = 0.9;
const SEEN = 0.9;
/**
 * What a picture without the child of the bank is held to: only that child may be its subject. Anyone else is welcome,
 * children too, as part of the place.
 */
const NOBODY_ELSE =
	"Nobody is the main character of the picture: no one is much larger and nearer to us than the other people there";
/** There are two such pictures in a run: one may be a chance, both are a fault. */
const ABOUT_ELSE = 0.5;
/** A picture that is flagged is drawn again, and a family waits twice as long. */
const FLAGGED = 0.15;

function options() {
	const { values } = parseArgs({ options: { ...HOW, ideas: { type: "string", default: "1" } } });
	const { only = [...SCORED], ...how } = howOf(values, USUAL);
	const ideas = Number(values.ideas);
	if (!Number.isInteger(ideas) || ideas < 1 || ideas > WANTED) {
		throw new RangeError(`--ideas is a whole number, from 1 to ${WANTED}`);
	}
	const labels = [...words, ...asked.changes].map(({ label }) => label);
	const known = [...Object.keys(PARTS), ...labels, ...set.scenes, ...set.feelings, ...set.objects];
	const unknown = only.find((name) => !known.includes(name));
	if (unknown !== undefined) {
		throw new RangeError(`--only has "${unknown}", which is none of: ${[...new Set(known)].join(", ")}`);
	}
	return { ...how, only, ideas };
}

/** Whether `item` was to be seen without the child and was not: the writer says who is in each idea. */
const isLeftOut = ({ withoutChild, drawings }: Ordered): boolean =>
	withoutChild === true && !drawings.some(({ withChild, judged }) => withChild === false && judged !== undefined);

function pictureNamed(name: string): Picture {
	const picture = readPicture(starterPicture(name));
	if (picture === undefined) {
		throw new Error(`the starter's ${name} cannot be read`);
	}
	return picture;
}

function starterOf(label: string) {
	const starter = starterFor([label], "fr");
	if (starter === undefined) {
		throw new Error(`"${label}" is not a concept of the starter`);
	}
	return starter;
}

await command(async () => {
	const { only, times, ideas, limit, keep } = options();
	const { images, reviewer } = config.providers;
	const db = newBank();
	changeSettings(db, { dailyLimit: limit });
	const { harness, spending } = services(db, config.providers, freshDay());
	if (harness.images === undefined || images === undefined) {
		throw new Refused("noImages");
	}
	const run = new Run(limit, spending);
	const stranger = reviewer === undefined || reviewer === "fake" ? undefined : new Stranger(reviewer, spending);
	const main: Bank = { db, harness };

	const has = (part: Part) => only.includes(part);
	/** Labels alone are drawn in every part that has them, and with parts in these alone. */
	const labelled = only.filter((name) => !Object.hasOwn(PARTS, name));
	const isChosen = (part: Part, label: string) =>
		labelled.length === 0 ? has(part) : labelled.includes(label) && (has(part) || labelled.length === only.length);
	const chosen = (part: "scenes" | "feelings" | "objects") => set[part].filter((label) => isChosen(part, label));

	const items: Ordered[] = [];
	const pictures = new Map<string, Picture>();
	function add(part: Part, label: string, more: Partial<Ordered> = {}): Ordered {
		const item: Ordered = { part, label, bank: main, ...more, batches: [], notes: [], drawings: [] };
		items.push(item);
		return item;
	}
	/** Has `item` drawn, or writes on it why the app refuses. */
	function start(item: Ordered, ask: () => number): void {
		try {
			item.batches.push(ask());
		} catch (error) {
			if (!(error instanceof Refused)) {
				throw error;
			}
			const refusal = t("en", error.text, error.values);
			item.notes.push(refusal);
			say(`  ${item.label}: ${refusal}`);
		}
	}
	const startTimes = (item: Ordered, ask: () => number) => {
		for (let time = 0; time < times; time++) {
			start(item, ask);
		}
	};
	function drawScene(part: Part, label: string): void {
		const { picture, adult } = starterOf(label);
		const beside =
			picture === undefined ? undefined : { caption: "Starter's, approved", picture: pictureNamed(picture) };
		// The adult of the approved picture, rather than the next in turn: the two are compared.
		startTimes(add(part, label, beside === undefined ? {} : { beside }), () =>
			harness.order({ label, by: BY, wanted: 1, company: { adult: adult === undefined ? [] : [adult] } }),
		);
	}

	/** The words of a problem. The app's own, of a day's limit, would send one to its settings. */
	const why = (problem: Text) =>
		problem === "limitReached" ? "Stopped here: the limit of the run was reached." : t("en", problem);
	/** Waits for what was `started`, reads what came, and has the stranger look at it. */
	async function finish(started: readonly Ordered[]): Promise<void> {
		const waiting = started.map(async (item) => {
			const { bank, label, batches, notes } = item;
			await Promise.all(
				batches.map((id) =>
					run.answer(label, async () => {
						await bank.harness.settled(id);
						const batch = batchOf(bank.db, id);
						if (batch !== undefined && isSuggestion(batch)) {
							notes.push("The app offers a sign for this word first: it was drawn all the same.");
						}
						const candidates = await resultOf(bank, id);
						const drawn = candidates.filter(({ pictureId }) => pictureId !== null).length;
						run.unread += candidates.filter(({ state }) => state === "failed").length;
						say(`  ${label}: ${drawn} drawn, ${candidates.filter(({ checks }) => isFaulty(checks)).length} flagged`);
					}),
				),
			);
			read(item);
		});
		await Promise.all(waiting);
		await inTurn(started, judge);
	}

	/** Reads what `item` came to. The words of its scenes are those of the child of the moment. */
	function read(item: Ordered): void {
		const { db, harness } = item.bank;
		for (const [index, id] of item.batches.entries()) {
			const batch = batchOf(db, id);
			if (batch?.problem) {
				item.notes.push(why(batch.problem));
			}
			const candidates = candidatesOf(db, id).sort((a, b) => a.place - b.place || a.round - b.round);
			for (const candidate of candidates) {
				const { place, round, state, checks, cost, prompt, replaced } = candidate;
				const number = (item.time ?? 0) + index * (batch?.wanted ?? 1) + place;
				const picture = candidate.pictureId === null ? undefined : pictureOf(db, candidate.pictureId);
				const words = plain(`${item.part} ${item.label} ${item.asked?.slice(0, 40) ?? ""} ${number} ${round}`);
				const file = picture && `${words.replaceAll(/[^a-z0-9]+/g, "-")}.${picture.type.split("/")[1]}`;
				if (picture && file) {
					pictures.set(file, picture);
				}
				const scene = candidate.sceneId === null ? undefined : sceneById(db, candidate.sceneId);
				item.drawings.push({
					name: `New picture ${number}${round === 1 ? "" : ", drawn again"}`,
					...(file && { file }),
					state,
					replaced,
					...(candidate.problem && { problem: why(candidate.problem) }),
					...(checks &&
						harness.reviewer && {
							flags: failed(checks).map((question) => ({ question, reason: checks[question].reason })),
						}),
					cost,
					...(scene && { scene: sceneRead(db, "fr", scene.text), withChild: scene.withCharacter }),
					prompt,
				});
			}
		}
	}

	/** What the stranger says of the pictures of `item` that a family is shown: one drawn again takes the first's place. */
	async function judge(item: Ordered): Promise<void> {
		const { label, notes, drawings, named, seen, withoutChild } = item;
		if (stranger === undefined || seen === undefined) {
			return;
		}
		for (const drawing of drawings) {
			const picture = drawing.file === undefined ? undefined : pictures.get(drawing.file);
			if (picture === undefined || drawing.replaced) {
				continue;
			}
			// Apart, and the name first: what is looked for would give it away.
			const titles = named && (await run.answer(label, () => stranger.name(picture), { timed: false }));
			const statements = withoutChild && drawing.withChild === false ? [...seen, NOBODY_ELSE] : seen;
			const found = await run.answer(label, () => stranger.see(picture, statements), { timed: false });
			drawing.judged = {
				...(named && titles && { titles, named: isNamed(titles, named) }),
				seen: found ?? [],
			};
		}
		if (isLeftOut(item)) {
			notes.push("No picture came without the child: whether somebody else is its subject was not asked.");
			say(`  ${label}: no picture without the child`);
		}
	}

	/** Each change in the picture that the one before it gave, as a family goes on. In a bank where nothing else is. */
	async function drawChanges({ changed, time }: { changed: Changed; time: number }): Promise<void> {
		// With the same providers and the same limit.
		const { images, writer, reviewer, assistant } = harness;
		const bank = bankOn({ spending, images, writer, reviewer, assistant });
		let from = drawnBefore(bank.db, changed);
		for (const change of changed.changes) {
			const before = pictureOf(bank.db, candidateOf(bank.db, from)?.pictureId ?? 0);
			const item = add("changes", changed.label, {
				bank,
				time,
				asked: change.asked,
				seen: change.seen,
				...(before && { beside: { caption: "Before", picture: before } }),
			});
			start(item, () => bank.harness.fix(from, BY, [], change.asked));
			await finish([item]);
			const made = item.batches.flatMap((id) => candidatesOf(bank.db, id)).find(({ state }) => state === "ready");
			if (made === undefined) {
				return;
			}
			from = made.id;
		}
	}

	const drawnWords = words
		.filter(({ label }) => isChosen("words", label))
		.map((word) => ({ ...word, ideas: Math.max(ideas, word.withoutChild ? 2 : 1) }));
	const drawnChanges = asked.changes.filter(({ label }) => isChosen("changes", label));
	const changes = Array.from({ length: times }, (_, time) => drawnChanges.map((changed) => ({ changed, time }))).flat();
	const [scenes, feelings, objects] = [chosen("scenes"), chosen("feelings"), chosen("objects")];
	const childScenes = has("child") ? set.child.scenes : [];
	const count =
		times * (scenes.length + feelings.length + objects.length + childScenes.length) +
		drawnWords.reduce((sum, word) => sum + times * word.ideas, 0) +
		changes.reduce((sum, { changed }) => sum + changed.changes.length, 0) +
		(has("child") ? PROPOSALS : 0);
	const most = count * (harness.highestCost(1) + 2 * (harness.reviewer?.highest ?? 0));
	if (count === 0) {
		throw new RangeError("--only leaves nothing to draw: a label goes with a part that has it, or alone");
	}
	say(`${count} pictures by ${harness.images.model}, before those drawn again for a flag.`);
	say(
		`Usual cost: ${dollars(harness.usualCost(count), "en")}; ${dollars(most, "en")} at most. Nothing is spent past ${dollars(limit, "en")}.`,
	);

	for (const { label, ideas, named, seen, withoutChild, company } of drawnWords) {
		startTimes(add("words", label, { named, seen, withoutChild }), () =>
			harness.order({ label, by: BY, wanted: ideas, company }),
		);
	}
	for (const label of scenes) {
		drawScene("scenes", label);
	}
	for (const part of ["feelings", "objects"] as const) {
		for (const label of chosen(part)) {
			startTimes(add(part, label), () => harness.order({ label, by: BY, wanted: 1 }));
		}
	}
	let draftId = 0;
	const { character } = set.child;
	const portrait = has("child") ? add("child", "Portrait", { asked: character.description }) : undefined;
	if (portrait !== undefined) {
		start(portrait, () => {
			const { style } = starterRecipe();
			draftId = harness.propose({ character: { ...character, adults: [], siblings: [] }, style, by: BY });
			return draftBatches(db, draftId)[0]?.id ?? 0;
		});
	}
	await finish([...items]);
	await inTurn(changes, drawChanges);

	// The child changes only now: the scenes above had the starter's.
	const reference = portrait?.batches.flatMap((id) => candidatesOf(db, id)).find(({ state }) => state === "ready");
	if (portrait !== undefined && reference === undefined) {
		portrait.notes.push("There is no portrait to draw this child from: their scenes were left out.");
	} else if (portrait !== undefined && reference !== undefined) {
		const first = items.length;
		chooseCharacter(db, draftId, reference.id, BY);
		portrait.notes.push(`New picture ${reference.place} is the reference of the pictures below.`);
		for (const label of childScenes) {
			drawScene("child", label);
		}
		await finish(items.slice(first));
	}

	const all = items.flatMap(({ bank, batches }) => batches.flatMap((id) => candidatesOf(bank.db, id)));
	const looked = all.filter(({ round, checks }) => round === 1 && checks !== undefined);
	const missing = all.filter(({ state }) => state === "failed").length;
	const judged = items.flatMap(({ drawings }) => drawings.flatMap((drawing) => drawing.judged ?? []));
	const called = judged.filter(({ named }) => named !== undefined);
	const looks = judged.flatMap((one) => one.seen);
	const seen = looks.filter(({ what }) => what !== NOBODY_ELSE);
	const without = looks.filter(({ what }) => what === NOBODY_ELSE);
	const scores: Score[] = [
		{
			what: "words found by someone who is not told them",
			...share(called, ({ named }) => named === true),
			atLeast: NAMED,
		},
		{ what: "things that must be seen, seen", ...share(seen, ({ ok }) => ok), atLeast: SEEN },
		{
			what: "pictures without the child that are about somebody else",
			...share(without, ({ ok }) => !ok),
			atMost: ABOUT_ELSE,
		},
		{ what: "first tries flagged", ...share(looked, ({ checks }) => isFaulty(checks)), atMost: FLAGGED },
	];
	const [spent, drawing] = [spending.today(), costOf(all)];
	const summary = [
		`${pictures.size} pictures for ${dollars(spent, "en")}: ${dollars(drawing, "en")} to draw and check them, ${dollars(Math.max(0, spent - drawing), "en")} for the words and the stranger.`,
		...scores.filter(({ of }) => of > 0).map(({ what, count, of }) => `${count} of ${of} ${what}.`),
		...(missing > 0 ? [`Pictures that never came: ${missing}.`] : []),
		...(run.limited ? [`Stopped at the limit of ${dollars(limit, "en")}: the set is not whole.`] : []),
	];
	const { name, model } = harness.images;
	const at = new Date().toISOString();
	const about: About = {
		provider: images === "fake" ? name : `${name}, ${new URL(images.baseUrl).host}`,
		model,
		writer: harness.writer?.model ?? "nobody",
		reviewer: harness.reviewer?.model ?? "nobody",
		date: `${at.slice(0, 16).replace("T", " ")} UTC`,
		summary,
	};
	const out = outOf(`pictures-${at.replaceAll(/[:.]/g, "")}`, model);
	mkdirSync(out, { recursive: true });
	for (const [file, { data }] of pictures) {
		writeFileSync(join(out, file), data);
	}
	const kept = items.map(({ part, label, asked, notes, drawings }) => ({ part, label, asked, notes, drawings }));
	writeFileSync(join(out, "results.json"), JSON.stringify({ ...about, spent, items: kept }, null, 2));
	writeFileSync(join(out, "index.html"), pageOf(about, items, pictures));
	say([...summary, `Look at ${join(out, "index.html")}`].join("\n"));
	if (judged.length === 0) {
		return !run.limited;
	}
	const whole = labelled.length === 0 && SCORED.every(has) && !items.some(isLeftOut);
	const outcome = await outcomeOf("pictures", run, whole);
	return settle("pictures", outcome, { model: `${model}, scenes by ${about.writer}`, scores, keep });
});
