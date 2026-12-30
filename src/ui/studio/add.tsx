// The dialog that adds cards, over the bank: one says or types all that is needed, in words or in sentences, looks over
// the cards it makes, and one button does the rest.

import type { Child } from "hono/jsx";
import type { Card } from "../../bank/bank.ts";
import { LABEL_MAX } from "../../bank/bank.ts";
import type { Refused } from "../../bank/refused.ts";
import type { Company } from "../../generate/batches.ts";
import type { Choices } from "../../generate/company.ts";
import { type Text, t } from "../../i18n.ts";
import type { Pronoun, StarterConcept } from "../../recipe/recipes.ts";
import { about, dollars, type Language } from "../../shared/language.ts";
import type { Line } from "../../shared/speech/language.ts";
import { Icon } from "../icons.tsx";
import { ListedPicture, type Shown, StarterPicture } from "../picture.tsx";
import { CompanyFields } from "./company.tsx";
import { ImportButtons } from "./import.tsx";
import { DialogHead } from "./layout.tsx";
import { SPEAK_SCRIPT, SpeakButton, speakable } from "./speak.tsx";

/** What a page with this dialog needs. */
export const ADD_SCRIPTS = [SPEAK_SCRIPT, "/app/add.js"];

/**
 * What one button does for a card of the list. `drawn`: it is new. `redrawn`: it comes with the app, whose picture shows
 * another family. `added`: that picture is ready. `restored`: it was taken out of the bank. Nothing is done for the others:
 * the card is `there`, its pictures are being drawn (`busy`) or wait for a choice, or it is refused.
 */
type Fate = "drawn" | "redrawn" | "added" | "restored" | "there" | "busy" | "waiting" | "refused";
const DONE: readonly Fate[] = ["drawn", "redrawn", "added", "restored"];

/** A card of the list as someone asks for it: whom they want in its pictures, and where. */
export type Asked = Line & { company?: Company };

export type Wanted = Asked & {
	fate: Fate;
	/** Whom and where its pictures may show, when they are still to draw. */
	choices?: Choices;
	/** How many pictures are drawn for it. */
	pictures?: number;
	/** The card it is, or the one that the picture they described is for. */
	card?: Card | undefined;
	conceptId?: number | undefined;
	/** One of the pictures to choose from. */
	shown?: Shown | undefined;
	/** It has none because a sign may say it better, and not because its drawing stopped or failed. */
	abstract?: boolean;
	starter?: StarterConcept;
	why?: Refused;
};

export type WantedView = {
	rows: readonly Wanted[];
	/** What the rows were read from: the dialog's field says the same. */
	text: string;
	/** Something was said aloud, and has no card in it. */
	lost: boolean;
	/** What was said on the live display and matched no card. */
	heard: readonly { id: number; text: string }[];
	/** What the pictures to draw usually cost, and what is left of the day. */
	cost: number;
	left: number;
};

/** The one text or the other, for one card or for several. */
const counted = (language: Language, one: Text, many: Text, count: number) =>
	t(language, count === 1 ? one : many, { count });

/** What there is of a card already, or what it will be. */
function noteOf({ fate, scene, pictures = 0, card, shown, abstract, why }: Wanted, language: Language): string {
	switch (fate) {
		case "drawn":
			return scene === undefined
				? counted(language, "noteIdea", "noteIdeas", pictures)
				: t(language, card === undefined ? "noteScene" : "noteOther", { scene });
		case "redrawn":
			return t(language, "noteRedrawn");
		case "added":
			return t(language, "noteReady");
		case "restored":
			return t(language, "noteOut");
		case "there":
			return t(language, "noteThere");
		case "busy":
			return t(language, "noteBusy");
		case "waiting":
			if (shown !== undefined) {
				return t(language, "noteWaiting");
			}
			return t(language, abstract ? "tileAbstract" : "noteNoPicture");
		case "refused":
			return why === undefined ? "" : t(language, why.text, why.values);
	}
}

