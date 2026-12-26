import type { Child } from "hono/jsx";

/** What every page is drawn in: the head, with the app's own styles and scripts, and nothing from another site. */
export function Page({
	title,
	language,
	assetVersion,
	children,
}: {
	title: string;
	language: string;
	assetVersion: string;
	children?: Child;
}) {
	return (
		<html lang={language}>
			<head>
				<meta charset="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
				<title>{title}</title>
				<link rel="icon" href={`/icon.svg?v=${assetVersion}`} type="image/svg+xml" />
				<link rel="stylesheet" href={`/app.css?v=${assetVersion}`} />
			</head>
			<body>{children}</body>
		</html>
	);
}
