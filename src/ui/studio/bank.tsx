import type { Child } from "hono/jsx";
import type { Card, Kind } from "../../bank/bank.ts";
import { KINDS, LABEL_MAX } from "../../bank/bank.ts";
import { type Text, t } from "../../i18n.ts";
import type { Family } from "../../recipe/recipes.ts";
import { type Language, locale } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { ListedPicture, PictureView } from "../picture.tsx";
import {
	Choice,
	ConfirmDialog,
	CropButton,
	CropDialog,
	Dialog,
	Field,
	type Frame,
	Heading,
	Notice,
	SectionHead,
	Studio,
	Warning,
	Way,
	WordChips,
} from "./layout.tsx";
import { EditDialog, MoreWay, WishDialog, WishWay } from "./review.tsx";

/** A card as it looks: its picture and its word, on white paper. It leads to its page. */
export function CardTile({ card }: { card: Card }) {
	return (
		<a class="tile" href={`/studio/cards/${card.id}`}>
			<ListedPicture shown={card} label={card.label} />
			<span class="tile-word">{card.label}</span>
		</a>
	);
}

/** A card to tick, among others. */
export function CardPick({
	card,
	name,
	value,
	checked = false,
}: {
	card: Card;
	name: string;
	value: number;
	checked?: boolean;
}) {
	return (
		<label class="tile tile-pick">
			<input class="input" type="checkbox" name={name} value={value} checked={checked} />
			<ListedPicture shown={card} label={card.label} />
			<span class="tile-word">{card.label}</span>
		</label>
	);
}

export const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] sm:gap-4";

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

export function BankPage({
	frame,
	cards,
	total,
	query,
	kind,
	outdated,
}: {
	frame: Frame;
	cards: readonly Card[];
	/** How many cards the bank has, whatever the search. */
	total: number;
	query: string;
	kind: Kind | undefined;
	/** How many cards show the family, or a place, as it was before. */
	outdated: number;
}) {
	const { language } = frame;
	if (total === 0) {
		return (
			<Studio frame={frame} title={t(language, "bank")} at="/studio">
				<Empty title={t(language, "bankEmptyTitle")} text={t(language, "bankEmpty")}>
					<div class="flex flex-wrap justify-center gap-2">
						<a class="btn" href="/studio/starter">
							{t(language, "starterOpen")}
						</a>
						<a class="btn" data-variant="outline" href="/studio/upload">
							{t(language, "uploadOpen")}
						</a>
					</div>
				</Empty>
			</Studio>
		);
	}
	return (
		<Studio frame={frame} title={t(language, "bank")} at="/studio">
			<Heading title={t(language, "bank")}>
				<div class="flex flex-wrap items-center gap-2 max-sm:w-full">
					<form
						class="flex gap-2 max-sm:w-full"
						method="get"
						action="/studio"
						hx-get="/studio"
						hx-target="#cards"
						hx-select="#cards"
						hx-swap="outerHTML"
						hx-replace-url="true"
						hx-trigger="input delay:200ms, submit"
					>
						<div class="input-group sm:w-56">
							<span data-align="inline-start">
								<Icon name="search" />
							</span>
							<input
								type="search"
								name="q"
								value={query}
								placeholder={t(language, "search")}
								aria-label={t(language, "search")}
							/>
						</div>
						<select class="select shrink-0" name="kind" aria-label={t(language, "kind")}>
							<option value="">{t(language, "kindAll")}</option>
							{KINDS.map((name) => (
								<option value={name} selected={name === kind}>
									{kindName(name, language)}
								</option>
							))}
						</select>
					</form>
					<a class="btn max-sm:hidden" href="/studio/new">
						<Icon name="add" />
						{t(language, "newPicture")}
					</a>
				</div>
			</Heading>
			{outdated > 0 && (
				<a
					class="mb-5 flex w-fit items-start gap-2 text-sm font-medium text-primary hover:underline"
					href="/studio/family/pictures"
				>
					<Icon name="redraw" class="mt-0.5 size-4 shrink-0" />
					{t(language, outdated === 1 ? "outdatedBankOne" : "outdatedBank", { count: outdated })}
				</a>
			)}
			<div id="cards">
				{cards.length === 0 ? (
					<p class="py-16 text-center text-muted-foreground">{t(language, "bankNothing")}</p>
				) : (
					<div class={GRID}>
						{cards.map((card) => (
							<CardTile card={card} />
						))}
					</div>
				)}
				<Credits cards={cards} />
			</div>
		</Studio>
	);
}

