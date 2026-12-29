// Whom of the family some words mean: "un câlin à Papi" by the name they have, and "ton grand frère" by what they are,
// since a brother may be called by a name of his own on the family's page.

import { plain } from "../shared/language.ts";
import type { Relative, Role } from "./recipes.ts";

/** What one says of someone, or of `all` such people, and what their name or their look then says. */
type Kin = { said: RegExp; all?: RegExp; are: RegExp };
/** In both languages, without accents. */
const KIN: Record<Role, readonly Kin[]> = {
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
		{ said: /\b(?:frere|brother)\b/, all: /\b(?:freres|brothers)\b/, are: /\b(?:garcon|frere|boy|brother)\b/ },
		{ said: /\b(?:soeur|sister)\b/, all: /\b(?:soeurs|sisters)\b/, are: /\b(?:fille|soeur|girl|sister)\b/ },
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

const isNamed = (text: string, name: string): boolean =>
	[...text.normalize("NFD").matchAll(saidAs(name))].some(([said]) => isMeant(said, name));

/** `text` with the `word` of each of `people` wherever it says their name. Who is called "Mamie Lou" is not "Mamie". */
export const withoutNamesOf = (text: string, people: readonly { name: string; word: string }[]): string =>
	people
		.toSorted((one, other) => other.name.length - one.name.length)
		.reduce(
			(told, { name, word }) =>
				told.normalize("NFD").replaceAll(saidAs(name), (said) => (isMeant(said, name) ? word : said)),
			text,
		)
		.normalize("NFC");

/** Those of `people` whom `words` mean, by name first. Of two brothers, "ton grand frère" is one who is `there` already. */
export function meantBy(
	words: string,
	role: Role,
	people: readonly Relative[],
	there: readonly (number | undefined)[] = [],
): Relative[] {
	const named = people.filter(({ name }) => isNamed(words, name));
	if (named.length > 0) {
		return named;
	}
	const said = plain(words);
	const kin = KIN[role].flatMap((one) => {
		const found = people.filter(({ name, description }) => one.are.test(plain(`${name} ${description}`)));
		if (one.all?.test(said)) {
			return found;
		}
		return one.said.test(said) ? (found.find(({ id }) => there.includes(id)) ?? found[0] ?? []) : [];
	});
	return [...new Set(kin)];
}
