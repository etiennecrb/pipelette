// The studio's smaller pages: printing and the settings.

import type { Card } from "../../bank/bank.ts";
import { APP_NAME_MAX, DAILY_LIMIT_MAX, QUICK_BUTTONS_MAX, type Settings } from "../../bank/settings.ts";
import { type Text, t } from "../../i18n.ts";
import { STYLE_MAX } from "../../recipe/recipes.ts";
import { dollars, LANGUAGES, type Language, locale } from "../../shared/language.ts";
import { SPOKEN_LANGUAGES } from "../../shared/speech/index.ts";
import { Icon } from "../icons.tsx";
import { PictureView } from "../picture.tsx";
import { Check, FamilyTabs, type Frame, Heading, Studio, spentToday, WordChips, Words } from "./layout.tsx";

/** The cards on A4, 8 cm each, six to a page, with the credit of those that need one. */
export function PrintSheet({ frame, cards }: { frame: Frame; cards: readonly Card[] }) {
	const { language } = frame;
	const count = cards.length;
	const pages = Array.from({ length: Math.ceil(count / 6) }, (_, index) => cards.slice(index * 6, index * 6 + 6));
	const ids = new URLSearchParams(cards.map(({ id }) => ["card", String(id)]));
	return (
		<Studio frame={frame} title={t(language, "print")} at="/studio" wide>
			<div class="bank-row">
				<h1 class="me-auto text-lg leading-tight font-semibold">
					{t(language, count === 1 ? "printOne" : "printMany", { count })}
				</h1>
				<label class="flex min-h-12 cursor-pointer items-center gap-2.5 font-medium">
					<input class="input size-5" type="checkbox" checked data-names />
					{t(language, "printWord")}
				</label>
			</div>
			<div class="sheets">
				{pages.map((page) => (
					<section class="paper">
						<div class="paper-cards">
							{page.map((card) => (
								<figure class="paper-card">
									<PictureView shown={card} label={card.label} from="/studio" class="paper-picture" />
									<figcaption class="paper-name">{card.label}</figcaption>
								</figure>
							))}
						</div>
						{[...new Set(page.map(({ credit }) => credit).filter((credit) => credit !== null))].map((credit) => (
							<p class="paper-credit">{credit}</p>
						))}
					</section>
				))}
			</div>
			<div class="selection">
				<a class="btn" data-variant="outline" href={`/studio/print?${ids}`}>
					{t(language, "printOther")}
				</a>
				<button class="btn" type="button" data-print>
					<Icon name="print" />
					{t(language, "print")}
				</button>
			</div>
		</Studio>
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
	const title = t(language, "settings");
	const text = owner ? undefined : t(language, "ownerOnly");
	const sound = soundText(hearing, language);
	const section = "grid gap-4";
	const heading = "text-lg font-semibold";
	const dayName = (day: string) =>
		new Intl.DateTimeFormat(locale(language), { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day));
	return (
		<Studio frame={frame} title={title} at="/studio/settings">
			{/* A small screen has this page beside the family's, and a large one has it in the menu. */}
			<div class="lg:hidden">
				<Heading title={title} text={text} tabs={<FamilyTabs at="settings" language={language} />} />
			</div>
			<div class="max-lg:hidden">
				<Heading title={title} text={text} />
			</div>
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
