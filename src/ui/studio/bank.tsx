// The bank on one page: every card, and what asks for a person before them, such as new pictures to choose from. A
// search looks in everything at once; without one, each filter keeps one thing.

import type { Child } from "hono/jsx";
import type { Card, Kind } from "../../bank/bank.ts";
import { KINDS } from "../../bank/bank.ts";
import { isBusy } from "../../generate/slots.ts";
import { type Text, t } from "../../i18n.ts";
import type { StarterConcept } from "../../recipe/recipes.ts";
import { about, type Language } from "../../shared/language.ts";
import { Icon, type IconName } from "../icons.tsx";
import { ListedPicture, StarterPicture } from "../picture.tsx";
import { ADD_SCRIPTS } from "./add.tsx";
import { IMPORT_SCRIPT } from "./import.tsx";
import { type Frame, SectionHead, Studio } from "./layout.tsx";
import { type Idea, STEP_TEXT } from "./review.tsx";

/** What the bank may show: every card, what asks for something, one kind of card, or those that were taken out. */
const SHOWS = ["all", "waiting", "outdated", "ready", ...KINDS, "out"] as const;
export type Show = (typeof SHOWS)[number];
export const isShow = (value: unknown): value is Show => (SHOWS as readonly unknown[]).includes(value);

const SHOW_TEXT = {
	all: "showAll",
	waiting: "showWaiting",
	outdated: "showOutdated",
	ready: "starter",
	action: "showAction",
	place: "showPlace",
	object: "showObject",
	core: "showCore",
	out: "showOut",
} as const satisfies Record<Show, Text>;

/** A concept whose pictures are being drawn, or wait for a person to choose. */
export type Waiting = {
	id: number;
	label: string;
	/** The card that shows it today, if there is one. */
	card: Card | undefined;
	slots: readonly Idea[];
	drawing: boolean;
	/** A sign may say it better: nothing is drawn until a person says so. */
	abstract: boolean;
};

/** What the cards can be ticked from. */
const SELECTS: readonly Show[] = ["all", "outdated", ...KINDS];

export type BankView = {
	/** The cards are there to be ticked, several at once, for one thing to do with them all. */
	select: boolean;
	show: Show;
	query: string;
	/** How much there is of each, whatever is shown. */
	counts: Readonly<Record<Show, number>>;
	/** None of the pictures that come with the app can be added as it is: they are only ideas of cards. */
	ideas: boolean;
	/** What is shown, each kind of thing by itself. */
	waiting: readonly Waiting[];
	cards: readonly Card[];
	/** What comes with the app: what can be added as it is, since its picture shows this family, and what is drawn first. */
	ready: readonly StarterConcept[];
	rest: readonly StarterConcept[];
	out: readonly Card[];
	/** The cards that show the family or a place as before, and those someone has just added, by their ids. */
	outdated: ReadonlySet<number>;
	fresh: ReadonlyMap<number, "tagNew" | "tagReplaced">;
	/** Changes whenever what waits does. */
	version: string;
	canDraw: boolean;
	/** What one picture usually costs. */
	price: number;
};

/** A few words over the corner of a tile. */
function Tag({ text, tone, language }: { text: Text; tone?: "good" | "attention"; language: Language }) {
	return (
		<span class="tag" data-tone={tone}>
			{t(language, text)}
		</span>
	);
}

/** A card as it looks: its picture and its word, on white paper. It leads to its page. */
export function CardTile({ card, children }: { card: Card; children?: Child }) {
	return (
		<a class="tile" href={`/studio/cards/${card.id}`}>
			<ListedPicture shown={card} label={card.label} />
			{children}
			<span class="tile-word">{card.label}</span>
		</a>
	);
}

/** One of several to tick, the whole of it: `children` is its picture. */
export function PickTile({
	name,
	value,
	label,
	checked = false,
	disabled = false,
	children,
}: {
	name: string;
	value: string | number;
	label: string;
	checked?: boolean;
	disabled?: boolean;
	children: Child;
}) {
	return (
		<label class="tile tile-pick">
			<input
				class="input absolute start-2 top-2 z-10 size-6 border-2 border-muted-foreground checked:border-primary"
				type="checkbox"
				name={name}
				value={value}
				checked={checked}
				disabled={disabled}
			/>
			{children}
			<span class="tile-word">{label}</span>
		</label>
	);
}

