// The field one looks for a card with, in the bank as on the live display.

import { t } from "../i18n.ts";
import type { Language } from "../shared/language.ts";
import { Icon } from "./icons.tsx";

/** What is in a form of the class `search`. `public/app/clear.js` empties it. */
export function SearchField({
	placeholder,
	language,
	...attributes
}: {
	placeholder: string;
	language: Language;
	[attribute: string]: string;
}) {
	return (
		<>
			<Icon name="search" class="size-5.5" />
			<input
				type="search"
				name="q"
				placeholder={placeholder}
				aria-label={t(language, "searchCard")}
				enterkeyhint="search"
				autocomplete="off"
				{...attributes}
			/>
			<button type="button" aria-label={t(language, "searchClear")} data-clear>
				<Icon name="close" class="size-5" />
			</button>
		</>
	);
}
