// The languages the live display understands, each a module of its own.

import { french } from "./french.ts";
import type { SpeechRules } from "./language.ts";

const RULES = { fr: french } satisfies Record<string, SpeechRules>;

export type SpokenLanguage = keyof typeof RULES;
export const SPOKEN_LANGUAGES = Object.keys(RULES) as SpokenLanguage[];

/** Each spoken language's name in English, as a request to a model names it. */
export const SPOKEN_LANGUAGE_NAMES: Record<SpokenLanguage, string> = { fr: "French" };

export function isSpokenLanguage(value: unknown): value is SpokenLanguage {
	return typeof value === "string" && Object.hasOwn(RULES, value);
}

export function speech(language: SpokenLanguage): SpeechRules {
	return RULES[language];
}

/** What two spellings of one alias share, or an empty text when nothing of it is a word. */
export function compared(alias: string, language: SpokenLanguage): string {
	return speech(language)
		.words(alias)
		.map((word) => word.form)
		.join(" ");
}

/** What two names of one thing share: `compared`, without the article a name starts with. */
export function comparedName(name: string, language: SpokenLanguage): string {
	const { words, articles } = speech(language);
	const [first, ...rest] = words(name).map(({ form }) => form);
	return (rest.length > 0 && articles.has(first ?? "") ? rest : [first, ...rest]).join(" ");
}

/** Whether another name is one of the thing called `name`. */
export function isCalled(name: string, language: SpokenLanguage): (other: string) => boolean {
	const normal = comparedName(name, language);
	return (other) => comparedName(other, language) === normal;
}
