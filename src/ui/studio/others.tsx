// The studio's smaller pages: the starter's concepts, the pictograms, printing and the settings.

import type { Card } from "../../bank/bank.ts";
import { ALIAS_MAX, KINDS } from "../../bank/bank.ts";
import { APP_NAME_MAX, DAILY_LIMIT_MAX, type Settings } from "../../bank/settings.ts";
import { type Text, t } from "../../i18n.ts";
import type { StarterConcept } from "../../recipe/recipes.ts";
import { dollars, LANGUAGES, type Language, locale } from "../../shared/language.ts";
import { SPOKEN_LANGUAGES } from "../../shared/speech/index.ts";
import { Icon } from "../icons.tsx";
import { Page } from "../page.tsx";
import { PictureView } from "../picture.tsx";
import { GRID, kindName } from "./bank.tsx";
import { Check, Fold, type Frame, Heading, STUDIO_SCRIPTS, Studio, Tip } from "./layout.tsx";
import { AddPage } from "./new.tsx";

export function StarterPage({
	frame,
	concepts,
	inBank,
	withPictures,
	canDraw,
	costEach,
	left,
}: {
	frame: Frame;
	concepts: readonly StarterConcept[];
	/** The labels that have a card already. */
	inBank: ReadonlySet<string>;
	/** The recipe is the starter's own, whose pictures come with it. */
	withPictures: boolean;
	canDraw: boolean;
	costEach: number;
	/** What the day's limit leaves. */
	left: number;
}) {
	const { language } = frame;
	const drawn = withPictures
		? concepts.filter(({ label, picture }) => picture !== undefined && !inBank.has(label))
		: [];
	const toDraw = concepts.filter(({ label }) => !inBank.has(label) && !drawn.some((other) => other.label === label));
	return (
		<AddPage frame={frame} at="/studio/starter">
			{drawn.length > 0 && (
				<form class="mb-12 grid gap-4" hx-post="/studio/starter/pictures">
					<h2 class="text-lg font-semibold">{t(language, "starterPictures")}</h2>
					<div class={GRID}>
						{drawn.map(({ label, picture }) => (
							<label class="tile tile-pick">
								<input class="input" type="checkbox" name="label" value={label} checked />
								<img class="aspect-square w-full" src={`/studio/starter-pictures/${picture}`} alt="" />
								<span class="tile-word">{label}</span>
							</label>
						))}
					</div>
					<button class="btn w-fit" type="submit">
						{t(language, "starterKeep")}
					</button>
				</form>
			)}
			{toDraw.length > 0 && (
				<form class="grid gap-5" hx-post="/studio/starter/generate" hx-disabled-elt="find button[type=submit]">
					<h2 class="text-lg font-semibold">{t(language, "starterDraw")}</h2>
					<div class="flex flex-wrap gap-x-16 gap-y-6">
						{KINDS.map((kind) => [kind, toDraw.filter((concept) => concept.kind === kind)] as const)
							.filter(([, some]) => some.length > 0)
							.map(([kind, some]) => (
								<fieldset class="min-w-40">
									<legend class="mb-1 text-sm text-muted-foreground">{kindName(kind, language)}</legend>
									{some.map(({ label }) => (
										<label class="flex items-center gap-2.5 py-1.5">
											<input
												class="input"
												type="checkbox"
												name="label"
												value={label}
												data-cost={costEach}
												disabled={!canDraw}
											/>
											{label}
										</label>
									))}
								</fieldset>
							))}
					</div>
					{canDraw ? (
						<div class="flex flex-wrap items-center gap-3">
							<button class="btn" data-variant={drawn.length > 0 ? "outline" : undefined} type="submit">
								{t(language, "starterGenerate")}
							</button>
							<p class="text-sm text-muted-foreground">
								<output data-total={t(language, "starterTotal")}>
									{t(language, "starterCost", { each: dollars(costEach, language) })}
								</output>{" "}
								{t(language, "starterLeft", { left: dollars(left, language) })}
							</p>
						</div>
					) : (
						<p>{t(language, "starterCannot")}</p>
					)}
				</form>
			)}
			{drawn.length + toDraw.length === 0 && <p>{t(language, "starterAll")}</p>}
		</AddPage>
	);
}

/** One pictogram to pick, with the word it is for. */
export type Pictogram = { id: number; label: string; aliases: readonly string[] };

function PictogramGrid({ found, language }: { found: readonly Pictogram[]; language: Language }) {
	return (
		<div class={GRID}>
			{found.map(({ id, label, aliases }) => (
				<form class="tile grid content-start gap-2" hx-post="/studio/arasaac">
					<img class="aspect-square w-full" src={`/studio/arasaac/pictures/${id}`} alt={label} loading="lazy" />
					<input type="hidden" name="id" value={id} />
					<input type="hidden" name="aliases" value={aliases.join("\n")} />
					<div class="input-group">
						<input
							type="text"
							name="label"
							value={label}
							maxlength={ALIAS_MAX}
							aria-label={t(language, "concept")}
							required
						/>
						<button
							class="btn"
							data-variant="ghost"
							data-size="icon-xs"
							data-align="inline-end"
							type="submit"
							aria-label={t(language, "addToBank")}
						>
							<Icon name="add" />
						</button>
					</div>
				</form>
			))}
		</div>
	);
}

