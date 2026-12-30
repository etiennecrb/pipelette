// What opens over a page, of the studio as of the live display, starts alike: `public/app/dialog.js` relies on it.

import type { Child } from "hono/jsx";
import { t } from "../i18n.ts";
import type { Language } from "../shared/language.ts";
import { Icon } from "./icons.tsx";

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
