import type { Child } from "hono/jsx";
import { CROP_MIN } from "../../bank/bank.ts";
import { type Text, t } from "../../i18n.ts";
import { FIELD_MAX } from "../../recipe/recipes.ts";
import { dollars, type Language } from "../../shared/language.ts";
import { Icon, type IconName } from "../icons.tsx";
import { Page } from "../page.tsx";
import type { Shown } from "../picture.tsx";

/** What every page of the studio is drawn with. */
export type Frame = {
	language: Language;
	appName: string;
	owner: boolean;
	/** How many concepts have pictures to decide on. */
	toReview: number;
	/** What the day has cost, and the most it may. */
	spent: { today: number; limit: number };
	/** The app runs on made-up providers. */
	fakes: boolean;
};

/** What only a large screen has, or only a small one: they have the menu at two places, with room for other things. */
type Only = "large" | "small";

/**
 * Where one goes from anywhere: along the top of a large screen, and at the bottom of a small one, in reach of the thumb,
 * with what the app is for in the middle. The short name is the small one's. It has the bank's buttons too, those that
 * add and print, and room for five: the settings, which one opens least, are beside the family there (`FamilyTabs`).
 */
const SECTIONS: readonly { href: string; name: Text; short: Text; icon: IconName; only?: Only }[] = [
	{ href: "/studio", name: "bank", short: "bank", icon: "bank" },
	{ href: "/studio/new", name: "addCard", short: "add", icon: "addRound", only: "small" },
	{ href: "/live", name: "live", short: "liveShort", icon: "show" },
	{ href: "/studio/print", name: "print", short: "print", icon: "print", only: "small" },
	{ href: "/studio/family", name: "familyAndPlaces", short: "family", icon: "family" },
	{ href: "/studio/settings", name: "settings", short: "settings", icon: "settings", only: "large" },
];
/** The section a page is in. */
export type At = "/studio" | "/studio/family" | "/studio/settings";

const STUDIO_SCRIPTS = ["/vendor/htmx.min.js", "/app/crop.js", "/app/studio.js"];

/** What swaps a part of the page by itself, when a poll brings it. */
export const swapped = (oob: boolean) => (oob ? "true" : undefined);

/** What the day has cost, against the most it may. */
export const spentToday = ({ language, spent: { today, limit } }: Frame): string =>
	t(language, "gauge", { today: dollars(today, language), limit: dollars(limit, language) });

/** The same as a ring that fills, which takes no room. The settings have the amounts, where one changes the limit. */
function Gauge({ frame, oob = false }: { frame: Frame; oob?: boolean }) {
	const { today, limit } = frame.spent;
	const part = today < limit ? today / limit : 1;
	const said = spentToday(frame);
	return (
		<a
			id="gauge"
			class="gauge"
			href="/studio/settings#spending"
			data-full={part >= 0.9 ? "true" : undefined}
			title={said}
			hx-swap-oob={swapped(oob)}
		>
			<svg viewBox="0 0 20 20" aria-hidden="true">
				<circle cx="10" cy="10" r="8" />
				<circle cx="10" cy="10" r="8" pathLength="1" stroke-dasharray={`${part} 1`} transform="rotate(-90 10 10)" />
			</svg>
			<span class="sr-only">{said}</span>
		</a>
	);
}

/** How many concepts wait for a person to choose among their pictures. */
function Waiting({ count, oob = false, language }: { count: number; oob?: boolean; language: Language }) {
	return (
		<span id="to-review" class="count" hidden={count === 0} hx-swap-oob={swapped(oob)}>
			{count}
			<span class="sr-only"> {t(language, "showWaiting")}</span>
		</span>
	);
}

/** What the menu counts, for a page that is told of what has been drawn since: each takes the place of the one there. */
export function Counts({ frame }: { frame: Frame }) {
	return (
		<>
			<Waiting count={frame.toReview} language={frame.language} oob />
			<Gauge frame={frame} oob />
		</>
	);
}

