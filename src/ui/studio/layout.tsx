import type { Child } from "hono/jsx";
import { CROP_MIN } from "../../bank/bank.ts";
import { type Text, t } from "../../i18n.ts";
import type { Language } from "../../shared/language.ts";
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
	/** The app runs on made-up providers. */
	fakes: boolean;
};

type Section = { href: string; name: Text; icon: IconName };
/** What is done often, then what is set once. */
const SECTIONS = [
	[
		{ href: "/studio", name: "bank", icon: "bank" },
		{ href: "/studio/new", name: "newPicture", icon: "add" },
		{ href: "/studio/review", name: "review", icon: "review" },
		{ href: "/studio/print", name: "print", icon: "print" },
	],
	[
		{ href: "/studio/history", name: "history", icon: "history" },
		{ href: "/studio/recipe", name: "character", icon: "character" },
		{ href: "/studio/settings", name: "settings", icon: "settings" },
	],
] as const satisfies readonly (readonly Section[])[];

export const STUDIO_SCRIPTS = [
	"/vendor/htmx.min.js",
	"/vendor/basecoat.min.js",
	"/vendor/basecoat-sidebar.min.js",
	"/vendor/basecoat-dropdown-menu.min.js",
	"/vendor/basecoat-popover.min.js",
	"/app/studio.js",
];

function Trial({ language }: { language: Language }) {
	return (
		<button
			class="badge bg-attention-soft text-attention"
			type="button"
			data-tooltip={t(language, "fakesNotice")}
			data-align="start"
			data-side="top"
			aria-label={`${t(language, "fakes")}. ${t(language, "fakesNotice")}`}
		>
			{t(language, "fakes")}
		</button>
	);
}

function Sidebar({ frame, at }: { frame: Frame; at: string }) {
	const { language, appName, toReview, fakes } = frame;
	return (
		<aside id="sidebar" class="sidebar print:hidden" data-side="left" data-initial-mobile-open="false">
			<nav aria-label={t(language, "studio")}>
				<header>
					<a class="flex items-center gap-2.5 rounded-md p-2 text-base font-semibold" href="/studio">
						<img class="size-7" src="/icon.svg" alt="" />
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
											{name === "review" && toReview > 0 && <span class="badge ms-auto">{toReview}</span>}
										</a>
									</li>
								))}
							</ul>
						</div>
					))}
				</section>
				<footer>
					{fakes && (
						<div class="px-2">
							<Trial language={language} />
						</div>
					)}
					<a class="btn" data-variant="outline" href="/live">
						<Icon name="live" />
						{t(language, "live")}
					</a>
				</footer>
			</nav>
		</aside>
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
	at: (typeof SECTIONS)[number][number]["href"];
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
					<a class="font-semibold" href="/studio">
						{appName}
					</a>
				</header>
				<main class="mx-auto w-full max-w-6xl px-4 pt-3 pb-12 md:px-8 md:pt-8">{children}</main>
			</div>
			<div id="problem" class="notice" role="alert" data-offline={t(language, "offline")} hidden />
			<div id="saved" class="notice" data-tone="good" role="status" hidden>
				{t(language, "saved")}
			</div>
		</Page>
	);
}

/** A mark to point at, or to tap, that explains what stands before it. */
export function Tip({ children }: { children: string }) {
	return (
		<button
			class="tip"
			type="button"
			data-tooltip={children}
			data-side="bottom"
			data-align="start"
			aria-label={children}
		>
			<Icon name="help" class="size-3.5" />
		</button>
	);
}

/** A page's title, the way back when it has one, and what the page does on its right. */
export function Heading({
	title,
	tip,
	back,
	children,
}: {
	title: string;
	tip?: string | undefined;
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
				<div class="flex items-center gap-2">
					<h1 class="text-2xl font-semibold tracking-tight">{title}</h1>
					{tip !== undefined && <Tip>{tip}</Tip>}
				</div>
				{children}
			</div>
		</div>
	);
}

/** A field under its label. */
export function Field({
	id,
	label,
	tip,
	children,
}: {
	id: string;
	label: string;
	tip?: string | undefined;
	children: Child;
}) {
	return (
		<div class="field gap-2">
			<div class="flex items-center gap-1.5">
				<label for={id} class="text-sm font-medium">
					{label}
				</label>
				{tip !== undefined && <Tip>{tip}</Tip>}
			</div>
			{children}
		</div>
	);
}

/** A checkbox before its words. */
export function Check({
	name,
	value = "1",
	checked = false,
	disabled = false,
	children,
}: {
	name: string;
	value?: string;
	checked?: boolean;
	disabled?: boolean;
	children: Child;
}) {
	return (
		<label class="flex w-fit items-center gap-2 text-sm">
			<input class="input" type="checkbox" name={name} value={value} checked={checked} disabled={disabled} />
			<span>{children}</span>
		</label>
	);
}

/** What few people need, closed until they ask. */
export function Fold({ title, open, children }: { title: string; open?: boolean; children: Child }) {
	return (
		<details class="fold" open={open}>
			<summary>
				<Icon name="chevron" />
				{title}
			</summary>
			<div>{children}</div>
		</details>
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
	language,
}: {
	name: string;
	label: string;
	required?: boolean;
	language: Language;
}) {
	return (
		<div class="file-pick">
			<label>
				<input class="sr-only" type="file" name={name} accept="image/*" data-shrink required={required} />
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

/**
 * Three ranges that move the square a card keeps of `target`, the id of its picture: the square's side, then where it
 * is, from one edge to the other. `cropped` is set by the page's script once one of them moved.
 */
export function CropFields({ target, shown, language }: { target: string; shown: Shown; language: Language }) {
	const { size } = shown.crop ?? { size: 1 };
	const side = Math.min(shown.width, shown.height);
	const place = (start: number, length: number) => {
		const free = length / side - size;
		return free > 0 ? start / free : 0.5;
	};
	const x = shown.crop === undefined ? 0.5 : place(shown.crop.x, shown.width);
	const y = shown.crop === undefined ? 0.5 : place(shown.crop.y, shown.height);
	const range = (name: string, label: Text, value: number, min: number) => (
		<label class="grid grid-cols-[6rem_1fr] items-center gap-2 text-sm">
			<span>{t(language, label)}</span>
			<input class="input" type="range" name={name} min={min} max="1" step="0.01" value={value} />
		</label>
	);
	return (
		<div class="grid gap-2" data-crop={target} data-width={shown.width} data-height={shown.height}>
			<input type="hidden" name="cropped" value="" />
			{range("size", "cropSize", size, CROP_MIN)}
			{range("x", "cropX", x, 0)}
			{range("y", "cropY", y, 0)}
		</div>
	);
}
