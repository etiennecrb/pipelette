// Whom of the family some words mean: "un câlin à Papi" by the name they have, and "ton grand frère" by what they are,
// since a brother may be called by a name of his own on the family's page.

import { plain } from "../shared/language.ts";
import type { Relative, Role } from "./recipes.ts";

/** What one says of someone, and what their name or their look then says. In both languages, without accents. */
const KIN: Record<Role, readonly { said: RegExp; are: RegExp }[]> = {
	adult: [
		{
			said: /(?<!\b(?:grand|beau)[ -])\b(?:papa|pere|dad|daddy|father)\b/,
			are: /\b(?:homme|papa|pere|man|dad|father)\b/,
		},
		{
			said: /(?<!\b(?:grand|belle)[ -])\b(?:maman|mere|mum|mom|mother)\b/,
			are: /\b(?:femme|maman|mere|woman|mum|mother)\b/,
		},
	],
	sibling: [
		{ said: /\b(?:frere|brother)\b/, are: /\b(?:garcon|frere|boy|brother)\b/ },
		{ said: /\b(?:soeur|sister)\b/, are: /\b(?:fille|soeur|girl|sister)\b/ },
		{ said: /\b(?:bebe|baby)\b/, are: /\b(?:bebe|baby)\b/ },
	],
};

/** Where `name` is said in a text in NFD: with its accents or without, and however its words are joined. */
function saidAs(name: string): RegExp {
	const mark = "\\p{M}*";
	const words = (plain(name).match(/[\p{L}\p{N}]+/gu) ?? []).map((word) =>
		[...word, ""].join(mark).replaceAll(`o${mark}e`, `(?:o${mark}e|œ)`),
	);
	// A name without a letter is said nowhere.
	return words.length === 0
		? /(?!)/gu
		: new RegExp(`(?<![\\p{L}\\p{N}{])${words.join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}\\p{M}}])`, "giu");
}

/** Names that are a colour, a flower or another thing too: "une robe rose" is of no one, and "Rose" is. */
const THINGS =
	/^(?:rose|rosie|violette?|olive|prune|cerise|marine?|ambre|amber|jade|perle|pearl|ruby|iris|lys|lily|daisy|poppy|marguerite|capucine|jasmine?|clementine|basile|pierre|ange|noel|aime|victoire|grace|hope|joy|faith|may|june|summer|autumn)$/;
const isMeant = (said: string, name: string) => !THINGS.test(plain(name)) || /^\p{Lu}/u.test(said);

/** Whether `text` says `name`. */
export const isNamed = (text: string, name: string): boolean =>
	[...text.normalize("NFD").matchAll(saidAs(name))].some(([said]) => isMeant(said, name));

/** `text` with `first` where `name` is said first, and `next` wherever it is said again. */
export function withoutName(text: string, name: string, first: string, next: string): string {
	let count = 0;
	const told = text.normalize("NFD").replaceAll(saidAs(name), (said) => {
		if (!isMeant(said, name)) {
			return said;
		}
		return count++ === 0 ? first : next;
	});
	return told.normalize("NFC");
}

/** The one of `people` that `words` mean, by name first. */
export function meantBy(words: string, role: Role, people: readonly Relative[]): Relative | undefined {
	const named = people.find(({ name }) => isNamed(words, name));
	if (named !== undefined) {
		return named;
	}
	const said = plain(words);
	for (const kin of KIN[role].filter((one) => one.said.test(said))) {
		const found = people.find(({ name, description }) => kin.are.test(plain(`${name} ${description}`)));
		if (found !== undefined) {
			return found;
		}
	}
	return undefined;
}
