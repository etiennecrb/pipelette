// The studio's smaller pages: the pictures that come with the app, printing and the settings.

import type { Card } from "../../bank/bank.ts";
import { APP_NAME_MAX, DAILY_LIMIT_MAX, QUICK_BUTTONS_MAX, type Settings } from "../../bank/settings.ts";
import { type Text, t } from "../../i18n.ts";
import { STYLE_MAX, type StarterConcept } from "../../recipe/recipes.ts";
import { about, dollars, LANGUAGES, type Language, locale } from "../../shared/language.ts";
import { SPOKEN_LANGUAGES } from "../../shared/speech/index.ts";
import { Page } from "../page.tsx";
import { PictureView, StarterPicture } from "../picture.tsx";
import { bankAddress, PickTile, TickAll } from "./bank.tsx";
import { Check, type Frame, Heading, STUDIO_SCRIPTS, Studio, spentToday, WordChips, Words } from "./layout.tsx";

/** The concepts that come with the app and have no card yet, by what there is to do for each. */
export type StarterView = {
	/** Their pictures show this family, or nobody: they can be cards at once. */
	ready: readonly StarterConcept[];
	/** Their pictures show another family: they are drawn again, the same, with this one. */
	redraw: readonly StarterConcept[];
	/** They have no picture yet. */
	draw: readonly StarterConcept[];
	canDraw: boolean;
	/** What one card of each of these two groups usually costs. */
	costs: { redraw: number; draw: number };
};

/** The three groups in one form, with one button: the last of the first steps, which goes on from there. */
export function Ready({ view, language }: { view: StarterView; language: Language }) {
	const { ready, redraw, draw, canDraw, costs } = view;
	const send = ready.length > 0 ? "starterTake" : "starterDrawTicked";
	const paid = (cost: number) => cost > 0 && t(language, "costEach", { cost: about(cost, language) });
	const group = (concepts: readonly StarterConcept[], title: Text, price: string | false) => {
		const disabled = concepts !== ready && !canDraw;
		return concepts.length === 0 ? null : (
			<fieldset class="grid gap-4" data-ticks>
				<legend class="sr-only">{t(language, title)}</legend>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="flex flex-wrap items-baseline gap-x-3">
						<h2 class="text-lg font-semibold">{t(language, title)}</h2>
						{(disabled || price !== false) && (
							<p class="text-sm text-muted-foreground">{disabled ? t(language, "noImages") : price}</p>
						)}
					</div>
					{!disabled && <TickAll class="btn w-fit" data-variant="ghost" data-size="sm" language={language} />}
				</div>
				<div class={concepts === draw ? "flex flex-wrap gap-2" : "card-grid"}>
					{concepts.map(({ label, picture }) =>
						concepts === draw ? (
							<label class="chip">
								<input class="sr-only" type="checkbox" name="label" value={label} disabled={disabled} />
								{label}
							</label>
						) : (
							<PickTile name="label" value={label} label={label} checked={concepts === ready} disabled={disabled}>
								{picture !== undefined && <StarterPicture name={picture} label="" />}
							</PickTile>
						),
					)}
				</div>
			</fieldset>
		);
	};
	return (
		<form class="grid gap-12" hx-post="/studio/starter" hx-disabled-elt="find .send-ticked button" data-ticks>
			<input type="hidden" name="first" value="1" />
			{group(ready, "starterReady", t(language, "costNone"))}
			{group(redraw, "starterRedraw", paid(costs.redraw))}
			{group(draw, "starterRest", paid(costs.draw))}
			{/* The button says how many are ticked, and waits for one at least. */}
			<div class="send-ticked">
				<button class="btn" type="submit" data-count={t(language, send)}>
					{t(language, send, { count: "" }).replace(/\s*\(\)/, "")}
				</button>
				<a class="btn" data-variant="outline" href="/studio/start?step=done">
					{t(language, "startSkip")}
				</a>
			</div>
		</form>
	);
}