/** Ticks everything in its form, or in its group, or nothing: it says which (`studio.js`). */
export function TickAll({
	language,
	...look
}: {
	language: Language;
	class: string;
	"data-variant": string;
	"data-size"?: string;
}) {
	return (
		<button type="button" data-tick-all={t(language, "tickAll")} data-tick-none={t(language, "tickNone")} {...look}>
			{t(language, "tickAll")}
		</button>
	);
}

/** New pictures of a concept, as small as they fit, with what to do about them: one beside the card's, if it has one. */
function WaitingTile({ one, language }: { one: Waiting; language: Language }) {
	const { id, label, card, slots, drawing, abstract } = one;
	const news = slots.flatMap(({ shot }) => (shot?.shown === undefined ? [] : [shot.shown]));
	const shown = card === undefined ? news.slice(0, 3) : [card, ...news.slice(0, 1)];
	const busy = drawing ? slots.find(isBusy) : undefined;
	const several = slots.length > 1 ? "tileChoose" : "tileLook";
	const act = card === undefined || news.length === 0 ? several : "tileCompare";
	return (
		<a class="tile" href={`/studio/concepts/${id}`} data-waits={drawing ? "drawing" : "ready"}>
			<span class="tile-cells" data-count={drawing ? 4 : shown.length}>
				{shown.map((one) => (
					<ListedPicture shown={one} label="" class="size-full" />
				))}
				{!drawing && <span class="tile-act">{t(language, act)}</span>}
				{(drawing || abstract) && (
					<span class="tile-step" data-still={abstract ? "true" : undefined}>
						<span>{t(language, abstract ? "tileAbstract" : STEP_TEXT[busy?.step ?? "drawing"])}</span>
					</span>
				)}
			</span>
			<span class="tile-word">{label}</span>
		</a>
	);
}

/** A picture that is not in the bank, with the one thing to do about it. */
function AsideTile({
	picture,
	label,
	tag,
	act,
	path,
	values,
}: {
	picture: Child;
	label: string;
	tag: Child;
	act: string;
	path: string;
	values: Record<string, string>;
}) {
	return (
		<div class="tile">
			{picture}
			{tag}
			<span class="tile-word">{label}</span>
			<button
				class="btn"
				data-variant="outline"
				type="button"
				hx-post={path}
				hx-vals={JSON.stringify(values)}
				hx-swap="none"
				hx-disabled-elt="this"
			>
				{act}
			</button>
		</div>
	);
}

/** A concept that comes with the app: its picture when it has one, and its word alone when it has none yet. */
function OfferedTile({
	concept: { label, picture },
	ready = false,
	tagged = false,
	language,
}: {
	concept: StarterConcept;
	/** It can be added as it is. */
	ready?: boolean;
	/** It is among the cards of the bank, and says that it is not one of them. */
	tagged?: boolean;
	language: Language;
}) {
	return (
		<AsideTile
			picture={picture !== undefined && <StarterPicture name={picture} label={label} />}
			label={label}
			tag={tagged && <Tag text="tagReady" language={language} />}
			act={t(language, ready ? "add" : "draw")}
			path="/studio/starter"
			values={{ label }}
		/>
	);
}

/** The credits of what is shown, each once: a licence asks for them wherever the picture is. */
export function Credits({ cards }: { cards: readonly Card[] }) {
	const credits = new Set(cards.map(({ credit }) => credit).filter((credit) => credit !== null));
	return (
		<>
			{[...credits].map((credit) => (
				<p class="mt-6 text-xs text-muted-foreground">{credit}</p>
			))}
		</>
	);
}