function Menu({ frame, at }: { frame: Frame; at: At }) {
	const { language, appName, toReview } = frame;
	return (
		<header class="menu">
			<a class="menu-home" href="/studio">
				<img class="size-8" src="/icon.svg" alt="" />
				{appName}
			</a>
			<nav aria-label={t(language, "menu")}>
				{SECTIONS.map(({ href, name, short, icon, only }) => (
					<a
						href={href}
						aria-current={href === at ? "page" : undefined}
						data-main={href === "/live" ? "true" : undefined}
						data-only={only}
						data-has-page={href === "/studio/family" && at === "/studio/settings" ? "true" : undefined}
					>
						<Icon name={icon} />
						<span class="menu-long">{t(language, name)}</span>
						<span class="menu-short">{t(language, short)}</span>
						{href === "/studio" && <Waiting count={toReview} language={language} />}
					</a>
				))}
			</nav>
			<Gauge frame={frame} />
		</header>
	);
}

/** What the page's script says over it: a refusal, with a way past it if there is one, or what was done, with a way back. */
function Notices({ language }: { language: Language }) {
	return (
		<>
			<div id="problem" class="notice" role="alert" data-offline={t(language, "offline")} hidden>
				<span />
				<button type="button" data-replace>
					{t(language, "replaceShort")}
				</button>
			</div>
			<div id="told" class="notice" data-tone="good" role="status" hidden>
				<span />
				<button type="button" data-take-back>
					{t(language, "undo")}
				</button>
			</div>
		</>
	);
}

export function Studio({
	frame,
	title,
	at,
	wide = false,
	scripts = [],
	children,
}: {
	frame: Frame;
	title: string;
	at: At;
	/** The page has the whole width, and arranges it itself. */
	wide?: boolean;
	scripts?: readonly string[];
	children?: Child;
}) {
	const { language, fakes } = frame;
	return (
		<Whole frame={frame} title={title} scripts={scripts}>
			<Menu frame={frame} at={at} />
			{fakes && (
				<p class="demo">
					<strong>{t(language, "fakes")}</strong> {t(language, "fakesNotice")}
				</p>
			)}
			<main data-wide={wide ? "true" : undefined}>{children}</main>
		</Whole>
	);
}

/** The pages of one section, side by side, each with how much is in it when that is known. */
export function Tabs({
	label,
	tabs,
}: {
	label: string;
	tabs: readonly {
		href: string;
		text: string;
		here: boolean;
		count?: number;
		/** Something in it waits for a person: its number stands out, as the one in the menu does. */
		asks?: boolean;
		only?: Only;
	}[];
}) {
	return (
		<nav class="segments" aria-label={label}>
			{tabs.map(({ href, text, here, count, asks = false, only }) => (
				<a href={href} aria-current={here ? "page" : undefined} data-only={only}>
					{text} {count !== undefined && <span class={asks ? "count" : undefined}>{count}</span>}
				</a>
			))}
		</nav>
	);
}

/** Who is in the pictures, and where they happen. A small screen has the settings here, which its menu has no room for. */
export function FamilyTabs({ at, language }: { at: "family" | "places" | "settings"; language: Language }) {
	return (
		<Tabs
			label={t(language, "familyAndPlaces")}
			tabs={[
				{ href: "/studio/family", text: t(language, "family"), here: at === "family" },
				{ href: "/studio/places", text: t(language, "places"), here: at === "places" },
				{ href: "/studio/settings", text: t(language, "settings"), here: at === "settings", only: "small" },
			]}
		/>
	);
}

/** The way back to where what is open was opened from. */
export function BackTo({ href, shuts = false, children }: { href: string; shuts?: boolean; children: Child }) {
	return (
		// What a script opened beside the others, it closes (`bank.js`).
		<a class="back-to" href={href} data-shut={shuts ? "true" : undefined}>
			<Icon name="left" class="size-5.5" />
			{children}
		</a>
	);
}

/** The way to the one before what is open and to the one after, around its place among them, such as "2 of 5". */
export function Around({
	before,
	after,
	language,
	children,
	...kept
}: {
	before: string;
	after: string;
	language: Language;
	children?: Child;
	/** What a script fills it with (`bank.js`). */
	"data-place"?: string;
	hidden?: boolean;
}) {
	const step = (href: string, by: "-1" | "1", icon: IconName, name: "cardBefore" | "cardAfter") => (
		<a href={href} aria-label={t(language, name)} data-step={by}>
			<Icon name={icon} class="size-5.5" />
		</a>
	);
	return (
		<div class="around" {...kept}>
			{step(before, "-1", "left", "cardBefore")}
			<span>{children}</span>
			{step(after, "1", "right", "cardAfter")}
		</div>
	);
}

