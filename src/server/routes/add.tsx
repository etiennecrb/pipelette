// Adding cards: what someone types, or says, is read as a list of cards, each with what there is of it already. They look
// the list over, and one button then has the new ones drawn, adds the pictures that are ready, and puts back the cards
// that were taken out.

import type { Hono } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import { activeCards, cardsTakenOut, conceptOf, keepConcept, LABEL_MAX, restoreCard } from "../../bank/bank.ts";
import { Refused } from "../../bank/refused.ts";
import { batchOf, companyKept, toReview } from "../../generate/batches.ts";
import { choicesFrom } from "../../generate/company.ts";
import { ASKED_MAX } from "../../generate/harness.ts";
import { hear } from "../../live/hearing.ts";
import type { Unmatched } from "../../live/unmatched.ts";
import { neverWithAChild } from "../../recipe/decency.ts";
import { onOneLine } from "../../shared/language.ts";
import type { Send } from "../../shared/request.ts";
import { comparedName, speech } from "../../shared/speech/index.ts";
import { isSameLine, type Line } from "../../shared/speech/language.ts";
import { AddDialog, type Asked, type Wanted, WantedList, type WantedView } from "../../ui/studio/add.tsx";
import { type Context, type Env, field, goTo } from "../http.ts";
import type { Services } from "../services.ts";
import { type Brought, bringOf, whereIs } from "./bring.ts";
import { allOf, formOf, pagesOf } from "./pages.ts";

/** How many of the phrases heard without a card are proposed: the latest, as many as one sees at a glance. */
const HEARD_SHOWN = 8;

/** Draws the dialog for the bank's page. With `words`, it opens by itself, and they are read already. */
export type Adding = (c: Context, words?: string) => JSX.Element;

/** A list as a form holds it: its cards, and the words they were read from. `lost`: something was said, and no card. */
type List = { lines: readonly Asked[]; text: string; lost?: boolean };

/** `label` as one may keep it: whole words, as many as fit. */
function fitting(label: string): string {
	const line = onOneLine(label);
	return line.length <= LABEL_MAX ? line : line.slice(0, line.lastIndexOf(" ", LABEL_MAX) + 1 || LABEL_MAX).trim();
}
const checked = ({ said, label, scene, company, anew = false }: Asked): Asked => ({
	company,
	anew,
	said: onOneLine(said),
	label: fitting(label),
	...(scene === undefined || scene === "" ? {} : { scene: onOneLine(scene).slice(0, ASKED_MAX) }),
});

const once = (lines: readonly Asked[]) =>
	lines.filter((line, index) => lines.findIndex((one) => isSameLine(one, line)) === index);

/** Texts as one would type them, one after the other. */
const joined = (...texts: readonly string[]) =>
	texts
		.map((text) => text.replaceAll(/^[\s,;.]+|[\s,;.]+$/g, ""))
		.filter((text) => text !== "")
		.join(", ");

