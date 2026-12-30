// The bank on one page, in three parts: its cards, the new pictures to choose from, and what it may still take. A search
// looks in them all at once; without one, filters keep some of the cards.

import type { Child } from "hono/jsx";
import type { Card, Kind } from "../../bank/bank.ts";
import { KINDS } from "../../bank/bank.ts";
import { isBusy } from "../../generate/slots.ts";
import { type Text, t } from "../../i18n.ts";
import type { StarterConcept } from "../../recipe/recipes.ts";
import { about, type Language } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { ListedPicture, StarterPicture } from "../picture.tsx";
import { ADD_SCRIPTS } from "./add.tsx";
import { IMPORT_SCRIPT } from "./import.tsx";
import { type Frame, Studio, Tabs } from "./layout.tsx";
import { PickTile, TickAll } from "./pick.tsx";
import { type Idea, STEP_TEXT } from "./review.tsx";
import { type StarterView, Suggestions, starterCount } from "./starter.tsx";

/** What the cards can be ticked from: all of them, one kind, or those that show the family as before. */
const SELECTS = ["all", ...KINDS, "outdated"] as const;
/** What the part of the page with the cards may show of them. Those that were taken out are there to be put back. */
const FILTERS = [...SELECTS, "out"] as const;
/** What the bank may show. Of the other two parts, there is one thing to see. */
const SHOWS = [...FILTERS, "waiting", "ready"] as const;
export type Show = (typeof SHOWS)[number];
export const isShow = (value: unknown): value is Show => (SHOWS as readonly unknown[]).includes(value);
const isIn = (some: readonly Show[], show: Show) => some.includes(show);

const FILTER_TEXT = {
	all: "showAll",
	action: "showAction",
	place: "showPlace",
	object: "showObject",
	core: "showCore",
	outdated: "showOutdated",
	out: "showOut",
} as const satisfies Record<(typeof FILTERS)[number], Text>;

/** The parts of the page, by what each shows first. */
const PARTS = ["all", "waiting", "ready"] as const;
const PART_TEXT = { all: "showCards", waiting: "showWaiting", ready: "starter" } as const satisfies Record<
	(typeof PARTS)[number],
	Text
>;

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

/** What cards are ticked for, several at once: to be changed in the bank, or printed. */
export type Task = "manage" | "print";