/** A page that stands alone, before the studio can be used: no menu, one thing to do. */
export function Bare({ frame, title, children }: { frame: Frame; title: string; children?: Child }) {
	return (
		<Whole frame={frame} title={title}>
			<header class="mx-auto flex w-full max-w-4xl items-center gap-2.5 px-4 pt-5 text-lg font-semibold md:px-8">
				<img class="size-9" src="/icon.svg" alt="" />
				{frame.appName}
			</header>
			<main data-bare>{children}</main>
		</Whole>
	);
}

/** What every page of the studio is made of, with its menu or without. */
function Whole({
	frame: { language },
	title,
	scripts = [],
	children,
}: {
	frame: Frame;
	title: string;
	/** What the page needs besides what every page of the studio has. */
	scripts?: readonly string[];
	children?: Child;
}) {
	return (
		<Page title={title} language={language} scripts={[...STUDIO_SCRIPTS, ...scripts]} class="studio">
			{children}
			<Notices language={language} />
		</Page>
	);
}

/** A page's title, the way back when it has one, and what the page does on its right. */
export function Heading({
	title,
	text,
	back,
	tabs,
	children,
}: {
	title: string;
	/** What the page is for, in a sentence, when its name does not say it. */
	text?: string | undefined;
	back?: { href: string; label: string };
	/** The pages of its section, which say the title themselves (`Tabs`). */
	tabs?: Child;
	children?: Child;
}) {
	return (
		<div class="mb-6">
			{back !== undefined && (
				<a
					class="mb-2 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
					href={back.href}
				>
					<Icon name="back" class="size-3.5" />
					{back.label}
				</a>
			)}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h1 class={tabs === undefined ? "text-2xl font-semibold tracking-tight" : "sr-only"}>{title}</h1>
				{tabs}
				{children}
			</div>
			{text !== undefined && <p class="mt-2.5 max-w-prose text-muted-foreground">{text}</p>}
		</div>
	);
}

/** A field under its label. Where that does not say how to fill it in, its placeholder is an example: "blue trousers…". */
export function Field({ id, label, children }: { id: string; label: string; children: Child }) {
	return (
		<div class="field gap-1.5">
			<label for={id} class="text-sm leading-5 font-medium">
				{label}
			</label>
			{children}
		</div>
	);
}

/** Some choices, all in sight, of which one holds. */
export function Choice({
	name,
	label,
	options,
	chosen,
}: {
	name: string;
	label: string;
	options: readonly { value: string; label: string }[];
	chosen: string;
}) {
	return (
		<fieldset class="grid gap-2">
			<legend class="mb-2 text-sm font-medium">{label}</legend>
			<div class="flex flex-wrap gap-2">
				{options.map((option) => (
					<label class="chip">
						<input class="sr-only" type="radio" name={name} value={option.value} checked={option.value === chosen} />
						{option.label}
					</label>
				))}
			</div>
		</fieldset>
	);
}

/** A field that grows with what is written in it. */
export function Words({
	id,
	name,
	value,
	max = FIELD_MAX,
	rows = 1,
	required = true,
	disabled = false,
	placeholder,
	as,
}: {
	id: string;
	name: string;
	/** What the field is to the assistant, when its form names it otherwise. */
	as?: string;
	value: string;
	max?: number;
	rows?: number;
	required?: boolean;
	disabled?: boolean;
	placeholder?: string;
}) {
	return (
		<textarea
			id={id}
			class="textarea grow-field"
			name={name}
			rows={rows}
			maxlength={max}
			required={required}
			disabled={disabled}
			placeholder={placeholder}
			data-as={as}
		>
			{value}
		</textarea>
	);
}

/**
 * Short words to add one by one and to take away: the form sends those under the field's name, and the ones taken away
 * under the same with "Gone". What is still being typed counts too, and stays when the page around it is drawn again.
 */
