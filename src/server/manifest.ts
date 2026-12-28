// What a phone reads to install the app on its home screen: its name, which the family chose, its icons, and what a
// long press on the icon offers. There is no service worker: every picture is at home, so nothing works without it.
//
// The scope is the whole app, whatever page the icon opens on: a page out of it would open in a browser over the app.

import { t } from "../i18n.ts";
import type { Language } from "../shared/language.ts";
import { DESK, type StartsOn } from "../ui/page.tsx";
import { assetVersion } from "./assets.ts";

export function manifestOf(appName: string, language: Language, start: StartsOn): Record<string, unknown> {
	const icon = (name: string, size: number, purpose: "any" | "maskable") => ({
		src: `/icons/${name}-${size}.png?v=${assetVersion()}`,
		sizes: `${size}x${size}`,
		type: "image/png",
		purpose,
	});
	const places = [
		{ name: t(language, "bank"), url: "/studio" },
		{ name: t(language, "live"), url: "/live" },
		{ name: t(language, "newPicture"), url: "/studio/new" },
	];
	return {
		name: appName,
		short_name: appName,
		lang: language,
		start_url: start,
		scope: "/",
		display: "standalone",
		background_color: DESK,
		theme_color: DESK,
		icons: [icon("app", 192, "any"), icon("app", 512, "any"), icon("whole", 512, "maskable")],
		shortcuts: places.filter(({ url }) => url !== start),
	};
}
