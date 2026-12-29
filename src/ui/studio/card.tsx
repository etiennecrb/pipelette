// One card, open beside the bank: what one says for it, its picture and the ways to change it, and the words that show
// it. What one changes is kept as soon as one is done with it: there is nothing to save.

import type { Child } from "hono/jsx";
import { type Card, KINDS, LABEL_MAX } from "../../bank/bank.ts";
import { t } from "../../i18n.ts";
import type { Family } from "../../recipe/recipes.ts";
import { type Language, locale } from "../../shared/language.ts";
import { Icon, type IconName } from "../icons.tsx";
import { LiveCard } from "../live.tsx";
import { ListedPicture, PictureView } from "../picture.tsx";
import { Credits, kindName } from "./bank.tsx";
import { PickPictures } from "./import.tsx";
import { CropDialog, DialogHead, Field, Notice, Warning, WordChips } from "./layout.tsx";
import { EditDialog, WishDialog } from "./review.tsx";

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
	/** It shows someone of the family, or one of its places, as they were before. */
	outdated: boolean;
	/** How many new pictures of it wait for a person. */
	waiting: number;
	/** How many pictures another try brings. */
	more: number;
	canDraw: boolean;
	/** Something can write down what one says. */
	speaks: boolean;
	family: Family;
};

/** The way back to the bank, and the card before and after this one there (`bank.js` knows them). */
function Head({ language }: { language: Language }) {
	const step = (by: "-1" | "1", icon: IconName, name: "cardBefore" | "cardAfter") => (
		<a href="/studio" aria-label={t(language, name)} data-step={by}>
			<Icon name={icon} class="size-5.5" />
		</a>
	);
	return (
		<header class="panel-head">
			<a class="panel-back" href="/studio" data-shut>
				<Icon name="left" class="size-5.5" />
				{t(language, "bank")}
			</a>
			<div class="panel-place" data-place={t(language, "cardPlace")} hidden>
				{step("-1", "left", "cardBefore")}
				<span />
				{step("1", "right", "cardAfter")}
			</div>
			<a class="btn max-lg:hidden" data-variant="outline" href="/studio" data-shut>
				{t(language, "close")}
			</a>
		</header>
	);
}

/** The card alone on the whole screen, for the child: as the live display shows it, `word` under it or not. */
function Whole({ card, word, language }: { card: Card; word: boolean; language: Language }) {
	return (
		<dialog id="whole" class="dialog whole" aria-labelledby="whole-title" data-awake>
			<div>
				<DialogHead id="whole" title={card.label} language={language} />
				<LiveCard card={card} word={word} from="/studio" />
			</div>
		</dialog>
	);
}

/** The picture, which one shows to the child as large as the screen, what one says for the card, and what it is. */
function Said({ card, language }: { card: Card; language: Language }) {
	const base = `/studio/cards/${card.id}`;
	return (
		<>
			<div class="card-said">
				{/* The button beside it says what a click on it does. */}
				<div class="tile" data-open="whole">
					<PictureView shown={card} label={card.label} from="/studio" />
				</div>
				<div>
					<form
						hx-post={`${base}/name`}
						hx-trigger="change, submit"
						hx-sync="this:drop"
						hx-swap="none"
						autocomplete="off"
						data-saves
					>
						<Field id="label" label={t(language, "concept")}>
							<input
								id="label"
								class="input h-12 rounded-[0.625rem] px-3 text-[1.0625rem] font-semibold"
								type="text"
								name="label"
								value={card.label}
								maxlength={LABEL_MAX}
								required
								enterkeyhint="done"
							/>
						</Field>
					</form>
					<button class="btn" data-variant="outline" type="button" data-open="whole">
						<Icon name="expand" />
						{t(language, "showWhole")}
					</button>
				</div>
			</div>
			<form hx-post={`${base}/kind`} hx-trigger="change" hx-swap="none" data-saves>
				<fieldset class="segments w-full">
					<legend class="sr-only">{t(language, "kind")}</legend>
					{KINDS.map((kind) => (
						<label>
							<input
								id={`kind-${kind}`}
								class="sr-only"
								type="radio"
								name="kind"
								value={kind}
								checked={kind === card.kind}
							/>
							{kindName(kind, language)}
						</label>
					))}
				</fieldset>
			</form>
		</>
	);
}

function Section({ title, children }: { title: string; children: Child }) {
	return (
		<section>
			<h2>{title}</h2>
			{children}
		</section>
	);
}

/** The words that show the card: each is kept as it is added or taken away. */
function CardWords({ card, language }: { card: Card; language: Language }) {
	return (
		<form
			hx-post={`/studio/cards/${card.id}/words`}
			hx-trigger="words"
			hx-sync="this:queue last"
			hx-swap="none"
			data-saves
		>
			<Section title={t(language, "cardWords")}>
				<WordChips
					id="alias"
					label={t(language, "cardWords")}
					words={card.aliases.filter((alias) => alias !== card.label)}
					language={language}
				/>
			</Section>
		</form>
	);
}