export function WordChips({
	id,
	label,
	words,
	language,
	disabled = false,
}: {
	/** The field's id and its name. */
	id: string;
	/** What the words are, when no label names the field. */
	label?: string;
	words: readonly string[];
	language: Language;
	disabled?: boolean;
}) {
	const chip = (word: string) => (
		<span class="word-chip">
			<span data-text>{word}</span>
			<input type="hidden" name={id} value={word} />
			{!disabled && (
				<button type="button" aria-label={t(language, "wordRemove", word === "" ? {} : { word })} data-unword>
					<Icon name="close" class="size-3.5" />
				</button>
			)}
		</span>
	);
	return (
		<div class="word-chips" data-words>
			<template>{chip("")}</template>
			{words.map(chip)}
			<input
				id={id}
				type="text"
				name={id}
				placeholder={t(language, "wordAdd")}
				aria-label={label}
				autocomplete="off"
				disabled={disabled}
				hx-preserve
			/>
		</div>
	);
}

/** The title of a dialog, after the way back that a phone shows: there, the dialog is a page of its own. */
export function DialogHead({
	id,
	title,
	language,
	children,
	...attributes
}: {
	/** The dialog's own. */
	id: string;
	title: string;
	language: Language;
	/** What is beside the title on a large screen. */
	children?: Child;
	[attribute: `data-${string}`]: string | undefined;
}) {
	return (
		<header>
			<button class="dialog-back" type="button" data-close aria-label={t(language, "back")}>
				<Icon name="left" class="size-5.5" />
			</button>
			{/* It takes the focus where a field would bring a keyboard over the page. */}
			<h2 id={`${id}-title`} tabindex={-1} {...attributes}>
				{title}
			</h2>
			{children}
		</header>
	);
}

/** What opens over the page, by its id (`data-open`): a title, then one element that holds the rest. */
export function Dialog({
	id,
	title,
	class: size,
	language,
	children,
}: {
	id: string;
	title: string;
	class?: string;
	language: Language;
	children: Child;
}) {
	return (
		<dialog id={id} class="dialog" aria-labelledby={`${id}-title`}>
			<div class={size}>
				<DialogHead id={id} title={title} language={language} />
				{children}
			</div>
		</dialog>
	);
}

/** What cannot be taken back is asked once more, in words that say what happens. */
export function ConfirmDialog({
	id,
	title,
	text,
	action,
	path,
	language,
}: {
	id: string;
	title: string;
	text: string;
	action: string;
	path: string;
	language: Language;
}) {
	return (
		<dialog id={id} class="dialog" role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
			<div>
				<header>
					<h2 id={`${id}-title`}>{title}</h2>
					<p id={`${id}-text`}>{text}</p>
				</header>
				<footer>
					<button class="btn" data-variant="outline" type="button" data-close>
						{t(language, "cancel")}
					</button>
					<button class="btn" data-variant="destructive" type="button" hx-post={path} hx-disabled-elt="this">
						{action}
					</button>
				</footer>
			</div>
		</dialog>
	);
}

/** A checkbox before its words. */
export function Check({
	name,
	checked = false,
	disabled = false,
	children,
}: {
	name: string;
	checked?: boolean;
	disabled?: boolean;
	children: Child;
}) {
	return (
		<label class="flex w-fit items-center gap-2 text-sm">
			<input class="input" type="checkbox" name={name} value="1" checked={checked} disabled={disabled} />
			<span>{children}</span>
		</label>
	);
}

/** Something worth knowing, in a sentence, with the page to go to for it. */
export function Notice({
	text,
	href,
	class: more = "",
	children,
}: {
	text: string;
	href: string;
	class?: string;
	/** What the link says. */
	children: Child;
}) {
	return (
		<div class={`advice ${more}`}>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p>{text}</p>
				<a class="btn" data-size="sm" href={href}>
					{children}
				</a>
			</div>
		</div>
	);
}

/** A form looked at once before it is saved: `studio.js` shows what is found where `data-check` is. */
export function CheckedForm({
	path,
	save,
	more,
	upload = false,
	class: size,
	children,
}: {
	path: string;
	/** What the button that saves says. */
	save: Child;
	/** What else is beside that button. Another one that sends the form has `data-other`. */
	more?: Child;
	/** Whether a file may go with it. */
	upload?: boolean;
	class: string;
	children: Child;
}) {
	return (
		<form
			class={`grid ${size}`}
			hx-post={path}
			hx-encoding={upload ? "multipart/form-data" : undefined}
			hx-target="find [data-check]"
			hx-disabled-elt="find [data-main], find [data-other]"
			data-guard
		>
			{children}
			<div data-check aria-live="polite" />
			<div class="flex flex-wrap items-center gap-2 border-t pt-5">
				<button class="btn" type="submit" data-main>
					{save}
				</button>
				{more}
			</div>
		</form>
	);
}

