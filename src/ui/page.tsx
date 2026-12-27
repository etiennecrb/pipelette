import type { Child } from "hono/jsx";
import { assetVersion } from "../server/assets.ts";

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

const asset = (path: string) => `${path}?v=${assetVersion()}`;

/** What every page is drawn in: the head, with the app's own styles and `scripts`, and nothing from another site. */
export function Page({
	title,
	language,
	scripts = [],
	class: className,
	children,
}: {
	title: string;
	language: string;
	scripts?: string[];
	class?: string;
	children?: Child;
}) {
	return (
		<html lang={language}>
			<head>
				<meta charset="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
				<meta name="htmx-config" content={HTMX} />
				<title>{title}</title>
				<link rel="icon" href={asset("/icon.svg")} type="image/svg+xml" />
				<link rel="stylesheet" href={asset("/app.css")} />
				{scripts.map((script) => (
					<script src={asset(script)} defer />
				))}
			</head>
			<body class={className}>{children}</body>
		</html>
	);
}
