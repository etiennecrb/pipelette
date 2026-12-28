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

/**
 * Where one goes from anywhere: along the top of a large screen, and at the bottom of a small one, in reach of the thumb,
 * with what the app is for in the middle. The short name is the small one's, which has a button for a new card too.
 */
const SECTIONS = [
	{ href: "/studio", name: "bank", short: "bank", icon: "bank" },
	{ href: "/studio/new", name: "addCard", short: "add", icon: "addRound", only: "small" },
	{ href: "/live", name: "live", short: "liveShort", icon: "show" },
	{ href: "/studio/family", name: "familyAndPlaces", short: "family", icon: "family" },
	{ href: "/studio/settings", name: "settings", short: "settings", icon: "settings" },
] as const satisfies readonly { href: string; name: Text; short: Text; icon: IconName; only?: "small" }[];
/** The section a page is in. */
export type At = "/studio" | "/studio/family" | "/studio/settings";

export const STUDIO_SCRIPTS = ["/vendor/htmx.min.js", "/app/crop.js", "/app/studio.js"];

/** What the day has cost, against the most it may. */
export function Gauge({ frame, oob }: { frame: Frame; oob?: boolean }) {
	const { language, spent } = frame;
	const [today, limit] = [dollars(spent.today, language), dollars(spent.limit, language)];
	return (
		<a
			id="gauge"
			class="gauge"
			href="/studio/settings#spending"
			data-full={spent.today >= 0.9 * spent.limit ? "true" : undefined}
			hx-swap-oob={oob === true ? "true" : undefined}
			title={t(language, "gaugeTip")}
		>
			{t(language, "gauge", { today, limit })}
		</a>
	);
}