export function CardPanel({
	card,
	earlier,
	ways,
	word,
	language,
}: {
	card: Card;
	earlier: readonly Card[];
	ways: CardWays;
	/** The child sees the word under a picture. */
	word: boolean;
	language: Language;
}) {
	const active = card.archivedAt === null;
	const day = new Intl.DateTimeFormat(locale(language), { dateStyle: "long" }).format(new Date(card.approvedAt));
	const base = `/studio/cards/${card.id}`;
	const concept = `/studio/concepts/${card.conceptId}`;
	const { known, outdated, waiting, more, canDraw, speaks, family } = ways;
	return (
		<>
			<Head language={language} />
			<div class="panel-body">
				{!active && (
					<>
						<div class="card-said">
							<div class="tile">
								<PictureView shown={card} label={card.label} from="/studio" />
							</div>
							<div class="grid content-start gap-2">
								<h1 class="text-xl font-semibold">{card.label}</h1>
								<p class="text-muted-foreground">{t(language, "noteOut")}</p>
							</div>
						</div>
						<button class="btn w-fit" type="button" hx-post={`${base}/restore`} hx-swap="none" hx-disabled-elt="this">
							{t(language, "restore")}
						</button>
					</>
				)}
				{active && (
					<>
						<h1 class="sr-only">{card.label}</h1>
						{waiting > 0 && (
							<Notice
								text={t(language, waiting === 1 ? "cardWaitingOne" : "cardWaiting", { count: waiting })}
								href={concept}
							>
								{t(language, "tileCompare")}
							</Notice>
						)}
						{waiting === 0 && canDraw && outdated && (
							<Warning>
								<p>{t(language, "refreshNeeded")}</p>
								<button class="btn" type="button" hx-post={`${concept}/restage`} hx-disabled-elt="this">
									{t(language, "refresh")}
								</button>
							</Warning>
						)}
						<Said card={card} language={language} />
						<div class="flex flex-wrap gap-2.5 *:h-11 *:flex-1 *:text-[0.9375rem]">
							<button class="btn" data-variant="outline" type="button" data-open="crop">
								{t(language, "crop")}
							</button>
							{canDraw && known && (
								<button class="btn" data-variant="outline" type="button" data-open="edit">
									{t(language, "edit")}
								</button>
							)}
						</div>
						<Section title={t(language, "next")}>
							<div class="actions">
								{canDraw && (
									<>
										<button type="button" hx-post={`${concept}/retry`} hx-disabled-elt="this">
											<Icon name="ideas" />
											{t(language, more === 1 ? "drawAgain" : "drawMore", { count: more })}
										</button>
										<button type="button" data-open="wish">
											<Icon name="describe" />
											{t(language, "wishOpen")}
										</button>
									</>
								)}
								<PickPictures name={card.label}>
									<Icon name="picture" />
									{t(language, "uploadOpen")}
								</PickPictures>
							</div>
						</Section>
						<CardWords card={card} language={language} />
						{earlier.length > 0 && (
							<Section title={t(language, "cardEarlier")}>
								<div class="earlier">
									{earlier.map((old) => (
										<button type="button" hx-post={`/studio/cards/${old.id}/restore`} hx-swap="none">
											<ListedPicture shown={old} label="" class="size-18 shrink-0" />
											{t(language, "restoreShort")}
										</button>
									))}
								</div>
							</Section>
						)}
						<button
							class="btn h-11 w-fit text-[0.9375rem]"
							data-variant="outline"
							data-danger
							type="button"
							hx-post={`${base}/archive`}
							hx-swap="none"
							hx-disabled-elt="this"
						>
							{t(language, "archive")}
						</button>
						<Whole card={card} word={word} language={language} />
						<CropDialog id="crop" shown={card} path={`${base}/crop`} language={language} />
						{canDraw && known && (
							<EditDialog id="edit" path={`${concept}/change`} shown={card} speaks={speaks} language={language} />
						)}
						{canDraw && <WishDialog conceptId={card.conceptId} family={family} speaks={speaks} language={language} />}
					</>
				)}
				<p class="text-sm text-muted-foreground">
					{t(language, SOURCE_TEXT[card.source])}
					{" · "}
					{t(language, "approvedBy", { name: card.approvedBy, day })}
					{card.candidateId !== null && (
						<>
							{" · "}
							<a
								class="underline underline-offset-4 hover:text-foreground"
								href={`/studio/history/${card.candidateId}`}
							>
								{t(language, "howMade")}
							</a>
						</>
					)}
				</p>
				<Credits cards={[card]} />
			</div>
		</>
	);
}
