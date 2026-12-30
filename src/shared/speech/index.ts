// The languages the live display understands, each a module of its own.

import { plain } from "../language.ts";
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

/** The letters of a word as one types them: no accent, and no letter that is two. */
const typedAs = (said: string) => plain(said).replaceAll("æ", "ae");

/**
 * What finds the texts one looks for as one types: one of them has all the words that were `typed`, in any order, and the
 * start of each is enough. "Dent bross" finds "se brosser les dents", and "tele" finds "la télé". An article says nothing
 * beside another word: "la gare" finds "une gare".
 */
export function finder(typed: string, language: SpokenLanguage): (texts: readonly string[]) => boolean {
	const { words, articles } = speech(language);
	const all = words(typed);
	const telling = all.filter(({ form }) => !articles.has(form));
	const starts = (telling.length > 0 ? telling : all).map(({ said }) => typedAs(said));
	if (starts.length === 0) {
		return () => typed.trim() === "";
	}
	return (texts) =>
		texts.some((text) => {
			const said = words(text).map((word) => typedAs(word.said));
			return starts.every((start) => said.some((word) => word.startsWith(start)));
		});
}

/** Whether another name is one of the thing called `name`. */
export function isCalled(name: string, language: SpokenLanguage): (other: string) => boolean {
	const normal = comparedName(name, language);
	return (other) => comparedName(other, language) === normal;
}