const KIND_TEXT = {
	action: "kindAction",
	place: "kindPlace",
	object: "kindObject",
	core: "kindCore",
} as const satisfies Record<Kind, Text>;
export const kindName = (kind: Kind, language: Language): string => t(language, KIND_TEXT[kind]);

/** Nothing here yet: what it will give, and how to begin. */
export function Empty({ title, text, children }: { title: string; text: string; children?: Child }) {
	return (
		<div class="empty min-h-[60vh]">
			<header>
				<h2>{title}</h2>
				<p>{text}</p>
			</header>
			<section>{children}</section>
		</div>
	);
}

/** Where the bank shows `show`, or what is searched. */
export function bankAddress({ show, query, select }: { show?: Show; query?: string; select?: boolean }): string {
	const asked = new URLSearchParams({
		...(select ? { select: "1" } : {}),
		...(show === undefined || show === "all" ? {} : { show }),
		...(query === undefined || query === "" ? {} : { q: query }),
	});
	return asked.size === 0 ? "/studio" : `/studio?${asked}`;
}

/** What to look at, each with how much there is of it. What there is nothing of is left out. */
function Filters({ view, language }: { view: BankView; language: Language }) {
	const { select, show, counts, ideas } = view;
	const there = (one: Show) => counts[one] > 0 || one === "all" || one === show;
	return (
		<nav id="filters" class="filters" aria-label={t(language, "bank")}>
			{(select ? SELECTS : SHOWS).filter(there).map((one) => (
				<a
					class="chip"
					href={bankAddress({ show: one, select })}
					aria-current={one === show ? "true" : undefined}
					data-main={one === "waiting" ? "true" : undefined}
				>
					{t(language, one === "ready" && ideas ? "showIdeas" : SHOW_TEXT[one])} <span>{counts[one]}</span>
				</a>
			))}
		</nav>
	);
}

/** What a filter is for, with the one click that does it for all it shows. */
function Note({ text, children }: { text: string; children?: Child }) {
	return (
		<div class="note">
			<p>{text}</p>
			{children}
		</div>
	);
}

function FilterNote({ view, language }: { view: BankView; language: Language }) {
	const { show, counts, waiting, cards, ready, rest, canDraw, price } = view;
	const main = (text: string, icon: IconName, path: string, name: string, values: readonly (string | number)[]) => (
		<form hx-post={path} hx-swap="none" hx-disabled-elt="find button">
			{values.map((value) => (
				<input type="hidden" name={name} value={value} />
			))}
			<button class="btn" type="submit">
				<Icon name={icon} />
				{text}
			</button>
		</form>
	);
	if (show === "waiting") {
		const [first] = waiting.filter(({ drawing }) => !drawing);
		return (
			<Note text={t(language, first === undefined ? "waitingNone" : "waitingText")}>
				{first !== undefined && (
					<a class="btn" href={`/studio/concepts/${first.id}`}>
						{t(language, counts.waiting > 1 ? "waitingChoose" : "tileChoose")}
					</a>
				)}
			</Note>
		);
	}
	if (show === "outdated") {
		const count = cards.length;
		// The fakes cost nothing, and have no price to say.
		const cost = price > 0 ? ` ${t(language, "costAbout", { cost: about(count * price, language) })}` : "";
		return (
			<Note text={count === 0 ? t(language, "outdatedNone") : `${t(language, "outdatedText")}${cost}`}>
				{count > 0 &&
					canDraw &&
					main(
						t(language, count === 1 ? "redrawOne" : "redrawMany", { count }),
						"redraw",
						"/studio/cards/redraw",
						"card",
						cards.map(({ id }) => id),
					)}
			</Note>
		);
	}
	if (show === "ready") {
		const labels = ready.map(({ label }) => label);
		return labels.length === 0 && rest.length > 0 ? null : (
			<Note text={t(language, labels.length + rest.length === 0 ? "starterAll" : "starterReadyText")}>
				{labels.length > 0 &&
					main(
						t(language, labels.length === 1 ? "addReadyOne" : "addReadyMany", { count: labels.length }),
						"add",
						"/studio/starter",
						"label",
						labels,
					)}
			</Note>
		);
	}
	return show === "out" ? <Note text={t(language, "outText")} /> : null;
}