const SOURCE_TEXT = {
	candidate: "sourceCandidate",
	starter: "sourceStarter",
	upload: "sourceUpload",
	arasaac: "sourceArasaac",
} as const;

/** What can be done about the picture of a card. */
export type CardWays = {
	/** What it shows is known, so one thing of it can be changed. */
	known: boolean;
	/** Someone of the family, or one of its places, is in it: as they are today or as they were before. */
	shows: "nobody" | "today" | "before";
	/** How many new pictures of it wait for a person. */
	waiting: number;
	/** How many pictures another try brings. */
	more: number;
	canDraw: boolean;
	family: Family;
};

/** The words that show a card and those that never do, and what it is: found by the assistant, seldom changed. */
function WordsDialog({ card, language }: { card: Card; language: Language }) {
	return (
		<Dialog id="words" title={t(language, "cardWords")} text={t(language, "cardWordsText")} class="sm:max-w-xl">
			<form class="grid gap-6" hx-post={`/studio/cards/${card.id}/words`} hx-disabled-elt="find button[type=submit]">
				<Field id="alias" label={t(language, "aliases")} hint={t(language, "aliasesHint")}>
					<WordChips id="alias" words={card.aliases.filter((alias) => alias !== card.label)} language={language} />
				</Field>
				<Field id="avoid" label={t(language, "avoid")} hint={t(language, "avoidHint")}>
					<WordChips id="avoid" words={card.avoid} language={language} />
				</Field>
				<Choice
					name="kind"
					label={t(language, "kind")}
					chosen={card.kind}
					options={KINDS.map((value) => ({ value, label: kindName(value, language) }))}
				/>
				<footer>
					<button class="btn" data-variant="outline" type="button" data-close>
						{t(language, "cancel")}
					</button>
					<button class="btn" type="submit">
						{t(language, "save")}
					</button>
				</footer>
			</form>
		</Dialog>
	);
}

/** What one says for the card, changed where it is read: it is saved as soon as one is done with it. */
function CardName({ card, language }: { card: Card; language: Language }) {
	return (
		<form
			hx-post={`/studio/cards/${card.id}/name`}
			hx-trigger="change, submit"
			hx-sync="this:drop"
			hx-swap="none"
			autocomplete="off"
		>
			<Field id="label" label={t(language, "concept")} hint={t(language, "cardNameHint")}>
				<input
					id="label"
					class="input order-label"
					type="text"
					name="label"
					value={card.label}
					maxlength={LABEL_MAX}
					required
					enterkeyhint="done"
				/>
			</Field>
		</form>
	);
}

