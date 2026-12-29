// The model that draws, on a fixed set, through the app's own harness: what a family would get, on one page a person
// looks at. Run by hand, for it costs money: `npm run evals:pictures -- --limit 0.5`. See README.md.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { html, raw } from "hono/html";
import { type Picture, pictureOf, readPicture } from "../src/bank/pictures.ts";
import { Refused } from "../src/bank/refused.ts";
import { changeSettings, DAILY_LIMIT_MAX } from "../src/bank/settings.ts";
import { command, say } from "../src/cli/terminal.ts";
import { config } from "../src/config.ts";
import { Database } from "../src/db/database.ts";
import {
	batchOf,
	type Candidate,
	candidatesOf,
	chooseCharacter,
	costOf,
	draftBatches,
	isSuggestion,
	sceneById,
} from "../src/generate/batches.ts";
import { failed, isFaulty } from "../src/generate/checks.ts";
import { PROPOSALS } from "../src/generate/harness.ts";
import { starterFor } from "../src/generate/likeness.ts";
import { type Text, t } from "../src/i18n.ts";
import { type Child, starterFamily, starterPicture, starterRecipe, useStarterRecipe } from "../src/recipe/recipes.ts";
import { sceneRead } from "../src/recipe/wording.ts";
import { services } from "../src/server/services.ts";
import { dollars, plain } from "../src/shared/language.ts";

type Drawings = {
	scenes: string[];
	feelings: string[];
	objects: string[];
	child: { character: Child; scenes: string[] };
	correction: { of: string; asked: string };
};
const PARTS = {
	scenes: "Scenes of the starter",
	feelings: "Feelings, whose scene the writer makes",
	objects: "Objects, whose scene the writer makes",
	child: "Another child",
	correction: "A correction: everything else must stay",
};
type Part = keyof typeof PARTS;

/** One drawing, or why there is none. `file` is beside the page. */
type Drawing = {
	name: string;
	file?: string;
	state: Candidate["state"];
	problem?: string;
	/** What the reviewer found, or nothing when it did not look. */
	flags?: { question: string; reason: string }[];
	cost: number;
	scene?: string;
	prompt: string | null;
};
/** One thing that was asked for, as often as `--times` says. */
type Item = {
	part: Part;
	label: string;
	/** What the new pictures are compared with. */
	beside?: { caption: string; picture: Picture };
	asked?: string;
	batches: number[];
	notes: string[];
	drawings: Drawing[];
};
type Run = { provider: string; model: string; writer: string; reviewer: string; date: string; summary: string[] };

const BY = "evals@localhost";
const set = JSON.parse(readFileSync(join(import.meta.dirname, "pictures.json"), "utf8")) as Drawings;

function options() {
	const { values } = parseArgs({
		options: {
			only: { type: "string" },
			times: { type: "string", default: "1" },
			limit: { type: "string", default: "0.5" },
		},
	});
	const [times, limit] = [Number(values.times), Number(values.limit)];
	if (!Number.isInteger(times) || times < 1) {
		throw new RangeError("--times must be a whole number, at least 1");
	}
	if (!(limit >= 0 && limit <= DAILY_LIMIT_MAX)) {
		throw new RangeError(`--limit must be an amount in US dollars, from 0 to ${DAILY_LIMIT_MAX}`);
	}
	const only = values.only?.split(",").map((name) => name.trim());
	const known = [...Object.keys(PARTS), ...set.scenes, ...set.feelings, ...set.objects];
	const unknown = only?.find((name) => !known.includes(name));
	if (unknown !== undefined) {
		throw new RangeError(`--only has "${unknown}", which is none of: ${known.join(", ")}`);
	}
	return { only, times, limit };
}

/** A time zone where the day has just begun: the app's limit is a day's, and a run must not get two. */
function freshDay(): string {
	const hour = new Date().getUTCHours();
	return hour <= 12 ? `Etc/GMT+${hour}` : `Etc/GMT-${24 - hour}`;
}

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

const dataUrl = ({ type, data }: Picture) => `data:${type};base64,${Buffer.from(data).toString("base64")}`;
const inWords = (question: string) => question.replaceAll("_", " ");