/** Everything the search finds, or the filter keeps. It draws itself again when the bank has changed (`studio.js`). */
function Cards({ view, language }: { view: BankView; language: Language }) {
	const { show, query, waiting, cards, ready, rest, out, outdated, fresh, version } = view;
	// On nearly every card, after the child has changed, the tag would only repeat what the filter says.
	const tagged = outdated.size * 3 <= view.counts.all;
	const address = bankAddress({ show, query });
	const nothing = waiting.length + cards.length + ready.length + rest.length + out.length === 0;
	const oob = "#filters,#to-review,#gauge";
	const asks = {
		"hx-get": `${address}${address.includes("?") ? "&" : "?"}seen=${version}`,
		"hx-trigger": "every 2s",
		"hx-target": "this",
		"hx-select": "#waiting",
		"hx-select-oob": oob,
	};
	return (
		<div
			id="cards"
			hx-get={address}
			hx-trigger="bank from:body"
			hx-target="this"
			hx-select="#cards"
			hx-select-oob={oob}
			hx-swap="outerHTML"
		>
			{query === "" && <FilterNote view={view} language={language} />}
			{query !== "" && nothing && (
				<div class="nothing">
					<p>{t(language, "bankNothing", { query })}</p>
					<a class="btn" href={`/studio/new?${new URLSearchParams({ label: query })}`}>
						<Icon name="add" />
						{t(language, "addCardNamed", { label: query })}
					</a>
				</div>
			)}
			<div class="card-grid">
				<div id="waiting" class="contents" {...(waiting.some(({ drawing }) => drawing) ? asks : {})}>
					{waiting.map((one) => (
						<WaitingTile one={one} language={language} />
					))}
				</div>
				{cards.map((card) => {
					const added = fresh.get(card.id);
					return (
						<CardTile card={card}>
							{tagged && outdated.has(card.id) ? (
								<Tag text="showOutdated" tone="attention" language={language} />
							) : (
								added !== undefined && <Tag text={added} tone="good" language={language} />
							)}
						</CardTile>
					);
				})}
				{ready.map((concept) => (
					<OfferedTile concept={concept} ready tagged={query !== ""} language={language} />
				))}
				{query !== "" && rest.map((concept) => <OfferedTile concept={concept} language={language} />)}
				{out.map((card) => (
					<AsideTile
						picture={<ListedPicture shown={card} label={card.label} />}
						label={card.label}
						tag={query !== "" && <Tag text="tagOut" language={language} />}
						act={t(language, "restoreShort")}
						path={`/studio/cards/${card.id}/restore`}
						values={{}}
					/>
				))}
			</div>
			{query === "" && rest.length > 0 && (
				<section class="mt-8 grid gap-4">
					<SectionHead title={t(language, "starterRest")} text={t(language, "starterRestText")} />
					<div class="card-grid">
						{rest.map((concept) => (
							<OfferedTile concept={concept} language={language} />
						))}
					</div>
				</section>
			)}
			<Credits cards={[...cards, ...out]} />
		</div>
	);
}