/** The cards on A4, 8 cm each, six to a page, with the credit of those that need one. */
export function PrintSheet({ frame, cards, word }: { frame: Frame; cards: readonly Card[]; word: boolean }) {
	const { language } = frame;
	const pages = Array.from({ length: Math.ceil(cards.length / 6) }, (_, index) =>
		cards.slice(index * 6, index * 6 + 6),
	);
	const sheet = (withWord: boolean) => {
		const ids = cards.map(({ id }) => ["card", String(id)]);
		return `/studio/print/sheet?${new URLSearchParams([...ids, ...(withWord ? [["word", "1"]] : [])])}`;
	};
	return (
		<Page title={t(language, "print")} language={language} scripts={STUDIO_SCRIPTS}>
			<div class="flex flex-wrap items-center gap-3 p-4 print:hidden">
				<button class="btn" type="button" data-print>
					{t(language, "print")}
				</button>
				<a class="btn" data-variant="outline" href={sheet(!word)}>
					{t(language, word ? "printWordless" : "printWord")}
				</a>
				<a class="btn" data-variant="outline" href={bankAddress({ select: true })}>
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
function Row({ id, label, children }: { id: string; label: string; children: unknown }) {
	return (
		<div class="grid items-center gap-x-8 gap-y-2 sm:grid-cols-[1fr_16rem] sm:has-[.word-chips]:items-start">
			<label for={id}>{label}</label>
			{children}
		</div>
	);
}

/** Where what is said goes, or that nothing can write it down. The made-up transcription sends it nowhere. */
type Hearing = {
	transcribes: boolean;
	/** The address the sound goes to, when there is one. */
	hearsAt: string | undefined;
	/** The address the words go to when no card has them, when there is one. */
	meansAt: string | undefined;
};
function soundText({ transcribes, hearsAt, meansAt }: Hearing, language: Language): string | undefined {
	if (hearsAt === undefined) {
		return transcribes ? undefined : t(language, "transcriptionNone");
	}
	const sound = t(language, "soundGoes", { host: hearsAt });
	return meansAt === undefined ? sound : `${sound} ${t(language, "wordsGo", { host: meansAt })}`;
}

export function SettingsPage({
	frame,
	settings,
	style,
	providers,
	hearing,
	days,
}: {
	frame: Frame;
	settings: Settings;
	/** The drawing style of every picture, once there is a child. */
	style: string | undefined;
	providers: readonly ProviderLine[];
	hearing: Hearing;
	/** The last days on which something was spent, today among them. */
	days: readonly { day: string; cost: number }[];
}) {
	const { language, owner } = frame;
	const disabled = !owner;
	const sound = soundText(hearing, language);
	const section = "grid gap-4";
	const heading = "text-lg font-semibold";
	const dayName = (day: string) =>
		new Intl.DateTimeFormat(locale(language), { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day));
	return (
		<Studio frame={frame} title={t(language, "settings")} at="/studio/settings">
			<Heading title={t(language, "settings")} text={owner ? undefined : t(language, "ownerOnly")} />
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
						<Row id="quickButtons" label={t(language, "quickButtons", { max: QUICK_BUTTONS_MAX })}>
							<WordChips id="quickButtons" words={settings.quickButtons} language={language} disabled={disabled} />
						</Row>
						<Check name="showWord" checked={settings.showWord} disabled={disabled}>
							{t(language, "showWord")}
						</Check>
						<div class="grid gap-2">
							<Check name="continuous" checked={settings.listening === "continuous"} disabled={disabled}>
								{t(language, "continuousAllow")}
							</Check>
							{sound !== undefined && <p class="text-sm text-muted-foreground">{sound}</p>}
						</div>
					</section>
					{style !== undefined && (
						<section class="grid gap-2">
							<h2 class={heading}>
								<label for="style">{t(language, "style")}</label>
							</h2>
							{/* What the page shows, for the answer to tell a style someone wrote from one they left as it was. */}
							<input type="hidden" name="styleShown" value={style} />
							<Words id="style" name="style" value={style} rows={3} max={STYLE_MAX} disabled={disabled} />
						</section>
					)}
					<section id="spending" class={section}>
						<h2 class={heading}>{t(language, "spending")}</h2>
						<p class="tabular-nums">{spentToday(frame)}</p>
						<Row id="dailyLimit" label={t(language, "dailyLimit")}>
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
						{days.length > 0 && (
							<div class="grid gap-2">
								<h3 class="text-sm font-medium">{t(language, "spendingDays")}</h3>
								<dl class="grid max-w-xs grid-cols-[1fr_auto] gap-y-1.5 text-sm tabular-nums">
									{days.map(({ day, cost }) => (
										<>
											<dt>{dayName(day)}</dt>
											<dd class="text-end">{dollars(cost, language)}</dd>
										</>
									))}
								</dl>
							</div>
						)}
					</section>
					{owner && (
						<button class="btn w-fit" type="submit">
							{t(language, "save")}
						</button>
					)}
				</form>
				<section class={section}>
					<h2 class={heading}>{t(language, "history")}</h2>
					<a class="btn w-fit" data-variant="outline" href="/studio/history">
						{t(language, "historyOpen")}
					</a>
				</section>
				<section class={section}>
					<h2 class={heading}>{t(language, "providers")}</h2>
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