export function ArasaacPage({
	frame,
	query,
	found,
	suggested,
	credit,
}: {
	frame: Frame;
	query: string;
	/** What the search gave, or nothing before one. */
	found: readonly Pictogram[] | undefined;
	suggested: readonly { label: string; pictograms: readonly Pictogram[] }[];
	credit: string;
}) {
	const { language } = frame;
	return (
		<AddPage frame={frame} at="/studio/arasaac">
			<form class="mb-8 flex max-w-lg items-center gap-2" method="get" action="/studio/arasaac">
				<div class="input-group">
					<span data-align="inline-start">
						<Icon name="search" />
					</span>
					<input
						type="search"
						name="q"
						value={query}
						placeholder={t(language, "pictogramsSearch")}
						aria-label={t(language, "pictogramsSearch")}
					/>
				</div>
				<button class="btn" type="submit">
					{t(language, "search")}
				</button>
				<Tip>{t(language, "pictogramsTip")}</Tip>
			</form>
			{found !== undefined && found.length === 0 && <p>{t(language, "pictogramsNothing")}</p>}
			{found !== undefined && found.length > 0 && <PictogramGrid found={found} language={language} />}
			{found === undefined && (
				<div class="grid gap-10">
					{suggested.map(({ label, pictograms }) => (
						<section class="grid gap-3">
							<h2 class="text-lg font-semibold">{label}</h2>
							<PictogramGrid found={pictograms} language={language} />
						</section>
					))}
				</div>
			)}
			<p class="mt-8 text-xs text-muted-foreground">{credit}</p>
		</AddPage>
	);
}

export function PrintPage({ frame, cards }: { frame: Frame; cards: readonly Card[] }) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={t(language, "print")} at="/studio/print">
			{cards.length === 0 ? (
				<>
					<Heading title={t(language, "print")} />
					<p>{t(language, "printNothing")}</p>
				</>
			) : (
				<form method="get" action="/studio/print/sheet">
					<Heading title={t(language, "print")} tip={t(language, "printTip")}>
						<div class="flex flex-wrap items-center gap-4">
							<Check name="word" checked>
								{t(language, "printWord")}
							</Check>
							<button class="btn" type="submit">
								{t(language, "printOpen")}
							</button>
						</div>
					</Heading>
					<div class={GRID}>
						{cards.map((card) => (
							<label class="tile tile-pick">
								<input class="input" type="checkbox" name="card" value={card.id} />
								<PictureView shown={card} label={card.label} from="/studio" />
								<span class="tile-word">{card.label}</span>
							</label>
						))}
					</div>
				</form>
			)}
		</Studio>
	);
}

/** The cards on A4, 8 cm each, six to a page, with the credit of those that need one. */
export function PrintSheet({ frame, cards, word }: { frame: Frame; cards: readonly Card[]; word: boolean }) {
	const { language } = frame;
	const pages = Array.from({ length: Math.ceil(cards.length / 6) }, (_, index) =>
		cards.slice(index * 6, index * 6 + 6),
	);
	return (
		<Page title={t(language, "print")} language={language} scripts={STUDIO_SCRIPTS}>
			<div class="flex items-center gap-3 p-4 print:hidden">
				<button class="btn" type="button" data-print>
					{t(language, "printNow")}
				</button>
				<a class="btn" data-variant="outline" href="/studio/print">
					{t(language, "printOther")}
				</a>
			</div>
			{pages.map((page) => (
				<section class="paper">
					<div class="paper-cards">
						{page.map((card) => (
							<figure class="paper-card">
								<PictureView shown={card} label={card.label} from="/studio" class="paper-picture" />
								{word && <figcaption>{card.label}</figcaption>}
							</figure>
						))}
					</div>
					{[...new Set(page.map(({ credit }) => credit).filter((credit) => credit !== null))].map((credit) => (
						<p class="paper-credit">{credit}</p>
					))}
				</section>
			))}
		</Page>
	);
}

const LANGUAGE_TEXT = { en: "languageEnglish", fr: "languageFrench" } as const satisfies Record<Language, Text>;

/** One provider as the settings page names it: its model and its host, never its key. */
export type ProviderLine = { name: Text; text: string };

/** A setting's words beside its control, or above it on a phone. */
function Row({ id, label, tip, children }: { id: string; label: string; tip?: string; children: unknown }) {
	return (
		<div class="grid items-center gap-x-8 gap-y-2 sm:grid-cols-[1fr_16rem] sm:has-[textarea]:items-start">
			<div class="flex items-center gap-1.5">
				<label for={id}>{label}</label>
				{tip !== undefined && <Tip>{tip}</Tip>}
			</div>
			{children}
		</div>
	);
}