export function addRoutes(
	app: Hono<Env>,
	services: Services,
	{ unmatched, send }: { unmatched: Unmatched; send?: Send | undefined },
): Adding {
	const { db, harness, spending, providers } = services;
	const { spoken, recipeNow, openIdeas, starterView, companyIn } = pagesOf(services);
	const { addReady, said } = bringOf(services);

	/** Each of `lines` with what there is of it already, and so with what would be done for it. */
	function wanted(c: Context, lines: readonly Asked[]): Wanted[] {
		if (lines.length === 0) {
			return [];
		}
		const name = (text: string) => comparedName(text, spoken(c));
		type Named = { label: string; aliases: readonly string[] };
		/** The names of each thing there is, compared once for all the lines. */
		const compared = new Map<Named, string[]>();
		const namesOf = (one: Named): string[] => {
			const names = compared.get(one) ?? [one.label, ...one.aliases].map(name);
			compared.set(one, names);
			return names;
		};
		const waits = toReview(db).map((one) => ({ ...one, aliases: conceptOf(db, one.id)?.aliases ?? [] }));
		const cards = activeCards(db);
		const out = cardsTakenOut(db);
		const { ready, redraw } = starterView(c, cards);
		const choicesFor = choicesFrom(db, spoken(c));

		/** What there is already of the first thing that `is` what `line` asks for. */
		function there(line: Asked, is: (one: Named) => boolean): Wanted | undefined {
			const [waiting, card] = [waits.find(is), cards.find(is)];
			if (line.scene !== undefined) {
				// The picture they describe is one more for it.
				const known = card ?? waiting;
				const conceptId = card?.conceptId ?? waiting?.id;
				return known && drawn(line, { name: known.label, card, conceptId });
			}
			if (waiting !== undefined) {
				const { ideas, abstract } = openIdeas(c, waiting.id);
				const shot = ideas.find(({ shot }) => shot?.shown !== undefined)?.shot;
				const fate = waiting.drawing ? "busy" : "waiting";
				return { ...line, name: waiting.label, fate, shown: shot?.shown, abstract, conceptId: waiting.id };
			}
			if (card !== undefined) {
				const its = { name: card.label, card, conceptId: card.conceptId };
				const more = harness.images === undefined ? undefined : harness.moreFor(card.conceptId);
				return line.anew ? drawn(line, its) : { ...line, ...its, fate: "there", instead: more };
			}
			const gone = out.find(is);
			if (gone !== undefined) {
				return { ...line, name: gone.label, fate: "restored", card: gone };
			}
			const starter = ready.find(is);
			if (starter !== undefined) {
				return { ...line, name: starter.label, fate: "added", starter };
			}
			const other = redraw.find(is);
			if (other === undefined) {
				return undefined;
			}
			const asked = { ...line, label: other.label };
			// The picture that comes with the app shows whom it shows, where it does: other people need another one.
			if (companyKept(line.company ?? {}) !== null) {
				return drawn(asked);
			}
			const redrawn = drawn(asked, { name: other.label });
			return redrawn.fate === "drawn"
				? { ...redrawn, label: line.label, fate: "redrawn", pictures: 1, starter: other }
				: redrawn;
		}

		/**
		 * What is drawn for `line`, for a card or a word there is when it is one of `its`, or why it is not. That one's other
		 * pictures are as it is, until a person says otherwise.
		 */
		function drawn(line: Asked, its: Pick<Wanted, "name" | "card" | "conceptId"> = {}): Wanted {
			const company = line.company ?? (its.conceptId === undefined ? {} : harness.companyOf(its.conceptId));
			const asked = { label: line.label, wish: line.scene, company };
			const why = harness.refusal({ ...asked, conceptId: its.conceptId });
			const mine = { ...line, ...its, company, choices: choicesFor(asked) };
			const again = its.conceptId === undefined ? harness.ideas : harness.moreFor(its.conceptId);
			return why === undefined
				? { ...mine, fate: "drawn", pictures: line.scene === undefined ? again : 1 }
				: { ...mine, fate: "refused", why };
		}

		return lines.map((line): Wanted => {
			const own = name(line.label);
			const called = there(line, (one) => namesOf(one)[0] === own);
			if (called !== undefined) {
				// What they describe may be another card than the one of that name: they may word it anew.
				return line.scene === undefined ? called : { ...called, name: undefined };
			}
			// One says "la télé" for a card that is "regarder la télé", and that answers to both.
			const names = new Set((line.scene === undefined ? [line.label, line.said] : [line.label]).map(name));
			names.delete("");
			const other = there(line, (one) => namesOf(one).some((name) => names.has(name)));
			// Another word of a bath is a bath: nobody is drawn there either.
			const isBath = neverWithAChild(other?.name ?? "") && !neverWithAChild(line.label);
			if (other?.name === undefined || isBath || harness.images === undefined) {
				return other ?? drawn(line);
			}
			return line.anew ? drawn(line) : { ...other, instead: "own" };
		});
	}

	/** Tells whether one of `lines` is a phrase that was heard without a card. */
	function isIn(c: Context, lines: readonly Line[]) {
		const name = (text: string) => comparedName(text, spoken(c));
		const names = new Set(lines.flatMap(({ said, label }) => [name(said), name(label)]));
		return ({ text }: { text: string }) => names.has(name(text));
	}

	/** What the dialog shows for a list: the cards, or what one can begin with when there are none. */
	function viewOf(c: Context, { lines, text, lost = false }: List): WantedView {
		const isTaken = isIn(c, lines);
		const rows = wanted(c, lines);
		return {
			rows,
			text,
			lost,
			heard: unmatched
				.all()
				.filter((phrase) => !isTaken(phrase))
				.slice(0, HEARD_SHOWN),
			cost: harness.usualCost(rows.reduce((sum, { pictures = 0 }) => sum + pictures, 0)),
			left: Math.max(0, spending.limit - spending.today()),
		};
	}

	/** The cards a form shows, as a person may have reworded them, with whom and where they chose for each. */
	function rowsIn(form: Record<string, unknown>): Asked[] {
		const [labels, scenes, anew] = [allOf(form, "label"), allOf(form, "scene"), allOf(form, "anew")];
		return allOf(form, "said").map((said, at) => {
			const [label, scene] = [labels[at] ?? "", scenes[at] ?? ""];
			// It was asked for with that word: another one may lead elsewhere.
			const isAnew = label !== "" && anew[at] === label;
			return checked({ said, label, scene, anew: isAnew, company: companyIn(form, `-${at}`) });
		});
	}

	/** The cards of `text`, those that were read already as they are: what one adds to a list changes nothing of it. */
	function readAgain(c: Context, text: string, before: string, rows: readonly Asked[]): Asked[] {
		const { lines } = speech(spoken(c));
		if (text === before) {
			return [...rows];
		}
		const more = before !== "" && text.startsWith(before) ? text.slice(before.length) : undefined;
		if (more !== undefined && /^\s*[,;.!?\n]/.test(more)) {
			return lines(more, rows).map(checked);
		}
		const known = new Map(rows.map(({ said, label, company, anew }) => [said, { label, company, anew }]));
		return lines(text).map((line) => checked({ ...line, ...known.get(line.said) }));
	}

	/**
	 * The list as it is after what someone did: typed, said something more, took one of the words heard, asked to draw one
	 * there is something for, or took a card away.
	 */
	async function askedIn(c: Context, form: Record<string, unknown>): Promise<List> {
		const [text, before, aloud] = [field(form, "text"), field(form, "read"), field(form, "spoken")];
		const draw = field(form, "draw");
		// Whom and where was not asked for a card there is.
		const rows = rowsIn(form).map((row, at) =>
			String(at) === draw ? { ...row, anew: true, company: undefined } : row,
		);
		const drop = field(form, "drop");
		if (drop !== "") {
			const left = rows.filter((_, at) => String(at) !== drop);
			const words = joined(...left.map(({ said }) => said));
			const all = joined(words, text.startsWith(before) ? text.slice(before.length) : "");
			return { lines: readAgain(c, all, words, left), text: all };
		}
		const more = field(form, "more");
		if (more !== "") {
			const all = joined(text, more);
			return { lines: readAgain(c, all, before, rows), text: all };
		}
		if (aloud === "" || !text.endsWith(aloud)) {
			return { lines: readAgain(c, text, before, rows), text };
		}
		// What was said takes the words it was understood by: they read the same way whatever is typed after them.
		const typed = text.slice(0, -aloud.length).replace(/[\s,]+$/, "");
		const known = readAgain(c, typed, before, rows);
		const lines = once([...known, ...(await harness.read(aloud)).map(checked)]);
		const words = lines.slice(known.length).map(({ said }) => said);
		const lost = lines.length === 0;
		return { lines, text: words.length === 0 ? text : joined(typed, ...words), lost };
	}

	const list = (c: Context, asked: List) => {
		c.header("Cache-Control", "no-store");
		return c.html(<WantedList view={viewOf(c, asked)} language={c.get("language")} />);
	};

	app.post("/studio/new/read", async (c) => list(c, await askedIn(c, await formOf(c))));

	app.post("/studio/new/forget", async (c) => {
		for (const { id } of unmatched.all()) {
			unmatched.forget(id);
		}
		return list(c, await askedIn(c, await formOf(c)));
	});

	/** Does what the list says: gives what came of it, the lines that have a card or will, and why another has none. */
	function bring(c: Context, lines: readonly Wanted[]) {
		const by = c.get("person");
		const [added, restored, drawing]: [number[], number[], number[]] = [[], [], []];
		const done: Wanted[] = [];
		let refused: Refused | undefined;
		const drawn = (batchId: number) => drawing.push(batchOf(db, batchId)?.conceptId ?? 0);
		/** Draws a new card, or one more for a word there is, from what they describe or from other ideas. */
		function draw({ label, scene, company, conceptId }: Wanted): number {
			if (conceptId === undefined) {
				return harness.order({ label, by, wish: scene, company });
			}
			return scene === undefined
				? harness.retry(conceptId, by, company)
				: harness.imagine(conceptId, by, scene, company);
		}
		for (const line of lines) {
			const { fate, card, starter } = line;
			try {
				if (fate === "drawn") {
					drawn(draw(line));
				} else if (fate === "redrawn" && starter !== undefined) {
					drawn(harness.restage(keepConcept(db, starter, spoken(c)).id, by));
				} else if (fate === "added" && starter !== undefined) {
					added.push(...addReady(c, [starter]));
				} else if (fate === "restored" && card !== undefined) {
					restoreCard(db, card.id, spoken(c));
					restored.push(card.id);
				}
				if (fate !== "refused") {
					done.push(line);
				}
			} catch (error) {
				// The others are still wanted: this one is told of when there are none.
				if (!(error instanceof Refused)) {
					throw error;
				}
				refused = error;
			}
		}
		return { brought: { added, restored, drawing } satisfies Brought, done, refused };
	}

	app.post("/studio/new", async (c) => {
		const form = await formOf(c);
		const asked = await askedIn(c, { ...form, spoken: "", drop: "", more: "", draw: "" });
		if (asked.text !== field(form, "read")) {
			// Nobody has looked over what was typed since: it is shown first.
			c.header("HX-Reswap", "innerHTML");
			c.header("HX-Retarget", "#wanted");
			return list(c, asked);
		}
		const { brought, done, refused } = bring(c, wanted(c, asked.lines));
		if (brought.added.length + brought.restored.length + brought.drawing.length === 0) {
			throw refused ?? new Refused("wantNothing");
		}
		for (const { id } of unmatched.all().filter(isIn(c, done))) {
			unmatched.forget(id);
		}
		return goTo(c, whereIs(brought), { tell: said(c, brought) });
	});

	// What someone says in the place of typing it. The recording is the body, and is dropped once it is transcribed.
	app.post("/studio/hear", async (c) => {
		const language = spoken(c);
		const bytes = new Uint8Array(await c.req.arrayBuffer());
		const made = () => speech(language).asked(recipeNow().character.pronoun);
		const heard = await hear({ spending, transcription: providers.transcription, send }, bytes, { language, made });
		c.header("Cache-Control", "no-store");
		return c.json({ heard: onOneLine(heard) });
	});

	return (c, words) => {
		const text = onOneLine(words ?? "");
		const { pronoun } = recipeNow().character;
		return (
			<AddDialog
				view={viewOf(c, { lines: readAgain(c, text, "", []), text })}
				open={words !== undefined}
				speaks={providers.transcription !== undefined}
				pronoun={pronoun}
				example={speech(spoken(c)).asked(pronoun)}
				language={c.get("language")}
			/>
		);
	};
}
