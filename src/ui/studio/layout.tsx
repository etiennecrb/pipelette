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

type Section = { href: string; name: Text; icon: IconName };
/** What is done often, then who and what the pictures show, and what is set once. */
const SECTIONS = [
	[
		{ href: "/studio", name: "bank", icon: "bank" },
		{ href: "/studio/new", name: "newPicture", icon: "add" },
		{ href: "/studio/review", name: "review", icon: "review" },
		{ href: "/studio/print", name: "print", icon: "print" },
	],
	[
		{ href: "/studio/family", name: "family", icon: "family" },
		{ href: "/studio/places", name: "places", icon: "place" },
		{ href: "/studio/history", name: "history", icon: "history" },
		{ href: "/studio/settings", name: "settings", icon: "settings" },
	],
] as const satisfies readonly (readonly Section[])[];
export type At = (typeof SECTIONS)[number][number]["href"];

export const STUDIO_SCRIPTS = [
	"/vendor/htmx.min.js",
	"/vendor/basecoat.min.js",
	"/vendor/basecoat-sidebar.min.js",
	"/app/crop.js",
	"/app/studio.js",
];

/** What the day has cost, against the most it may: the one place of the studio that speaks of money. */
export function Gauge({ frame, oob }: { frame: Frame; oob?: boolean }) {
	const { language, spent } = frame;
	const part = spent.limit > 0 ? Math.min(1, spent.today / spent.limit) : 1;
	const [today, limit] = [dollars(spent.today, language), dollars(spent.limit, language)];
	return (
		<a
			id="gauge"
			class="gauge"
			href="/studio/settings#spending"
			data-full={part >= 0.9 ? "true" : undefined}
			hx-swap-oob={oob === true ? "true" : undefined}
			title={t(language, "gaugeTip")}
		>
			<span class="flex justify-between gap-2">
				<span>{t(language, "gauge")}</span>
				<span class="tabular-nums">{t(language, "gaugeOf", { today, limit })}</span>
			</span>
			<svg viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
				<rect width={Math.round(part * 1000) / 10} height="1" />
			</svg>
		</a>
	);
}

/** How many concepts wait for a person. */
export function Waiting({ count, oob }: { count: number; oob?: boolean }) {
	return (
		<span id="to-review" class="badge ms-auto" hidden={count === 0} hx-swap-oob={oob === true ? "true" : undefined}>
			{count}
		</span>
	);
}

function Sidebar({ frame, at }: { frame: Frame; at: At }) {
	const { language, appName, toReview, fakes } = frame;
	return (
		<aside id="sidebar" class="sidebar print:hidden" data-side="left" data-initial-mobile-open="false">
			<nav aria-label={t(language, "studio")}>
				<header>
					<a class="flex items-center gap-2.5 rounded-md p-2 text-base font-semibold" href="/studio">
						<img class="size-8" src="/icon.svg" alt="" />
						{appName}
					</a>
				</header>
				<section>
					{SECTIONS.map((group) => (
						// biome-ignore lint/a11y/useSemanticElements: Basecoat's sidebar styles its groups by this role.
						<div role="group">
							<ul>
								{group.map(({ href, name, icon }) => (
									<li>
										<a href={href} aria-current={href === at ? "page" : undefined}>
											<Icon name={icon} />
											<span>{t(language, name)}</span>
											{name === "review" && <Waiting count={toReview} />}
										</a>
									</li>
								))}
							</ul>
						</div>
					))}
				</section>
				<footer>
					{fakes && (
						<div class="grid justify-items-start gap-1.5 px-2 pb-1 text-xs text-muted-foreground">
							<span class="badge bg-attention-soft text-attention">{t(language, "fakes")}</span>
							<p>{t(language, "fakesNotice")}</p>
						</div>
					)}
					<Gauge frame={frame} />
					<a class="btn" data-variant="outline" href="/live">
						<Icon name="live" />
						{t(language, "live")}
					</a>
				</footer>
			</nav>
		</aside>
	);
}

/** What the page's script shows over it: a refusal, or that something is saved. */
function Notices({ language }: { language: Language }) {
	return (
		<>
			<div id="problem" class="notice" role="alert" data-offline={t(language, "offline")} hidden />
			<div id="saved" class="notice" data-tone="good" role="status" hidden>
				{t(language, "saved")}
			</div>
		</>
	);
}

export function Studio({
	frame,
	title,
	at,
	children,
}: {
	frame: Frame;
	title: string;
	/** The section the page is in, by its address. */
	at: At;
	children?: Child;
}) {
	const { language, appName, toReview } = frame;
	return (
		<Page title={title} language={language} scripts={STUDIO_SCRIPTS} class="studio">
			<Sidebar frame={frame} at={at} />
			<div>
				<header class="flex items-center gap-1 px-2 pt-2 md:hidden print:hidden">
					<button
						class="btn relative"
						data-variant="ghost"
						data-size="icon-lg"
						type="button"
						aria-controls="sidebar"
						aria-label={t(language, "menu")}
						data-menu
					>
						<Icon name="menu" class="size-5" />
						{toReview > 0 && <span class="absolute end-1.5 top-1.5 size-2 rounded-full bg-primary" />}
					</button>
					<a class="flex items-center gap-2 font-semibold" href="/studio">
						<img class="size-6" src="/icon.svg" alt="" />
						{appName}
					</a>
				</header>
				<main class="mx-auto w-full max-w-6xl px-4 pt-3 pb-16 md:px-8 md:pt-8">{children}</main>
			</div>
			<Notices language={language} />
		</Page>
	);
}

/** A page that stands alone, before the studio can be used: no menu, one thing to do. */
export function Bare({ frame, title, children }: { frame: Frame; title: string; children?: Child }) {
	const { language, appName } = frame;
	return (
		<Page title={title} language={language} scripts={STUDIO_SCRIPTS} class="studio">
			<div>
				<header class="mx-auto flex w-full max-w-4xl items-center gap-2.5 px-4 pt-5 text-lg font-semibold md:px-8">
					<img class="size-9" src="/icon.svg" alt="" />
					{appName}
				</header>
				<main class="mx-auto w-full max-w-4xl px-4 pt-6 pb-16 md:px-8">{children}</main>
			</div>
			<Notices language={language} />
		</Page>
	);
}

/** A page's title, the way back when it has one, and what the page does on its right. */
export function Heading({
	title,
	text,
	back,
	children,
}: {
	title: string;
	/** What the page is for, in a sentence, when its name does not say it. */
	text?: string | undefined;
	back?: { href: string; label: string };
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
				<h1 class="text-2xl font-semibold tracking-tight">{title}</h1>
				{children}
			</div>
			{text !== undefined && <p class="mt-1.5 max-w-prose text-muted-foreground">{text}</p>}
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

/** Short words to add one by one and to take away. What is still being typed counts too. */
export function WordChips({
	id,
	words,
	language,
	disabled = false,
}: {
	/** The field's id and its name. */
	id: string;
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
				autocomplete="off"
				disabled={disabled}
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