export function SettingsPage({
	frame,
	settings,
	providers,
	hearsAt,
	meansAt,
	today,
	days,
}: {
	frame: Frame;
	settings: Settings;
	providers: readonly ProviderLine[];
	/** The address the sound goes to, when there is one. */
	hearsAt: string | undefined;
	/** The address the words go to when no card has them, when there is one. */
	meansAt: string | undefined;
	today: number;
	days: readonly { day: string; cost: number }[];
}) {
	const { language, owner } = frame;
	const disabled = !owner;
	const section = "grid gap-4";
	const heading = "text-lg font-semibold";
	const dayName = (day: string) =>
		new Intl.DateTimeFormat(locale(language), { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day));
	return (
		<Studio frame={frame} title={t(language, "settings")} at="/studio/settings">
			<Heading title={t(language, "settings")} tip={owner ? undefined : t(language, "ownerOnly")} />
			<div class="grid max-w-2xl gap-10">
				<form class="grid gap-10" hx-post="/studio/settings">
					<section class={section}>
						<h2 class={heading}>{t(language, "settingsApp")}</h2>
						<Row id="appName" label={t(language, "appName")}>
							<input
								id="appName"
								class="input"
								type="text"
								name="appName"
								value={settings.appName}
								maxlength={APP_NAME_MAX}
								required
								disabled={disabled}
							/>
						</Row>
						<Row id="interfaceLanguage" label={t(language, "interfaceLanguage")}>
							<select id="interfaceLanguage" class="select w-full" name="interfaceLanguage" disabled={disabled}>
								<option value="">{t(language, "languageBrowser")}</option>
								{LANGUAGES.map((name) => (
									<option value={name} selected={name === settings.interfaceLanguage}>
										{t(language, LANGUAGE_TEXT[name])}
									</option>
								))}
							</select>
						</Row>
						<Row id="spokenLanguage" label={t(language, "spokenLanguage")}>
							<select id="spokenLanguage" class="select w-full" name="spokenLanguage" disabled={disabled}>
								{SPOKEN_LANGUAGES.map((name) => (
									<option value={name} selected={name === settings.spokenLanguage}>
										{t(language, LANGUAGE_TEXT[name])}
									</option>
								))}
							</select>
						</Row>
					</section>
					<section class={section}>
						<h2 class={heading}>{t(language, "live")}</h2>
						<Row id="quickButtons" label={t(language, "quickButtons")} tip={t(language, "quickButtonsTip")}>
							<textarea id="quickButtons" class="textarea" name="quickButtons" rows={4} disabled={disabled}>
								{settings.quickButtons.join("\n")}
							</textarea>
						</Row>
						<Check name="showWord" checked={settings.showWord} disabled={disabled}>
							{t(language, "showWord")}
						</Check>
						<div class="grid gap-2">
							<Check name="continuous" checked={settings.listening === "continuous"} disabled={disabled}>
								{t(language, "continuousAllow")}
							</Check>
							<p class="text-sm text-muted-foreground">
								{hearsAt === undefined ? t(language, "soundNowhere") : t(language, "soundGoes", { host: hearsAt })}
								{hearsAt !== undefined && meansAt !== undefined && ` ${t(language, "wordsGo", { host: meansAt })}`}
							</p>
						</div>
					</section>
					<section class={section}>
						<h2 class={heading}>{t(language, "spending")}</h2>
						<Row id="dailyLimit" label={t(language, "dailyLimit")} tip={t(language, "dailyLimitTip")}>
							<input
								id="dailyLimit"
								class="input"
								type="number"
								name="dailyLimit"
								min="0"
								max={DAILY_LIMIT_MAX}
								step="0.01"
								value={settings.dailyLimit}
								required
								disabled={disabled}
							/>
						</Row>
						<p>{t(language, "spentToday", { cost: dollars(today, language) })}</p>
						{days.length > 0 && (
							<Fold title={t(language, "spendingDays")}>
								<dl class="grid max-w-xs grid-cols-[1fr_auto] gap-y-1.5 text-sm tabular-nums">
									{days.map(({ day, cost }) => (
										<>
											<dt>{dayName(day)}</dt>
											<dd class="text-end">{dollars(cost, language)}</dd>
										</>
									))}
								</dl>
							</Fold>
						)}
					</section>
					{owner && (
						<button class="btn w-fit" type="submit">
							{t(language, "save")}
						</button>
					)}
				</form>
				<section class={section}>
					<div class="flex items-center gap-1.5">
						<h2 class={heading}>{t(language, "providers")}</h2>
						<Tip>{t(language, "providersTip")}</Tip>
					</div>
					<dl class="grid gap-x-8 gap-y-3 sm:grid-cols-[1fr_16rem]">
						{providers.map(({ name, text }) => (
							<>
								<dt class="max-sm:-mb-2">{t(language, name)}</dt>
								<dd class="text-muted-foreground">{text}</dd>
							</>
						))}
					</dl>
				</section>
			</div>
		</Studio>
	);
}
