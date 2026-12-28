// The studio's smaller pages: the pictures that come with the app, printing and the settings.

import type { Card } from "../../bank/bank.ts";
import { APP_NAME_MAX, DAILY_LIMIT_MAX, type Settings } from "../../bank/settings.ts";
import { type Text, t } from "../../i18n.ts";
import { STYLE_MAX, type StarterConcept } from "../../recipe/recipes.ts";
import { dollars, LANGUAGES, type Language, locale } from "../../shared/language.ts";
import { SPOKEN_LANGUAGES } from "../../shared/speech/index.ts";
import { Page } from "../page.tsx";
import { PictureView } from "../picture.tsx";
import { CardPick, GRID } from "./bank.tsx";
import { SendTicked, TickAll } from "./family.tsx";
import { Check, Fold, type Frame, Heading, STUDIO_SCRIPTS, Studio, Tip, WordChips } from "./layout.tsx";
import { AddPage } from "./new.tsx";

/** The concepts that come with the app and have no card yet, by what there is to do for each. */
export type StarterView = {
	/** Their pictures show this family, or nobody: they can be cards at once. */
	ready: readonly StarterConcept[];
	/** Their pictures show another family: they are drawn again, the same, with this one. */
	redraw: readonly StarterConcept[];
	/** They have no picture yet. */
	draw: readonly StarterConcept[];
	canDraw: boolean;
};

/** The three groups in one form, with one button. `first`: one of the first steps, which goes on from there. */
export function Ready({ view, first = false, language }: { view: StarterView; first?: boolean; language: Language }) {
	const { ready, redraw, draw, canDraw } = view;
	const group = (concepts: readonly StarterConcept[], title: Text, text: Text, ticked: boolean, disabled = false) =>
		concepts.length === 0 ? null : (
			<fieldset class="grid gap-4" data-ticks>
				<legend class="sr-only">{t(language, title)}</legend>
				<div class="flex flex-wrap items-end justify-between gap-2">
					<div>
						<h2 class="text-lg font-semibold">{t(language, title)}</h2>
						<p class="max-w-prose text-sm text-muted-foreground">{t(language, text)}</p>
					</div>
					{!disabled && <TickAll language={language} />}
				</div>
				<div class={concepts === draw ? "flex flex-wrap gap-2" : GRID}>
					{concepts.map(({ label, picture }) =>
						concepts === draw ? (
							<label class="chip">
								<input class="sr-only" type="checkbox" name="label" value={label} disabled={disabled} />
								{label}
							</label>
						) : (
							<label class="tile tile-pick">
								<input class="input" type="checkbox" name="label" value={label} checked={ticked} disabled={disabled} />
								<img
									class="aspect-square w-full"
									src={`/studio/starter-pictures/${picture}`}
									alt=""
									loading="lazy"
									data-before={concepts === redraw ? "true" : undefined}
								/>
								<span class="tile-word">{label}</span>
							</label>
						),
					)}
				</div>
			</fieldset>
		);
	return (
		<form class="grid gap-12" hx-post="/studio/starter" hx-disabled-elt="find .send-ticked button" data-ticks>
			{first && <input type="hidden" name="first" value="1" />}
			{group(ready, "starterReady", "starterReadyText", true)}
			{group(redraw, "starterRedraw", canDraw ? "starterRedrawText" : "starterCannot", false, !canDraw)}
			{group(draw, "starterDraw", canDraw ? "starterDrawText" : "starterCannot", false, !canDraw)}
			<SendTicked text="starterTake" language={language}>
				{first && (
					<a class="btn" data-variant="outline" href="/studio/start?step=done">
						{t(language, "startSkip")}
					</a>
				)}
			</SendTicked>
		</form>
	);
}

export function StarterPage({ frame, view }: { frame: Frame; view: StarterView }) {
	const { language } = frame;
	const none = view.ready.length + view.redraw.length + view.draw.length === 0;
	return (
		<AddPage frame={frame} at="/studio/starter">
			{none ? <p>{t(language, "starterAll")}</p> : <Ready view={view} language={language} />}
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
				<form class="grid gap-5" method="get" action="/studio/print/sheet" data-ticks>
					<Heading title={t(language, "print")} text={t(language, "printText")} />
					<div class="flex flex-wrap items-center gap-x-6 gap-y-2">
						<TickAll language={language} />
						<Check name="word" checked>
							{t(language, "printWord")}
						</Check>
					</div>
					<div class={GRID}>
						{cards.map((card) => (
							<CardPick card={card} name="card" value={card.id} />
						))}
					</div>
					<SendTicked text="printOpen" language={language} />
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
		<div class="grid items-center gap-x-8 gap-y-2 sm:grid-cols-[1fr_16rem] sm:has-[.word-chips]:items-start">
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
	style,
	providers,
	hearsAt,
	meansAt,
	today,
	days,
}: {
	frame: Frame;
	settings: Settings;
	/** The drawing style of every picture, once there is a child. */
	style: string | undefined;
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
							<WordChips id="quickButtons" words={settings.quickButtons} language={language} disabled={disabled} />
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
					{style !== undefined && (
						<section class="grid gap-2">
							<h2 class={heading}>
								<label for="style">{t(language, "style")}</label>
							</h2>
							<p class="text-sm text-muted-foreground">{t(language, "styleHint")}</p>
							<textarea
								id="style"
								class="textarea grow-field"
								name="style"
								rows={3}
								maxlength={STYLE_MAX}
								required
								disabled={disabled}
							>
								{style}
							</textarea>
						</section>
					)}
					<section id="spending" class={section}>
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