const STYLE = `
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 90rem; padding: 1rem; font: 1rem/1.45 system-ui, sans-serif; color: #222; background: #f4f4f2; }
h1, h2, h3, p, ul, figure { margin: 0; }
h2 { margin-top: 2.5rem; }
header p, .item > p { margin-top: .25rem; }
.item { margin-top: 1rem; padding: 1rem; background: #fff; border-radius: .5rem; }
.pictures { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: 1rem .75rem; margin-top: .75rem; }
@media (min-width: 50rem) { .pictures { grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr)); gap: 1.25rem; } }
img { display: block; width: 100%; border: 1px solid #ccc; }
figcaption { margin-top: .4rem; font-size: .875rem; overflow-wrap: break-word; }
figcaption ul { padding-left: 1.1rem; }
.approved img { border: 3px solid #2d7a46; }
.flagged img { border: 3px solid #b45309; }
.flagged strong, .none { color: #9a3412; }
.none { padding: 1rem; border: 1px dashed; }
.note { padding-left: .6rem; border-left: 3px solid #888; }
.scene { color: #555; }
`;

function figureOf({ name, file, flags, problem, cost, scene }: Drawing, pictures: ReadonlyMap<string, Picture>) {
	const picture = file === undefined ? undefined : pictures.get(file);
	const flagged = flags !== undefined && flags.length > 0;
	const said = flagged ? "flagged" : "no flag";
	return html`<figure class="${flagged ? "flagged" : ""}">
${picture === undefined ? html`<p class="none">No picture</p>` : html`<img src="${dataUrl(picture)}" alt="${name}">`}
<figcaption><strong>${name}${flags === undefined ? "" : `: ${said}`}</strong>, ${dollars(cost, "en")}
${problem === undefined ? "" : html`<p>${problem}</p>`}
${flagged ? html`<ul>${flags.map(({ question, reason }) => html`<li>${inWords(question)}: <span lang="fr">${reason}</span></li>`)}</ul>` : ""}
${scene === undefined ? "" : html`<p class="scene" lang="fr">${scene}</p>`}</figcaption></figure>`;
}