/** The card's picture, or the one that would be it. */
function pictureOf({ fate, card, shown, starter, label }: Wanted): Child {
	const one = fate === "drawn" || fate === "refused" ? undefined : (shown ?? card);
	if (one !== undefined) {
		return <ListedPicture shown={one} label={label} />;
	}
	return starter?.picture === undefined || fate !== "added" ? null : (
		<StarterPicture name={starter.picture} label={label} />
	);
}

function Row({ row, at, language }: { row: Wanted; at: number; language: Language }) {
	const { fate, said, label, scene = "", company, choices, card, conceptId, shown } = row;
	const picture = pictureOf(row);
	const isNew = fate === "drawn" || fate === "refused";
	return (
		<li data-fate={fate}>
			{picture !== null && <div class="want-picture">{picture}</div>}
			<div class="want-words">
				{isNew ? (
					<input
						id={`want-label-${at}`}
						class="input"
						type="text"
						name="label"
						value={label}
						maxlength={LABEL_MAX}
						aria-label={t(language, "concept")}
						aria-describedby={`want-note-${at}`}
						autocomplete="off"
						enterkeyhint="done"
					/>
				) : (
					<>
						<strong>{label}</strong>
						<input type="hidden" name="label" value={label} />
					</>
				)}
				<input type="hidden" name="said" value={said} />
				<input type="hidden" name="scene" value={scene} />
				<p id={`want-note-${at}`}>{noteOf(row, language)}</p>
			</div>
			{fate === "there" && card !== undefined && (
				<a class="btn" data-variant="outline" href={`/studio/cards/${card.id}`}>
					{t(language, "see")}
				</a>
			)}
			{fate === "waiting" && conceptId !== undefined && (
				<a class="btn" data-variant="outline" href={`/studio/concepts/${conceptId}`}>
					{t(language, shown === undefined ? "see" : "tileChoose")}
				</a>
			)}
			<button
				id={`want-drop-${at}`}
				class="want-drop"
				type="button"
				name="drop"
				value={at}
				aria-label={t(language, "wordRemove", { word: label })}
				hx-post="/studio/new/read"
			>
				<Icon name="close" class="size-5" />
			</button>
			{choices !== undefined && (
				<div class="want-company">
					<CompanyFields at={`-${at}`} choices={choices} chosen={company} language={language} />
				</div>
			)}
		</li>
	);
}

/** Does for the whole list what each of its cards needs, and says what it will cost first. */
function Send({ view, language }: { view: WantedView; language: Language }) {
	const { rows, cost, left } = view;
	const todo = rows.filter(({ fate }) => DONE.includes(fate));
	const [first] = todo;
	if (first === undefined) {
		return null;
	}
	const drawn = todo.every(({ fate }) => fate === "drawn" || fate === "redrawn");
	const free = todo.every(({ fate }) => fate === "added" || fate === "restored");
	const alone = { added: "wantAddOne", restored: "restore" } as const;
	const one = free ? alone[first.fate as keyof typeof alone] : "drawOne";
	// The made-up providers cost nothing, and have no price to say.
	const price = { cost: about(cost, language), left: dollars(left, language) };
	const paid = t(language, cost > left ? "costOver" : "costAbout", price);
	return (
		<div class="want-send">
			{free ? <p>{t(language, "costNone")}</p> : cost > 0 && <p>{paid}</p>}
			<button class="btn" type="submit" data-send>
				{counted(language, one, drawn ? "drawMany" : "wantAddMany", todo.length)}
			</button>
		</div>
	);
}

/** Words that were said while showing the bank to the child, and that no card answers to: one press takes one. */
function Heard({ heard, language }: { heard: WantedView["heard"]; language: Language }) {
	return (
		<section>
			<h3>{t(language, "unmatched")}</h3>
			<div class="want-heard">
				{heard.map(({ text }) => (
					<button
						type="button"
						name="more"
						value={text}
						aria-label={t(language, "wantTake", { label: text })}
						hx-post="/studio/new/read"
					>
						<Icon name="add" class="size-4.5" />
						{text}
					</button>
				))}
				<button type="button" data-plain hx-post="/studio/new/forget">
					{t(language, "unmatchedForget")}
				</button>
			</div>
		</section>
	);
}