/** The cards to tick, several at once, and what to do with them, always in reach at the bottom. */
function Selection({ frame, view }: { frame: Frame; view: BankView }) {
	const { language } = frame;
	const { show, cards, canDraw } = view;
	return (
		<Studio frame={frame} title={t(language, "select")} at="/studio" wide scripts={["/app/bank.js"]}>
			<form method="get" action="/studio/print/sheet" data-ticks>
				<input type="hidden" name="word" value="1" />
				<div class="bank-row">
					<p
						class="me-auto text-lg leading-tight font-semibold"
						role="status"
						data-ticked={t(language, "selectNone")}
						data-one={t(language, "selectOne")}
						data-many={t(language, "selectMany")}
					>
						{t(language, "selectNone")}
					</p>
					<TickAll class="btn" data-variant="outline" language={language} />
					<a class="btn" data-variant="outline" href={bankAddress({ show })}>
						{t(language, "selectDone")}
					</a>
				</div>
				<Filters view={view} language={language} />
				<div class="card-grid">
					{cards.map((card) => (
						<PickTile name="card" value={card.id} label={card.label}>
							<ListedPicture shown={card} label={card.label} />
						</PickTile>
					))}
				</div>
				<Credits cards={cards} />
				<div class="selection">
					{canDraw && (
						<button
							class="btn"
							data-variant="outline"
							type="button"
							hx-post="/studio/cards/redraw"
							hx-disabled-elt="this"
							disabled
							data-needs-ticks
						>
							{t(language, "refresh")}
						</button>
					)}
					<button class="btn" data-variant="outline" type="submit" disabled data-needs-ticks>
						{t(language, "print")}
					</button>
					<button
						class="btn"
						data-variant="outline"
						data-danger
						type="button"
						hx-post="/studio/cards/archive"
						hx-disabled-elt="this"
						disabled
						data-needs-ticks
					>
						{t(language, "archive")}
					</button>
				</div>
			</form>
		</Studio>
	);
}

/** There is nothing in the bank yet, and nothing was asked of it. */
export const isEmpty = ({ select, show, query, counts, waiting }: BankView): boolean =>
	!select && show === "all" && query === "" && counts.all + counts.out + waiting.length === 0;

/** The bank, with `children`, the card that is open beside it, if there is one, and the dialog that adds some to it. */
export function BankPage({
	frame,
	view,
	adding,
	children,
}: {
	frame: Frame;
	view: BankView;
	adding: Child;
	children?: Child;
}) {
	const { language } = frame;
	const { select, show, query, counts } = view;
	if (select) {
		return <Selection frame={frame} view={view} />;
	}
	if (isEmpty(view)) {
		return (
			<Studio frame={frame} title={t(language, "bank")} at="/studio" scripts={[...ADD_SCRIPTS, IMPORT_SCRIPT]}>
				<Empty title={t(language, "bankEmptyTitle")} text={t(language, "bankEmpty")}>
					<div class="flex flex-wrap justify-center gap-2">
						<a class="btn" href="/studio/new">
							<Icon name="add" />
							{t(language, "addCard")}
						</a>
						{counts.ready > 0 && (
							<a class="btn" data-variant="outline" href={bankAddress({ show: "ready" })}>
								{t(language, "starterOpen")}
							</a>
						)}
					</div>
				</Empty>
				{adding}
			</Studio>
		);
	}
	return (
		<Studio
			frame={frame}
			title={t(language, "bank")}
			at="/studio"
			wide
			scripts={["/app/bank.js", ...ADD_SCRIPTS, IMPORT_SCRIPT]}
		>
			<div class="bank">
				<div class="min-w-0">
					<div class="bank-row">
						<form
							class="search"
							method="get"
							action="/studio"
							hx-get="/studio"
							hx-target="#cards"
							hx-select="#cards"
							hx-swap="outerHTML"
							hx-trigger="input delay:200ms, submit"
						>
							{show !== "all" && <input type="hidden" name="show" value={show} />}
							<Icon name="search" class="size-5.5" />
							<input
								type="search"
								name="q"
								value={query}
								placeholder={t(language, "search")}
								aria-label={t(language, "searchCard")}
								enterkeyhint="search"
								autocomplete="off"
							/>
							<button type="button" aria-label={t(language, "searchClear")} data-clear>
								<Icon name="close" class="size-5" />
							</button>
						</form>
						{SELECTS.includes(show) && counts.all > 0 && (
							<a class="btn bank-select" data-variant="outline" href={bankAddress({ show, select: true })}>
								{t(language, "select")}
							</a>
						)}
						<a class="btn bank-add" href="/studio/new">
							<Icon name="add" />
							{t(language, "addCard")}
						</a>
					</div>
					<Filters view={view} language={language} />
					<Cards view={view} language={language} />
				</div>
				<aside id="panel" tabindex={-1} aria-label={t(language, "card")}>
					{children}
				</aside>
			</div>
			{adding}
		</Studio>
	);
}
