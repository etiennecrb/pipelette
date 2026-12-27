import type { Card, Kind } from "../../bank/bank.ts";
import { KINDS } from "../../bank/bank.ts";
import { t } from "../../i18n.ts";
import { type Language, locale } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView } from "../picture.tsx";
import { CropFields, Field, Fold, type Frame, Heading, Studio, Warning } from "./layout.tsx";

/** A card as it looks: its picture and its word, on white paper. It leads to its page. */
export function CardTile({ card }: { card: Card }) {
	return (
		<a class="tile" href={`/studio/cards/${card.id}`}>
			<PictureView shown={card} label={card.label} from="/studio" />
			<span class="tile-word">{card.label}</span>
		</a>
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

const KIND_TEXT = { action: "kindAction", place: "kindPlace", object: "kindObject", core: "kindCore" } as const;
export const kindName = (kind: Kind, language: Language): string => t(language, KIND_TEXT[kind]);

/** `kind` chosen, or left to the writer when there is none yet. */
export function KindSelect({ id, kind, language }: { id: string; kind: Kind | undefined; language: Language }) {
	return (
		<select id={id} name="kind" class="select">
			{kind === undefined && <option value="">{t(language, "kindAuto")}</option>}
			{KINDS.map((name) => (
				<option value={name} selected={name === kind}>
					{kindName(name, language)}
				</option>
			))}
		</select>
	);
}

/** Nothing here yet: what it will give, and how to begin. */
export function Empty({ title, text, children }: { title: string; text: string; children?: unknown }) {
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
	more,
	query,
	kind,
}: {
	frame: Frame;
	cards: readonly Card[];
	/** How many cards the bank has, whatever the search. */
	total: number;
	/** The cards found that are not in `cards`, and the address of a page with them. */
	more: { count: number; href: string } | undefined;
	query: string;
	kind: Kind | undefined;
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
				{more !== undefined && (
					<p class="mt-6 text-center">
						<a class="btn" data-variant="outline" href={more.href}>
							{t(language, "bankMore", { count: more.count })}
						</a>
					</p>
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

export function CardPage({
	frame,
	card,
	earlier,
	origin,
}: {
	frame: Frame;
	card: Card;
	earlier: readonly Card[];
	/** What the picture was made with, when a model made it. */
	origin: { provider: string; model: string; prompt: string } | undefined;
}) {
	const { language } = frame;
	const active = card.archivedAt === null;
	const day = new Intl.DateTimeFormat(locale(language), { dateStyle: "long" }).format(new Date(card.approvedAt));
	const base = `/studio/cards/${card.id}`;
	return (
		<Studio frame={frame} title={card.label} at="/studio">
			<Heading title={card.label} back={{ href: "/studio", label: t(language, "bank") }}>
				{active && (
					<div class="flex flex-wrap gap-2">
						<a class="btn" data-variant="outline" href={`/studio/concepts/${card.conceptId}`}>
							{t(language, "cardReplace")}
						</a>
						<button
							class="btn"
							data-variant="outline"
							type="button"
							hx-post={`${base}/archive`}
							hx-confirm={t(language, "archiveConfirm", { label: card.label })}
						>
							{t(language, "archive")}
						</button>
					</div>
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
			<div class="grid items-start gap-8 md:grid-cols-2 lg:gap-12">
				<div>
					<div class="tile relative">
						<div id="card-picture">
							<PictureView shown={card} label={card.label} from="/studio" />
						</div>
						{active && <CropButton panel="card-crop" language={language} />}
					</div>
					{active && (
						<form id="card-crop" class="mt-4 grid gap-3" hx-post={`${base}/crop`} hidden>
							<CropFields target="card-picture" shown={card} language={language} />
							<div class="flex gap-2">
								<button class="btn" data-variant="outline" data-size="sm" type="submit">
									{t(language, "cropSave")}
								</button>
								<button class="btn" data-variant="ghost" data-size="sm" type="submit" name="whole" value="1">
									{t(language, "cropWhole")}
								</button>
							</div>
						</form>
					)}
				</div>
				<div class="grid gap-8">
					{active && (
						<form class="grid gap-5" hx-post={`${base}/words`}>
							<Field id="aliases" label={t(language, "aliases")} tip={t(language, "aliasesTip")}>
								<textarea id="aliases" class="textarea" name="aliases" rows={7}>
									{card.aliases.filter((alias) => alias !== card.label).join("\n")}
								</textarea>
							</Field>
							<Field id="kind" label={t(language, "kind")}>
								<KindSelect id="kind" kind={card.kind} language={language} />
							</Field>
							<button class="btn w-fit" type="submit">
								{t(language, "save")}
							</button>
						</form>
					)}
					<Fold title={t(language, "cardOrigin")}>
						<div class="grid gap-2 text-sm">
							<p>{t(language, SOURCE_TEXT[card.source])}</p>
							<p>{t(language, "approvedBy", { name: card.approvedBy, day })}</p>
							{card.recipeVersion !== null && <p>{t(language, "characterVersion", { version: card.recipeVersion })}</p>}
							{origin !== undefined && (
								<>
									<p>{t(language, "drawnBy", { model: origin.model, provider: origin.provider })}</p>
									<pre class="overflow-x-auto rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap">{origin.prompt}</pre>
								</>
							)}
						</div>
					</Fold>
					{earlier.length > 0 && (
						<section class="grid gap-3">
							<h2 class="font-semibold">{t(language, "cardEarlier")}</h2>
							<div class="grid grid-cols-3 gap-3">
								{earlier.map((old) => (
									<CardTile card={old} />
								))}
							</div>
						</section>
					)}
				</div>
			</div>
			<Credits cards={[card]} />
		</Studio>
	);
}

/** Opens the ranges of `panel`, from the corner of the picture they crop. */
export function CropButton({ panel, language }: { panel: string; language: Language }) {
	return (
		<button
			class="btn absolute end-2 top-2"
			data-variant="ghost"
			data-size="icon-sm"
			type="button"
			aria-label={t(language, "crop")}
			aria-controls={panel}
			aria-expanded="false"
			data-reveal
		>
			<Icon name="crop" />
		</button>
	);
}