function pageOf(run: Run, items: readonly Item[], pictures: ReadonlyMap<string, Picture>): string {
	const itemOf = ({ label, asked, notes, beside, drawings }: Item) => html`<section class="item">
<h3 lang="fr">${label}</h3>
${asked === undefined ? "" : html`<p>Asked for: <span lang="fr">${asked}</span></p>`}
${notes.map((note) => html`<p class="note">${note}</p>`)}
<div class="pictures">
${beside === undefined ? "" : html`<figure class="approved"><img src="${dataUrl(beside.picture)}" alt="${beside.caption}"><figcaption><strong>${beside.caption}</strong></figcaption></figure>`}
${drawings.map((drawing) => figureOf(drawing, pictures))}
</div></section>`;
	const parts = Object.entries(PARTS).map(([part, title]) => {
		const own = items.filter((item) => item.part === part);
		return own.length === 0 ? "" : html`<h2>${title}</h2>${own.map(itemOf)}`;
	});
	return String(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pictures of ${run.model}</title><style>${raw(STYLE)}</style></head>
<body><header><h1>Pictures of ${run.model}</h1>
<p>${run.date}. Drawn by ${run.provider}, scenes by ${run.writer}, looked at by ${run.reviewer}.</p>
${run.summary.map((line) => html`<p>${line}</p>`)}</header>
${parts}</body></html>
`);
}

await command(async () => {
	const { only, times, limit } = options();
	const { images } = config.providers;
	const db = new Database(":memory:");
	changeSettings(db, { dailyLimit: limit });
	useStarterRecipe(db, BY, { adults: starterFamily("fr") });
	const { harness, spending } = services(db, config.providers, freshDay());
	if (harness.images === undefined || images === undefined) {
		throw new Refused("noImages");
	}

	const has = (part: Part) => only === undefined || only.includes(part);
	const chosen = (part: "scenes" | "feelings" | "objects") =>
		set[part].filter((label) => has(part) || only?.includes(label));
	const { correction, child } = set;
	const scenes = chosen("scenes");
	if (has("correction") && !scenes.includes(correction.of)) {
		scenes.push(correction.of);
	}

	const items: Item[] = [];
	function add(part: Part, label: string, more: Pick<Item, "beside" | "asked"> = {}): Item {
		const item: Item = { part, label, ...more, batches: [], notes: [], drawings: [] };
		items.push(item);
		return item;
	}
	/** Has `item` drawn, or writes on it why the app refuses. */
	function start(item: Item, ask: () => number): void {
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
	const startTimes = (item: Item, ask: () => number) => {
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
			harness.order({ label, by: BY, wanted: 1, company: { adult } }),
		);
	}

	/** Waits for what was `started`, and keeps what came. */
	async function finish(started: readonly Item[]): Promise<void> {
		await Promise.all(
			started.flatMap((item) =>
				item.batches.map(async (id) => {
					await harness.settled(id);
					const batch = batchOf(db, id);
					if (batch !== undefined && isSuggestion(batch)) {
						item.notes.push("The app offers a sign for this word first: it was drawn all the same.");
						harness.goOn(id);
						await harness.settled(id);
					}
					const candidates = candidatesOf(db, id);
					const drawn = candidates.filter(({ pictureId }) => pictureId !== null).length;
					const flagged = candidates.filter(({ checks }) => isFaulty(checks)).length;
					say(`  ${item.label}: ${drawn} drawn, ${flagged} flagged`);
				}),
			),
		);
		// The requests that were out counted at their highest: now that none is, there may be room for one more.
		for (const id of started.flatMap(({ batches }) => batches)) {
			if (batchOf(db, id)?.problem === "limitReached") {
				harness.goOn(id);
				await harness.settled(id);
			}
		}
		for (const item of started) {
			keep(item);
		}
	}

	const pictures = new Map<string, Picture>();
	/** The words of a problem. The app's own, of a day's limit, would send one to its settings. */
	const why = (problem: Text) =>
		problem === "limitReached" ? "Stopped here: the limit of the run was reached." : t("en", problem);
	/** Reads what `item` came to. The words of its scenes are those of the child of the moment. */
	function keep(item: Item): void {
		for (const [index, id] of item.batches.entries()) {
			const problem = batchOf(db, id)?.problem;
			if (problem) {
				item.notes.push(why(problem));
			}
			const candidates = candidatesOf(db, id).sort((a, b) => a.place - b.place || a.round - b.round);
			for (const candidate of candidates) {
				const { place, round, state, checks, cost, prompt } = candidate;
				// Either the batches or the places count: the proposals alone are several in one batch.
				const number = index + place;
				const picture = candidate.pictureId === null ? undefined : pictureOf(db, candidate.pictureId);
				const words = plain(`${item.part} ${item.label} ${number} ${round}`).replaceAll(/[^a-z0-9]+/g, "-");
				const file = picture && `${words}.${picture.type.split("/")[1]}`;
				if (picture && file) {
					pictures.set(file, picture);
				}
				const scene = candidate.sceneId === null ? undefined : sceneById(db, candidate.sceneId)?.text;
				item.drawings.push({
					name: `New picture ${number}${round === 1 ? "" : ", drawn again"}`,
					...(file && { file }),
					state,
					...(candidate.problem && { problem: why(candidate.problem) }),
					...(checks && {
						flags: failed(checks).map((question) => ({ question, reason: checks[question].reason })),
					}),
					cost,
					...(scene && item.asked === undefined && { scene: sceneRead(db, "fr", scene) }),
					prompt,
				});
			}
		}
	}

	const words = [...chosen("feelings"), ...chosen("objects")];
	const childScenes = has("child") ? child.scenes : [];
	const proposals = has("child") ? PROPOSALS : 0;
	const corrections = has("correction") ? times : 0;
	const ideas = times * (scenes.length + words.length + childScenes.length);
	const edits = proposals + corrections;
	// A proposal and a correction are drawn once, and what is typed for each is put in English.
	const most =
		ideas * harness.highestCost(1) + harness.usualCost(edits) + (edits > 0 ? 2 : 0) * (harness.assistant?.highest ?? 0);
	say(`${ideas + edits} pictures by ${harness.images.model}, before those drawn again for a flag.`);
	say(
		`Usual cost: ${dollars(harness.usualCost(ideas + edits), "en")}; ${dollars(most, "en")} at most. Nothing is spent past ${dollars(limit, "en")}.`,
	);

	for (const label of scenes) {
		drawScene("scenes", label);
	}
	for (const part of ["feelings", "objects"] as const) {
		for (const label of chosen(part)) {
			startTimes(add(part, label), () => harness.order({ label, by: BY, wanted: 1 }));
		}
	}
	let draftId = 0;
	const portrait = has("child") ? add("child", "Portrait", { asked: child.character.description }) : undefined;
	if (portrait !== undefined) {
		start(portrait, () => {
			const { style } = starterRecipe();
			draftId = harness.propose({ character: { ...child.character, adults: [], siblings: [] }, style, by: BY });
			return draftBatches(db, draftId)[0]?.id ?? 0;
		});
	}
	await finish([...items]);

	// What starts from a picture of the first round. The child changes only now: the scenes above had the starter's.
	const first = items.length;
	const source = items.find(({ part, label }) => part === "scenes" && label === correction.of);
	const before = source?.batches.flatMap((id) => candidatesOf(db, id)).find(({ state }) => state === "ready");
	if (corrections > 0) {
		const picture = before?.pictureId == null ? undefined : pictureOf(db, before.pictureId);
		const item = add("correction", correction.of, {
			asked: correction.asked,
			...(picture && { beside: { caption: "Before", picture } }),
		});
		if (before === undefined) {
			item.notes.push("The picture to correct was not drawn.");
		} else {
			startTimes(item, () => harness.fix(before.id, BY, [], correction.asked));
		}
	}
	const reference = portrait?.batches.flatMap((id) => candidatesOf(db, id)).find(({ state }) => state === "ready");
	if (portrait !== undefined && reference === undefined) {
		portrait.notes.push("There is no portrait to draw this child from: their scenes were left out.");
	} else if (portrait !== undefined && reference !== undefined) {
		chooseCharacter(db, draftId, reference.id, BY);
		portrait.notes.push(`New picture ${reference.place} is the reference of the pictures below.`);
		for (const label of childScenes) {
			drawScene("child", label);
		}
	}
	await finish(items.slice(first));

	const all = items.flatMap(({ batches }) => batches.flatMap((id) => candidatesOf(db, id)));
	const looked = all.filter(({ round, checks }) => round === 1 && checks !== undefined);
	const without = all.filter(({ state }) => state === "failed").length;
	const [spent, drawing] = [spending.today(), costOf(all)];
	const limited = items.some(({ batches }) => batches.some((id) => batchOf(db, id)?.problem === "limitReached"));
	const summary = [
		`${pictures.size} pictures for ${dollars(spent, "en")}: ${dollars(drawing, "en")} to draw and check them, ${dollars(Math.max(0, spent - drawing), "en")} for the words.`,
		`${looked.filter(({ checks }) => isFaulty(checks)).length} of ${looked.length} first tries were flagged.`,
		...(without > 0 ? [`Pictures that never came: ${without}.`] : []),
		...(limited ? [`Stopped at the limit of ${dollars(limit, "en")}: the set is not whole.`] : []),
	];
	const { name, model } = harness.images;
	const at = new Date().toISOString();
	const run: Run = {
		provider: images === "fake" ? name : `${name}, ${new URL(images.baseUrl).host}`,
		model,
		writer: harness.writer?.model ?? "nobody",
		reviewer: harness.reviewer?.model ?? "nobody",
		date: `${at.slice(0, 16).replace("T", " ")} UTC`,
		summary,
	};
	const folder = `pictures-${at.replaceAll(/[:.]/g, "")}-${model.replaceAll(/[^\w.-]+/g, "-")}`;
	const out = join(import.meta.dirname, "out", folder);
	mkdirSync(out, { recursive: true });
	for (const [file, { data }] of pictures) {
		writeFileSync(join(out, file), data);
	}
	const kept = items.map(({ part, label, asked, notes, drawings }) => ({ part, label, asked, notes, drawings }));
	writeFileSync(join(out, "results.json"), JSON.stringify({ ...run, spent, items: kept }, null, 2));
	writeFileSync(join(out, "index.html"), pageOf(run, items, pictures));
	db.close();
	say([...summary, `Look at ${join(out, "index.html")}`].join("\n"));
	return !limited;
});