/** Something wrong that waits for the person, with what they can do about it. */
export function Warning({ children }: { children: Child }) {
	return (
		<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-attention-soft px-4 py-3 text-sm text-attention">
			{children}
		</div>
	);
}

/** A picture to choose on this device, shown once it is. It is made smaller before it leaves (`studio.js`). */
export function FilePick({
	name,
	label,
	language,
}: {
	/** The field's id too. */
	name: string;
	label: string;
	language: Language;
}) {
	return (
		<div class="file-pick">
			<label>
				<input id={name} class="sr-only" type="file" name={name} accept="image/*" data-shrink />
				<Icon name="picture" class="size-6" />
				<span>{label}</span>
				<img alt="" hidden />
			</label>
			<button
				class="btn"
				data-variant="outline"
				data-size="icon-sm"
				type="button"
				aria-label={t(language, "pictureRemove")}
				data-unpick
				hidden
			>
				<Icon name="close" />
			</button>
		</div>
	);
}

/** The square a form keeps of a picture, once its dialog has chosen one (`public/app/crop.js`). */
export function CropInputs() {
	return (
		<>
			{["x", "y", "size"].map((name) => (
				<input type="hidden" name={name} value="" data-crop-value={name} />
			))}
		</>
	);
}

/**
 * Chooses the square a card keeps of a picture: the picture moves under a frame, as on a phone. A finger or the mouse
 * drags it, two fingers or the wheel make it larger, and the buttons and the keyboard do both.
 */
export function CropDialog({
	id,
	shown,
	path,
	language,
}: {
	id: string;
	/** The picture to frame. Without one, the page's script says which as the dialog opens, and keeps its square. */
	shown?: Shown;
	/** Where the square is sent at once. */
	path?: string;
	language: Language;
}) {
	const { width, height } = shown ?? { width: 1, height: 1 };
	const side = Math.min(width, height);
	const { x, y, size } = shown?.crop ?? { x: (width / side - 1) / 2, y: (height / side - 1) / 2, size: 1 };
	return (
		<Dialog id={id} title={t(language, "crop")} class="sm:max-w-md" language={language}>
			<form
				class="cropper"
				data-cropper=""
				data-width={width}
				data-height={height}
				data-min={CROP_MIN}
				hx-post={path}
				hx-disabled-elt="find button[type=submit]"
			>
				<input type="hidden" name="x" value={x} />
				<input type="hidden" name="y" value={y} />
				<input type="hidden" name="size" value={size} />
				<svg
					class="cropper-stage"
					viewBox={`${x * side} ${y * side} ${size * side} ${size * side}`}
					tabindex={0}
					role="application"
					aria-label={t(language, "cropHow")}
				>
					{shown !== undefined && <image href={`/studio/pictures/${shown.pictureId}`} width={width} height={height} />}
				</svg>
				<div class="flex items-center gap-2">
					<button
						class="btn"
						data-variant="outline"
						data-size="icon"
						type="button"
						aria-label={t(language, "zoomOut")}
						data-zoom="-1"
					>
						<Icon name="zoomOut" />
					</button>
					<input
						class="input flex-1"
						type="range"
						min="0"
						max="1"
						step="0.01"
						value={(1 - size) / (1 - CROP_MIN)}
						aria-label={t(language, "cropSize")}
						data-zoom-range
					/>
					<button
						class="btn"
						data-variant="outline"
						data-size="icon"
						type="button"
						aria-label={t(language, "zoomIn")}
						data-zoom="1"
					>
						<Icon name="zoomIn" />
					</button>
				</div>
				<button class="btn" data-variant="outline" type="submit" name="whole" value="1">
					{t(language, "cropWhole")}
				</button>
				<footer>
					<button class="btn" data-variant="outline" type="button" data-close>
						{t(language, "cancel")}
					</button>
					<button class="btn" type="submit">
						{t(language, "apply")}
					</button>
				</footer>
			</form>
		</Dialog>
	);
}