export function CardPage({
	frame,
	card,
	earlier,
	ways,
}: {
	frame: Frame;
	card: Card;
	earlier: readonly Card[];
	ways: CardWays;
}) {
	const { language } = frame;
	const active = card.archivedAt === null;
	const day = new Intl.DateTimeFormat(locale(language), { dateStyle: "long" }).format(new Date(card.approvedAt));
	const base = `/studio/cards/${card.id}`;
	const concept = `/studio/concepts/${card.conceptId}`;
	const { known, shows, waiting, more, canDraw, family } = ways;
	const quoted = (words: readonly string[]) => words.map((word) => t(language, "quoted", { word })).join(", ");
	return (
		<Studio frame={frame} title={card.label} at="/studio">
			<Heading title={card.label} back={{ href: "/studio", label: t(language, "bank") }}>
				{active && (
					<button class="btn text-muted-foreground" data-variant="ghost" type="button" data-open="archive">
						<Icon name="delete" />
						{t(language, "archive")}
					</button>
				)}
			</Heading>
			{!active && (
				<div class="mb-6">
					<Warning>
						<p>{t(language, "cardArchived")}</p>
						<button class="btn" data-size="sm" type="button" hx-post={`${base}/restore`}>
							{t(language, "restore")}
						</button>
					</Warning>
				</div>
			)}
			{active && waiting > 0 && (
				<Notice
					text={t(language, waiting === 1 ? "cardWaitingOne" : "cardWaiting", { count: waiting })}
					href={concept}
					class="mb-6"
				>
					{t(language, "review")}
					<Icon name="next" />
				</Notice>
			)}
			<div class="grid items-start gap-8 md:grid-cols-2 lg:gap-12">
				<div class="grid gap-8">
					<div class="grid gap-3">
						<div class="tile relative">
							<PictureView shown={card} label={card.label} from="/studio" />
							{active && <CropButton dialog="crop" language={language} />}
						</div>
						<p class="text-sm text-muted-foreground">
							{t(language, SOURCE_TEXT[card.source])} {t(language, "approvedBy", { name: card.approvedBy, day })}{" "}
							{card.candidateId !== null && (
								<a
									class="underline underline-offset-4 hover:text-foreground"
									href={`/studio/history/${card.candidateId}`}
								>
									{t(language, "howMade")}
								</a>
							)}
						</p>
					</div>
					{earlier.length > 0 && (
						<section class="grid gap-3">
							<SectionHead title={t(language, "cardEarlier")} text={t(language, "cardEarlierText")} />
							<div class="grid grid-cols-3 gap-3 sm:grid-cols-4">
								{earlier.map((old) => (
									<a class="tile" href={`/studio/cards/${old.id}`}>
										<ListedPicture shown={old} label={old.label} />
									</a>
								))}
							</div>
						</section>
					)}
				</div>
				<div class="grid gap-8">
					{active && <CardName card={card} language={language} />}
					{active && canDraw && (
						<section class="grid gap-3">
							<SectionHead title={t(language, "cardChange")} text={t(language, "cardChangeText")} />
							{shows === "before" && (
								<Way
									icon="redraw"
									main
									title={t(language, "refresh")}
									text={t(language, "refreshNeeded")}
									hx-post={`${concept}/restage`}
								/>
							)}
							{known && (
								<Way icon="retouch" title={t(language, "edit")} text={t(language, "cardEditText")} data-open="edit" />
							)}
							<MoreWay conceptId={card.conceptId} count={more} language={language} />
							<WishWay language={language} />
							{shows === "today" && (
								<Way
									icon="redraw"
									title={t(language, "refresh")}
									text={t(language, "refreshText")}
									hx-post={`${concept}/restage`}
								/>
							)}
						</section>
					)}
					{active && (
						<section class="grid gap-3">
							<h2 class="text-lg font-semibold">{t(language, "cardWords")}</h2>
							<div class="grid gap-1 text-sm">
								<p>{t(language, "cardWordsFor", { words: quoted(card.aliases) })}</p>
								{card.avoid.length > 0 && <p>{t(language, "cardWordsNever", { words: quoted(card.avoid) })}</p>}
							</div>
							<button class="btn w-fit" data-variant="outline" type="button" data-open="words">
								{t(language, "cardWordsChange")}
							</button>
						</section>
					)}
				</div>
			</div>
			{active && (
				<>
					<CropDialog id="crop" shown={card} path={`${base}/crop`} language={language} />
					<ConfirmDialog
						id="archive"
						title={t(language, "archiveTitle", { label: card.label })}
						text={t(language, "archiveText")}
						action={t(language, "archive")}
						path={`${base}/archive`}
						language={language}
					/>
					<WordsDialog card={card} language={language} />
					{canDraw && known && <EditDialog id="edit" path={`${concept}/change`} shown={card} language={language} />}
					{canDraw && <WishDialog conceptId={card.conceptId} family={family} language={language} />}
				</>
			)}
			<Credits cards={[card]} />
		</Studio>
	);
}
