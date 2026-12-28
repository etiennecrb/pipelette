// Speaking in the place of typing: what is in reach of a field to be filled that way. The microphone, and what it shows
// meanwhile, are the script's (`public/app/dictate.js`), which holds no words of its own.

import type { Child } from "hono/jsx";
import { type Text, t } from "../../i18n.ts";
import type { Language } from "../../shared/language.ts";
import { Icon, type IconName } from "../icons.tsx";
import { listening } from "../page.tsx";

export const SPEAK_SCRIPT = "/app/dictate.js";

const SAID = ["micDenied", "micMissing", "micInsecure", "speakNothing", "offline"] as const satisfies readonly Text[];

/** What the place whose field one speaks for carries. */
export const speakable = (language: Language): Record<string, string> => ({
	...listening(SAID, language),
	"data-speaks": "true",
});

/** Opens the microphone, and closes it: what it says is what a press does at that moment. `big`: under the thumb. */
export function SpeakButton({ big = false, language }: { big?: boolean; language: Language }) {
	const icon = (name: IconName) => <Icon name={name} class={big ? "size-24" : "size-5"} />;
	return (
		<button class={big ? "speak-big" : "speak"} type="button" data-speak>
			<span data-while="rest">
				{icon("talk")}
				{t(language, "speak")}
			</span>
			<span data-while="opening">
				{icon("close")}
				{t(language, "cancel")}
			</span>
			<span data-while="listening">
				{icon("stop")}
				{t(language, "selectDone")}
			</span>
			<span data-while="writing">
				<i class="spinner" />
				{t(language, "speakWriting")}
			</span>
		</button>
	);
}

/** A field, with the button that fills it with what one says, when something can write that down. */
export function SaidField({ speaks, language, children }: { speaks: boolean; language: Language; children: Child }) {
	return (
		<div class="said-field" {...(speaks ? speakable(language) : {})}>
			{children}
			{speaks && <SpeakButton language={language} />}
		</div>
	);
}
