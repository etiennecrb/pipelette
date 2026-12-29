// What a run of the pictures eval drew, on one page to open or to send: every picture beside what it is compared with,
// and what the reviewer and the stranger said of it. A score says whether to look, and the page is where one looks.

import { html, raw } from "hono/html";
import type { Picture } from "../src/bank/pictures.ts";
import type { Candidate } from "../src/generate/batches.ts";
import { dollars } from "../src/shared/language.ts";
import type { Seen } from "./stranger.ts";

export const PARTS = {
	words: "Words that families ask for",
	changes: "Changes asked for in words: everything else must stay",
	scenes: "Scenes of the starter",
	feelings: "Feelings, whose scene the writer makes",
	objects: "Objects, whose scene the writer makes",
	child: "Another child",
};
export type Part = keyof typeof PARTS;

/** What the stranger said of a picture. */
export type Judged = { titles?: string[]; named?: boolean; seen: Seen[] };

/** One drawing, or why there is none. `file` is beside the page. */
export type Drawing = {
	name: string;
	file?: string;
	state: Candidate["state"];
	/** Another one was drawn in its place. */
	replaced: boolean;
	problem?: string;
	/** What the reviewer found, or nothing when it did not look. */
	flags?: { question: string; reason: string }[];
	judged?: Judged;
	cost: number;
	scene?: string;
	/** Whether the child of the bank is in the scene. */
	withChild?: boolean;
	prompt: string | null;
};
/** One thing that was asked for, as often as `--times` says. */
export type Item = {
	part: Part;
	label: string;
	/** What the new pictures are compared with. */
	beside?: { caption: string; picture: Picture };
	asked?: string;
	batches: number[];
	notes: string[];
	drawings: Drawing[];
};
export type About = {
	provider: string;
	model: string;
	writer: string;
	reviewer: string;
	date: string;
	summary: string[];
};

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
.flagged strong, .none, .wrong { color: #9a3412; }
.none { padding: 1rem; border: 1px dashed; }
.note { padding-left: .6rem; border-left: 3px solid #888; }
.scene { color: #555; }
`;

function judgementOf({ titles, named, seen }: Judged) {
	const wrong = seen.filter(({ ok }) => !ok);
	return html`${titles === undefined ? "" : html`<p class="${named === false ? "wrong" : ""}">Called: <span lang="fr">${titles.join(", ")}</span></p>`}
${wrong.length === 0 ? "" : html`<ul class="wrong">${wrong.map(({ what, reason }) => html`<li>Not seen: ${what}. ${reason}</li>`)}</ul>`}`;
}

function figureOf(
	{ name, file, flags, judged, problem, cost, scene }: Drawing,
	pictures: ReadonlyMap<string, Picture>,
) {
	const picture = file === undefined ? undefined : pictures.get(file);
	const flagged = flags !== undefined && flags.length > 0;
	const said = flagged ? "flagged" : "no flag";
	return html`<figure class="${flagged ? "flagged" : ""}">
${picture === undefined ? html`<p class="none">No picture</p>` : html`<img src="${dataUrl(picture)}" alt="${name}">`}
<figcaption><strong>${name}${flags === undefined ? "" : `: ${said}`}</strong>, ${dollars(cost, "en")}
${problem === undefined ? "" : html`<p>${problem}</p>`}
${flagged ? html`<ul>${flags.map(({ question, reason }) => html`<li>${inWords(question)}: <span lang="fr">${reason}</span></li>`)}</ul>` : ""}
${judged === undefined ? "" : judgementOf(judged)}
${scene === undefined ? "" : html`<p class="scene" lang="fr">${scene}</p>`}</figcaption></figure>`;
}

export function pageOf(run: About, items: readonly Item[], pictures: ReadonlyMap<string, Picture>): string {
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