/** What is under the words: the cards they make, or what one can begin with when there are none yet. */
export function WantedList({ view, language }: { view: WantedView; language: Language }) {
	const { rows, text, lost, heard } = view;
	const empty = rows.length + heard.length === 0 && !lost;
	return (
		<div class="wanted" data-text={text} data-rows={rows.length} data-empty={empty ? "true" : undefined}>
			<input type="hidden" name="read" value={text} />
			{lost && <p class="want-lost">{t(language, "wantLost")}</p>}
			{rows.length > 0 && (
				<section>
					<h3>{counted(language, "listOne", "listMany", rows.length)}</h3>
					<ul class="want-rows">
						{rows.map((row, at) => (
							<Row row={row} at={at} language={language} />
						))}
					</ul>
				</section>
			)}
			{heard.length > 0 && <Heard heard={heard} language={language} />}
			<Send view={view} language={language} />
		</div>
	);
}

const EXAMPLE = {
	she: "wantExampleShe",
	he: "wantExampleHe",
	they: "wantExampleThey",
} as const satisfies Record<Pronoun, Text>;
/** The bars that follow the voice, from the middle out. */
const BARS = 9;

export function AddDialog({
	view,
	open,
	speaks,
	pronoun,
	example,
	language,
}: {
	view: WantedView;
	/** It opens with the page. */
	open: boolean;
	/** Something can write down what one says. */
	speaks: boolean;
	pronoun: Pronoun;
	/** Some cards as one asks for them aloud. */
	example: string;
	language: Language;
}) {
	return (
		<dialog id="add" class="dialog adding" aria-labelledby="add-title" data-now={open ? "true" : undefined}>
			<div>
				<DialogHead id="add" title={t(language, "addCard")} language={language}>
					<button class="btn" data-variant="outline" type="button" data-close>
						{t(language, "close")}
					</button>
				</DialogHead>
				<form
					hx-post="/studio/new"
					hx-swap="none"
					hx-sync="this:drop"
					hx-disabled-elt="find [data-send]"
					{...(speaks ? speakable(language) : {})}
				>
					<div class="want-write">
						<label for="want">{t(language, "want")}</label>
						<div class="said-field">
							<textarea
								id="want"
								name="text"
								rows={2}
								maxlength={4000}
								placeholder={t(language, EXAMPLE[pronoun])}
								autocomplete="off"
							>
								{view.text}
							</textarea>
							{speaks && <SpeakButton language={language} />}
						</div>
						<input type="hidden" name="spoken" value="" />
						<div
							id="wanted"
							hx-post="/studio/new/read"
							hx-trigger="read, change, input changed delay:500ms from:#want"
							hx-target="this"
							hx-swap="innerHTML"
							hx-sync="this:replace"
							hx-disabled-elt="unset"
							data-acts
						>
							<WantedList view={view} language={language} />
						</div>
						{/* Beside the list, which is drawn again as the dialog opens: a picture may be being picked by then. */}
						<ImportButtons language={language} />
						<div class="want-wait">
							<h3>{t(language, "wantReading")}</h3>
							<i />
							<i />
						</div>
						<p class="sr-only" role="status" data-want-said />
					</div>
					{speaks && (
						<div class="want-voice">
							<div class="want-listens">
								<p data-while="opening">{t(language, "speakOpening")}</p>
								<p data-while="listening">{t(language, "hearing")}</p>
								<div class="bars" aria-hidden="true">
									{Array.from({ length: BARS }, () => (
										<i />
									))}
								</div>
								<p>{t(language, "speakExample", { said: example })}</p>
							</div>
							<SpeakButton big language={language} />
						</div>
					)}
				</form>
			</div>
		</dialog>
	);
}
