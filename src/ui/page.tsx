import type { Child } from "hono/jsx";
import { type Text, t } from "../i18n.ts";
import { assetVersion } from "../server/assets.ts";
import type { Language } from "../shared/language.ts";

/** The studio's own ground, `--desk` in `styles/theme.css`: what a phone paints round the page. */
export const DESK = "#f1f4f6";
/** Where the app says what a phone needs to install it (`src/server/manifest.ts`). */
export const MANIFEST = "/manifest.webmanifest";
/** The two pages an icon may open on: that of the half of the app it was added from. */
export const STARTS = ["/studio", "/live"] as const;
export type StartsOn = (typeof STARTS)[number];

/** htmx never evaluates text as code, never adds a style of its own, and swaps only what this app answers. */
const HTMX = JSON.stringify({
	allowEval: false,
	allowScriptTags: false,
	includeIndicatorStyles: false,
	// Not `style`: the page's policy refuses one written in it, such as that of a field someone made larger.
	attributesToSettle: ["class", "width", "height"],
	historyCacheSize: 0,
	selfRequestsOnly: true,
});

/** The address of one of the app's own files, which changes when the file does. */
export const asset = (path: string): string => `${path}?v=${assetVersion()}`;

/**
 * What a script that listens finds on its part of the page: where the recorder is, and the texts of `names` in the
 * family's language, as it holds no words of its own. "micDenied" is `data-mic-denied`.
 */
export const listening = (names: readonly Text[], language: Language): Record<string, string> => ({
	"data-recorder": asset("/app/recorder.js"),
	"data-ear": "rest",
	...Object.fromEntries(
		names.map((name) => [
			`data-${name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
			t(language, name),
		]),
	),
});

/** What every page is drawn in: the head, with the app's own styles and `scripts`, and nothing from another site. */
export function Page({
	title,
	language,
	scripts = [],
	class: className,
	ground = DESK,
	startsOn = "/studio",
	children,
}: {
	title: string;
	language: string;
	scripts?: string[];
	class?: string;
	/** The colour behind the page, which a phone carries on round its own clock and battery. */
	ground?: string;
	/** What the icon opens that one adds to a home screen from this page. */
	startsOn?: StartsOn;
	children?: Child;
}) {
	return (
		<html lang={language}>
			<head>
				<meta charset="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
				<meta name="theme-color" content={ground} />
				<meta name="htmx-config" content={HTMX} />
				<title>{title}</title>
				<link rel="icon" href={asset("/icon.svg")} type="image/svg+xml" />
				<link rel="apple-touch-icon" href={asset("/icons/whole-180.png")} />
				{/* Asked for with the person's own sign-in: like any page, it is for the family alone. */}
				<link rel="manifest" href={`${MANIFEST}?start=${startsOn}`} crossorigin="use-credentials" />
				<link rel="stylesheet" href={asset("/app.css")} />
				{/* The app's own are modules: what one of them names, another does not see. */}
				{scripts.map((script) =>
					script.startsWith("/app/") ? (
						<script type="module" src={asset(script)} />
					) : (
						<script src={asset(script)} defer />
					),
				)}
			</head>
			<body class={className}>
				<div class="top-edge" aria-hidden="true" />
				{children}
			</body>
		</html>
	);
}