export type BankView = {
	/** The cards are there to be ticked. */
	task: Task | undefined;
	/** Those that are ticked already, whatever is shown, by their ids. */
	ticked: ReadonlySet<number>;
	show: Show;
	query: string;
	/** How much there is of each, whatever is shown. */
	counts: Readonly<Record<Show, number>>;
	/** What is shown, each kind of thing by itself. */
	waiting: readonly Waiting[];
	cards: readonly Card[];
	starter: StarterView;
	out: readonly Card[];
	/** Someone may choose among new pictures now, and some are being drawn, whatever is shown. */
	choosing: boolean;
	drawing: boolean;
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

/** New pictures of a concept, as small as they fit, with what to do about them: one beside the card's, if it has one. */
function WaitingTile({ one, language }: { one: Waiting; language: Language }) {
	const { id, label, card, slots, drawing, abstract } = one;
	const news = slots.flatMap(({ shot }) => (shot?.shown === undefined ? [] : [shot.shown]));
	const shown = card === undefined ? news.slice(0, 3) : [card, ...news.slice(0, 1)];
	const busy = drawing ? slots.find(isBusy) : undefined;
	const several = slots.length > 1 ? "tileChoose" : "see";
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

/** What a button says, with about what it costs. The fakes cost nothing, and have no price to say. */
const priced = (text: string, cost: number, language: Language): string =>
	cost > 0 ? `${text} (${about(cost, language)})` : text;

/** The pictures a search finds of those that come with the app: among the cards, they say that they are not some. */
function Offered({ view: { ready, redraw, costs }, language }: { view: StarterView; language: Language }) {
	const tile = ({ label, picture = "" }: StarterConcept, act: string) => (
		<AsideTile
			picture={<StarterPicture name={picture} label={label} />}
			label={label}
			tag={<Tag text="tagReady" language={language} />}
			act={act}
			path="/studio/starter"
			values={{ label }}
		/>
	);
	return (
		<>
			{ready.map((concept) => tile(concept, t(language, "add")))}
			{redraw.map((concept) => tile(concept, priced(t(language, "draw"), costs.redraw, language)))}
		</>
	);
}

/** The words a search finds of those that come with the app and have no picture: each on the button that has one drawn. */
function OfferedWords({ view: { draw, costs }, language }: { view: StarterView; language: Language }) {
	return draw.length === 0 ? null : (
		<div class="mt-4 flex flex-wrap gap-2.5">
			{draw.map(({ label }) => (
				<button
					class="btn"
					data-variant="outline"
					data-size="lg"
					type="button"
					hx-post="/studio/starter"
					hx-vals={JSON.stringify({ label })}
					hx-swap="none"
					hx-disabled-elt="this"
				>
					<Icon name="add" />
					{priced(t(language, "drawWord", { label }), costs.draw, language)}
				</button>
			))}
		</div>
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

/** Nothing here yet, and how to begin. */
export function Empty({ title, children }: { title: string; children: Child }) {
	return (
		<div class="empty min-h-[60vh]">
			<header>
				<h2>{title}</h2>
			</header>
			<section>{children}</section>
		</div>
	);
}

/** Where the bank shows `show`, or what is searched, or has cards to tick for `task`. */
export function bankAddress({ show, query, task }: { show?: Show; query?: string; task?: Task }): string {
	const path = task === "print" ? "/studio/print" : "/studio";
	const asked = new URLSearchParams({
		...(task === "manage" ? { select: "1" } : {}),
		...(show === undefined || show === "all" ? {} : { show }),
		...(query === undefined || query === "" ? {} : { q: query }),
	});
	return asked.size === 0 ? path : `${path}?${asked}`;
}

/** The parts of the page, each with how much is in it. One with nothing in it is left out, and so is a choice of one. */
function Parts({ view: { show, counts, choosing }, language }: { view: BankView; language: Language }) {
	const at = PARTS.find((part) => part === show) ?? "all";
	const there = PARTS.filter((part) => part === "all" || part === at || counts[part] > 0);
	return (
		<div id="parts">
			{there.length > 1 && (
				<Tabs
					label={t(language, "bank")}
					tabs={there.map((part) => ({
						href: bankAddress({ show: part }),
						text: t(language, PART_TEXT[part]),
						here: part === at,
						count: counts[part],
						asks: part === "waiting" && choosing,
					}))}
				/>
			)}
		</div>
	);
}

/**
 * Which cards to look at, each with how many there are. What there is nothing of is left out. Among cards to tick, a
 * filter sends their form, so that those that are ticked stay so. `children`: for them all.
 */
function Filters({ view, language, children }: { view: BankView; language: Language; children?: Child }) {
	const { task, show, counts } = view;
	const there = (one: Show) => counts[one] > 0 || one === "all" || one === show;
	const said = (one: (typeof FILTERS)[number]) => (
		<>
			{t(language, FILTER_TEXT[one])} <span>{counts[one]}</span>
		</>
	);
	const here = (one: Show) => (one === show ? "true" : undefined);
	return (
		<div class="bank-filters">
			<nav id="filters" class="filters" aria-label={t(language, "filters")}>
				{task === undefined
					? FILTERS.filter(there).map((one) => (
							<a class="chip" href={bankAddress({ show: one })} aria-current={here(one)}>
								{said(one)}
							</a>
						))
					: SELECTS.filter(there).map((one) => (
							<button class="chip" type="submit" name="show" value={one} aria-current={here(one)}>
								{said(one)}
							</button>
						))}
			</nav>
			{children}
		</div>
	);
}

/** Over what is shown: that there is nothing, or the one click for all of it, and what that costs. */
function Note({ view, language }: { view: BankView; language: Language }) {
	const { show, waiting, cards, starter, out, canDraw, price } = view;
	const said = (text: Text) => (
		<div class="note">
			<p>{t(language, text)}</p>
		</div>
	);
	if (show === "waiting") {
		const choices = waiting.filter(({ drawing }) => !drawing);
		if (waiting.length === 0) {
			return said("waitingNone");
		}
		return choices[0] === undefined || choices.length === 1 ? null : (
			<div class="note">
				<a class="btn" href={`/studio/concepts/${choices[0].id}`}>
					{t(language, "waitingChoose")}
				</a>
			</div>
		);
	}
	if (show === "outdated") {
		const count = cards.length;
		if (count === 0 || !canDraw) {
			return said(count === 0 ? "outdatedNone" : "noImages");
		}
		return (
			<div class="note">
				<form hx-post="/studio/cards/redraw" hx-swap="none" hx-disabled-elt="find button">
					{cards.map(({ id }) => (
						<input type="hidden" name="card" value={id} />
					))}
					<button class="btn" type="submit">
						<Icon name="redraw" />
						{t(language, count === 1 ? "redrawOne" : "redrawMany", { count })}
					</button>
				</form>
				{/* The fakes cost nothing, and have no price to say. */}
				{price > 0 && <p>{t(language, "costAbout", { cost: about(count * price, language) })}</p>}
			</div>
		);
	}
	if (show === "ready") {
		return starterCount(starter) === 0 ? said("starterAll") : null;
	}
	if (show === "out") {
		return out.length === 0 ? said("outNone") : null;
	}
	return cards.length === 0 ? said("bankEmptyTitle") : null;
}

/**
 * Everything the search finds, or what is shown without one. It draws itself again when the bank has changed
 * (`studio.js`), and asks by itself what became of the pictures being drawn.
 */
function Cards({ view, language }: { view: BankView; language: Language }) {
	const { show, query, waiting, cards, starter, out, outdated, fresh, drawing, version } = view;
	// On nearly every card, after the child has changed, the tag would only repeat what the filter says.
	const tagged = outdated.size * 3 <= view.counts.all;
	const address = bankAddress({ show, query });
	const nothing = waiting.length + cards.length + starterCount(starter) + out.length === 0;
	const oob = "#parts,#filters,#to-review,#gauge";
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
			{query === "" && <Note view={view} language={language} />}
			{query !== "" && nothing && (
				<div class="nothing">
					<p>{t(language, "bankNothing", { query })}</p>
					<a class="btn" href={`/studio/new?${new URLSearchParams({ label: query })}`}>
						<Icon name="add" />
						{t(language, "wantTake", { label: query })}
					</a>
				</div>
			)}
			{show === "ready" && !nothing && <Suggestions view={starter} language={language} />}
			<div class="card-grid">
				<div id="waiting" class="contents" {...(drawing ? asks : {})}>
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
				{query !== "" && <Offered view={starter} language={language} />}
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
			{query !== "" && <OfferedWords view={starter} language={language} />}
			<Credits cards={[...cards, ...out]} />
		</div>
	);
}

/** What each task says of how many cards are ticked, and on the button that leaves it. */
const TASK_TEXT = {
	manage: { none: "selectNone", one: "selectOne", many: "selectMany", leave: "selectDone" },
	print: { none: "printNone", one: "printOne", many: "printMany", leave: "cancel" },
} as const satisfies Record<Task, Record<"none" | "one" | "many" | "leave", Text>>;

/** What changes the cards one ticked. */
function ManageActs({ canDraw, language }: { canDraw: boolean; language: Language }) {
	return (
		<>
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
					{t(language, "refreshMany")}
				</button>
			)}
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
		</>
	);
}

/** The cards to tick, several at once, and what to do with them, always in reach at the bottom. */
function Selection({ frame, view, task }: { frame: Frame; view: BankView; task: Task }) {
	const { language } = frame;
	const { show, cards, ticked, canDraw } = view;
	const { none, one, many, leave } = TASK_TEXT[task];
	const count = ticked.size;
	const inSight = new Set(cards.map(({ id }) => id));
	return (
		<Studio frame={frame} title={t(language, none)} at="/studio" wide scripts={["/app/bank.js"]}>
			<form method="get" action={task === "print" ? "/studio/print" : "/studio"} data-ticks>
				{task === "manage" && <input type="hidden" name="select" value="1" />}
				{[...ticked]
					.filter((id) => !inSight.has(id))
					.map((id) => (
						<input type="hidden" name="card" value={id} data-ticked-before />
					))}
				<div class="bank-row">
					<p
						class="me-auto text-lg leading-tight font-semibold"
						role="status"
						data-ticked={t(language, none)}
						data-one={t(language, one)}
						data-many={t(language, many)}
					>
						{t(language, [none, one][count] ?? many, { count })}
					</p>
					<a class="btn" data-variant="outline" href={bankAddress({ show })}>
						{t(language, leave)}
					</a>
				</div>
				<Filters view={view} language={language}>
					<TickAll class="btn" data-variant="outline" language={language} />
				</Filters>
				<div class="card-grid">
					{cards.map((card) => (
						<PickTile name="card" value={card.id} label={card.label} checked={ticked.has(card.id)}>
							<ListedPicture shown={card} label={card.label} />
						</PickTile>
					))}
				</div>
				<Credits cards={cards} />
				<div class="selection">
					{task === "print" ? (
						<button class="btn" type="submit" formaction="/studio/print/sheet" disabled data-needs-ticks>
							{t(language, "printPreview")}
						</button>
					) : (
						<ManageActs canDraw={canDraw} language={language} />
					)}
				</div>
			</form>
		</Studio>
	);
}

/** There is nothing in the bank yet, and nothing was asked of it. */
export const isEmpty = ({ task, show, query, counts, waiting }: BankView): boolean =>
	task === undefined && show === "all" && query === "" && counts.all + counts.out + waiting.length === 0;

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
	const { task, show, query, counts } = view;
	if (task !== undefined && counts.all > 0) {
		return <Selection frame={frame} view={view} task={task} />;
	}
	if (task !== undefined || isEmpty(view)) {
		return (
			<Studio frame={frame} title={t(language, "bank")} at="/studio" scripts={[...ADD_SCRIPTS, IMPORT_SCRIPT]}>
				<Empty title={t(language, "bankEmptyTitle")}>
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
						<div class="bank-acts">
							{isIn(SELECTS, show) && counts.all > 0 && (
								<>
									<a
										class="btn bank-task"
										data-variant="outline"
										data-only="large"
										href={bankAddress({ show, task: "print" })}
									>
										<Icon name="print" />
										{t(language, "print")}
									</a>
									<a class="btn bank-task" data-variant="outline" href={bankAddress({ show, task: "manage" })}>
										<Icon name="manage" />
										<span class="@max-2xl:hidden">{t(language, "manageCards")}</span>
										<span class="@2xl:hidden">{t(language, "manageShort")}</span>
									</a>
								</>
							)}
							<a class="btn" data-only="large" href="/studio/new">
								<Icon name="add" />
								{t(language, "addCard")}
							</a>
						</div>
					</div>
					<Parts view={view} language={language} />
					{isIn(FILTERS, show) && <Filters view={view} language={language} />}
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