/** How many concepts wait for a person to choose among their pictures. */
export function Waiting({ count, language, oob }: { count: number; language: Language; oob?: boolean }) {
	return (
		<span id="to-review" class="count" hidden={count === 0} hx-swap-oob={oob === true ? "true" : undefined}>
			{count}
			<span class="sr-only"> {t(language, "showWaiting")}</span>
		</span>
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
				{SECTIONS.map(({ href, name, short, icon, ...more }) => (
					<a
						href={href}
						aria-current={href === at ? "page" : undefined}
						data-main={href === "/live" ? "true" : undefined}
						data-only={"only" in more ? more.only : undefined}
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

/** What the page's script says over it: a refusal, or what was done, with a way to take it back. */
function Notices({ language }: { language: Language }) {
	return (
		<>
			<div id="problem" class="notice" role="alert" data-offline={t(language, "offline")} hidden />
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
	/** What the page needs besides what every page of the studio has. */
	scripts?: readonly string[];
	children?: Child;
}) {
	const { language, fakes } = frame;
	return (
		<Page title={title} language={language} scripts={[...STUDIO_SCRIPTS, ...scripts]} class="studio">
			<Menu frame={frame} at={at} />
			{fakes && (
				<p class="demo">
					<strong>{t(language, "fakes")}</strong> {t(language, "fakesNotice")}
				</p>
			)}
			<main data-wide={wide ? "true" : undefined}>{children}</main>
			<Notices language={language} />
		</Page>
	);
}

/** The pages of one section, side by side. */
export function Tabs({
	label,
	tabs,
}: {
	label: string;
	tabs: readonly { href: string; text: string; here: boolean }[];
}) {
	return (
		<nav class="segments" aria-label={label}>
			{tabs.map(({ href, text, here }) => (
				<a href={href} aria-current={here ? "page" : undefined}>
					{text}
				</a>
			))}
		</nav>
	);
}

/** A page that stands alone, before the studio can be used: no menu, one thing to do. */
export function Bare({ frame, title, children }: { frame: Frame; title: string; children?: Child }) {
	const { language, appName } = frame;
	return (
		<Page title={title} language={language} scripts={STUDIO_SCRIPTS} class="studio">
			<header class="mx-auto flex w-full max-w-4xl items-center gap-2.5 px-4 pt-5 text-lg font-semibold md:px-8">
				<img class="size-9" src="/icon.svg" alt="" />
				{appName}
			</header>
			<main data-bare>{children}</main>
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

/** The title of a part of a page, with what it is for. `small`: a part of a part. */
export function SectionHead({ title, text, small = false }: { title: string; text: string; small?: boolean }) {
	return (
		<div>
			<h2 class={small ? "font-semibold" : "text-lg font-semibold"}>{title}</h2>
			<p class="max-w-prose text-sm text-muted-foreground">{text}</p>
		</div>
	);
}

/** A field under its label. `hint` says what is expected, always in sight; `example` shows it. */
export function Field({
	id,
	label,
	hint,
	example,
	children,
}: {
	id: string;
	label: string;
	hint?: string | undefined;
	example?: string | undefined;
	children: Child;
}) {
	return (
		<div class="field gap-1.5">
			<label for={id} class="text-sm leading-5 font-medium">
				{label}
			</label>
			{hint !== undefined && <p class="text-sm text-muted-foreground">{hint}</p>}
			{children}
			{example !== undefined && <p class="text-sm text-muted-foreground italic">{example}</p>}
		</div>
	);
}

/** Some choices, all in sight, of which one holds. */
export function Choice({
	name,
	label,
	hint,
	options,
	chosen,
}: {
	name: string;
	label: string;
	hint?: string | undefined;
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
			{hint !== undefined && <p class="text-sm text-muted-foreground">{hint}</p>}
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

/** A dialog, which a button opens by its id (`data-open`). */
export function Dialog({
	id,
	title,
	text,
	class: size,
	children,
}: {
	id: string;
	title: string;
	text: string;
	class?: string;
	children: Child;
}) {
	return (
		<dialog id={id} class="dialog" aria-labelledby={`${id}-title`}>
			<div class={size}>
				<header>
					<h2 id={`${id}-title`}>{title}</h2>
					<p>{text}</p>
				</header>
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
		<Dialog id={id} title={title} text={text}>
			<footer>
				<button class="btn" data-variant="outline" type="button" data-close>
					{t(language, "cancel")}
				</button>
				<button class="btn" data-variant="destructive" type="button" hx-post={path} hx-disabled-elt="this">
					{action}
				</button>
			</footer>
		</Dialog>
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

/** One way to go on from a picture: what it does is said before it is done. */
export function Way({
	icon,
	title,
	text,
	main = false,
	...button
}: {
	icon: IconName;
	title: string;
	text: string;
	main?: boolean;
	"data-open"?: string;
	"hx-post"?: string;
	"hx-target"?: string | undefined;
	"hx-swap"?: string | undefined;
}) {
	return (
		<button class="way" type="button" data-main={main ? "true" : undefined} hx-disabled-elt="this" {...button}>
			<Icon name={icon} class="size-5" />
			<span class="grid gap-0.5">
				<span class="font-medium">{title}</span>
				<span class="text-sm text-muted-foreground">{text}</span>
			</span>
		</button>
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
	/** What else is beside that button. */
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
			hx-disabled-elt="find [data-main]"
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
	required = false,
	small = false,
	language,
}: {
	/** The field's id too. */
	name: string;
	label: string;
	required?: boolean;
	/** One field among others, rather than what the page is about. */
	small?: boolean;
	language: Language;
}) {
	return (
		<div class="file-pick" data-small={small ? "true" : undefined}>
			<label>
				<input id={name} class="sr-only" type="file" name={name} accept="image/*" data-shrink required={required} />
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
	form,
	path,
	language,
}: {
	id: string;
	shown: Shown;
	/** The form that takes the square, when it is not sent at once. */
	form?: string;
	/** Where the square is sent at once. */
	path?: string;
	language: Language;
}) {
	const { width, height, pictureId } = shown;
	const side = Math.min(width, height);
	const { x, y, size } = shown.crop ?? { x: (width / side - 1) / 2, y: (height / side - 1) / 2, size: 1 };
	return (
		<Dialog id={id} title={t(language, "crop")} text={t(language, "cropHow")} class="sm:max-w-md">
			<form
				class="cropper"
				data-cropper={form ?? ""}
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
					<image href={`/studio/pictures/${pictureId}`} width={width} height={height} />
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
				<div class="flex flex-wrap justify-between gap-2">
					<button class="btn" data-variant="ghost" type="submit" name="whole" value="1">
						{t(language, "cropWhole")}
					</button>
					<div class="flex gap-2">
						<button class="btn" data-variant="outline" type="button" data-close>
							{t(language, "cancel")}
						</button>
						<button class="btn" type="submit">
							{t(language, "cropSave")}
						</button>
					</div>
				</div>
			</form>
		</Dialog>
	);
}

/** Opens the dialog that crops a picture, from the corner of that picture. */
export function CropButton({ dialog, language }: { dialog: string; language: Language }) {
	return (
		<button
			class="btn absolute end-3 top-3 bg-card/90"
			data-variant="outline"
			data-size="sm"
			type="button"
			data-open={dialog}
		>
			<Icon name="crop" />
			{t(language, "crop")}
		</button>
	);
}
