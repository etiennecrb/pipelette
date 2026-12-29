// Several things to tick at once: each of them, and the button that ticks them all (`studio.js`).

import type { Child } from "hono/jsx";
import { t } from "../../i18n.ts";
import type { Language } from "../../shared/language.ts";

/** One of several to tick, the whole of it: `children` is its picture. */
export function PickTile({
	name,
	value,
	label,
	checked = false,
	disabled = false,
	children,
}: {
	name: string;
	value: string | number;
	label: string;
	checked?: boolean;
	disabled?: boolean;
	children: Child;
}) {
	return (
		<label class="tile tile-pick">
			<input
				class="input absolute start-2 top-2 z-10 size-6 border-2 border-muted-foreground checked:border-primary"
				type="checkbox"
				name={name}
				value={value}
				checked={checked}
				disabled={disabled}
			/>
			{children}
			<span class="tile-word">{label}</span>
		</label>
	);
}

/** Ticks everything in its form, or in its group, or nothing: it says which. */
export function TickAll({
	language,
	...look
}: {
	language: Language;
	class: string;
	"data-variant": string;
	"data-size"?: string;
}) {
	return (
		<button type="button" data-tick-all={t(language, "tickAll")} data-tick-none={t(language, "tickNone")} {...look}>
			{t(language, "tickAll")}
		</button>
	);
}
