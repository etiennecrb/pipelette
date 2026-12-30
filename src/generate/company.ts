// Whom of the family a picture shows with the child, and where it happens: what a person chose, what the words name, and
// whose turn it is. The studio offers what may be chosen, and the harness puts it in the scenes, by the same rules.

import type { Database } from "../db/database.ts";
import type { Text } from "../i18n.ts";
import { isAboutSwimming, neverWithAChild, takesClothesOff } from "../recipe/decency.ts";
import { meantBy } from "../recipe/kin.ts";
import { hasPlace, keepPlace, knownPlace, knownPlaces, type Place, withPlace } from "../recipe/places.ts";
import { type Cast, relativesIn, type Scene, withCast, withRelatives } from "../recipe/prompt.ts";
import { currentRecipe, ROLES, type Role } from "../recipe/recipes.ts";
import { askedOf, type Wording, withSentence } from "../recipe/wording.ts";
import { comparedName, isCalled, type SpokenLanguage } from "../shared/speech/index.ts";
import type { Company } from "./batches.ts";
import { placeOfScene } from "./likeness.ts";

/** The people of the family who must be in a picture, by their numbers in the recipe. */
export type People = { [role in Role]: readonly number[] };
export const NOBODY: People = { adult: [], sibling: [] };

/** Who is beside the child, in a scene that has nobody there. */
const BESIDE: Record<Role, Wording> = {
	adult: {
		text: "{Adult} is right beside the child and smiles.",
		shown: "{Adult} est juste à côté de l’enfant et sourit.",
	},
	sibling: {
		text: "{Sibling} is right beside the child and does the same.",
		shown: "{Sibling} est juste à côté de l’enfant et fait la même chose.",
	},
};
/** The family's own place, in a scene that describes another in full. */
export const OWN_PLACE: Wording = {
	text: "The place is {place}, wherever the words before differ.",
	shown: "Le lieu est {place}, quoi que disent les mots d’avant.",
};

const isBare = ({ name, description }: Place) => neverWithAChild(`${name}, ${description}`);

/** Why a picture of `label` with `people` in it is never drawn in `place`, or `undefined` when it may be. */
export function refusedIn(place: Place, label: string, people: People): Text | undefined {
	if (isBare(place) && !neverWithAChild(label)) {
		return "placeWithoutChild";
	}
	const isWithOthers = ROLES.some((role) => people[role].length > 0);
	return isWithOthers && isAboutSwimming(`${place.name}, ${place.description}`) ? "placeWithoutOthers" : undefined;
}

/** Who and where there is to choose from, for one card. */
export type Choices = {
	/** `named`: the words of the card name them, so that they are there whatever one ticks. */
	people: readonly { role: Role; id: number; name: string; named: boolean }[];
	/** The places, by their names. */
	places: readonly string[];
	/** What is chosen already. */
	chosen: Company;
};

/**
 * Whom and where the picture of a card may show: nothing that is refused whatever one says. What there is to choose from
 * is read once, for a whole list of cards.
 */
export function choicesFrom(
	db: Database,
	language: SpokenLanguage,
): (asked: { label: string; wish?: string | undefined; company?: Company }) => Choices {
	const character = currentRecipe(db)?.character;
	const called = (name: string) => comparedName(name, language);
	const known = knownPlaces(db, language).map((place) => ({
		name: place.name,
		normal: called(place.name),
		bare: isBare(place),
	}));
	return ({ label, wish = "", company = {} }) => {
		const [said, asked] = [askedOf(db, label), askedOf(db, wish)];
		// Even with everyone else ticked: of two brothers, neither is for sure "ton grand frère".
		const isNamed = (role: Role, id: number) => {
			const others = (character?.[`${role}s`] ?? []).flatMap((one) => (one.id === id ? [] : one.id));
			return whoIn(db, role, said, whoIn(db, role, asked, others)).includes(id) && !company[role]?.includes(id);
		};
		const [normal, bare] = [called(label), neverWithAChild(label)];
		return {
			// At the water the child is alone, and in a bath there is nobody.
			people: takesClothesOff(label)
				? []
				: ROLES.flatMap((role) =>
						(character?.[`${role}s`] ?? []).map(({ id, name }) => ({ role, id, name, named: isNamed(role, id) })),
					),
			// The picture of a place is of that place, a bath is in a place that has one, and nothing else is.
			places: known.some((place) => place.normal === normal)
				? []
				: known.filter((place) => place.bare === bare).map(({ name }) => name),
			chosen: company,
		};
	};
}

/** The place a person chose, unless they renamed it or took it away since. */
export const placeOf = (db: Database, language: SpokenLanguage, { place }: Company): Place | undefined =>
	place === undefined ? undefined : knownPlace(db, language, place);

/** `scene` in `place`, which is said after a scene that is nowhere, or that describes another in full. */
export function inPlace(db: Database, language: SpokenLanguage, scene: string, place: Place): string {
	const whole = hasPlace(scene) ? scene : withSentence(db, language, scene, OWN_PLACE);
	return withPlace(whole, keepPlace(db, language, place));
}

/**
 * Whom of the family some words name, then whom they only mean, such as "ton grand frère", and then those `chosen`, who
 * may be whom the words mean. The words are those of `askedOf`, which has a word of its own for each name.
 */
export function whoIn(db: Database, role: Role, words: string, chosen: readonly number[] = []): number[] {
	const people = currentRecipe(db)?.character[`${role}s`] ?? [];
	const named = relativesIn(role, words);
	const meant = meantBy(words, role, people, [...named, ...chosen]).map(({ id }) => id);
	const theirs = [...new Set([...named, ...meant, ...chosen])];
	return theirs.flatMap((id) => people.find((one) => one.id === id)?.id ?? []);
}

/** The same, for everyone of the family. */
const everyoneIn = (db: Database, words: string, { adult, sibling }: Company): People => ({
	adult: whoIn(db, "adult", words, adult),
	sibling: whoIn(db, "sibling", words, sibling),
});

/** `company`, with whom of the family a picture they describe names. */
export const companyNamed = (db: Database, asked = "", company: Company = {}): Company => ({
	...company,
	...everyoneIn(db, asked, company),
});

/** Who must be in a picture of `label`. There is nobody at the water, where only the character is. */
export const peopleFor = (db: Database, label: string, company: Company): People =>
	takesClothesOff(label) ? NOBODY : everyoneIn(db, askedOf(db, label), company);

/** Whether a scene that is there already has everyone asked for, and no one more, in the place asked for. */
export function suits(
	db: Database,
	language: SpokenLanguage,
	{ text }: Scene,
	{ people, place }: { people: People; place: Place | undefined },
): boolean {
	const isTheirs = (role: Role) => people[role].length === 0 || relativesIn(role, text).length === people[role].length;
	const there = placeOfScene(db, text, language);
	const isThere = place === undefined || (there !== undefined && isCalled(there.name, language)(place.name));
	return ROLES.every(isTheirs) && isThere;
}

/** Whether a person chose who is with the child in a picture of `label`: a scene without the child has nowhere for them. */
export const isPeopled = (label: string, company: Company): boolean =>
	!takesClothesOff(label) && ROLES.some((role) => (company[role] ?? []).length > 0);

/** The text of `scene` with everyone who was asked for, whom a scene written for them may still have left out. */
export function joined(db: Database, language: SpokenLanguage, { text, withCharacter }: Scene, people: People): string {
	const missing = ROLES.flatMap((role) =>
		people[role].filter((id) => !relativesIn(role, text).includes(id)).map((id) => ({ role, id })),
	);
	return (withCharacter ? missing : []).reduce((scene, { role, id }) => {
		const { text: said, shown } = BESIDE[role];
		const theirs = { text: withRelatives(role, said, [id]), shown: withRelatives(role, shown, [id]) };
		return withSentence(db, language, scene, theirs);
	}, text);
}

/** A scene that is there already, for a picture of `label` with others in it than it was written for, or in another place. */
export function staged(
	db: Database,
	language: SpokenLanguage,
	label: string,
	scene: Scene,
	{ people, place }: { people: People; place: Place | undefined },
): Scene {
	const there = place === undefined ? scene.text : inPlace(db, language, scene.text, place);
	const text = accompanied(db, there, label, people);
	return { ...scene, text: joined(db, language, { ...scene, text }, people) };
}

/** What the writer wrote for a picture of `label`, with the family's own people in it. */
export function companied(
	db: Database,
	language: SpokenLanguage,
	label: string,
	{ text, withCharacter }: Scene,
	company: Company,
): string {
	const people = peopleFor(db, label, company);
	return joined(db, language, { text: accompanied(db, withCast(text, people), label, people), withCharacter }, people);
}

/**
 * `text` with the people of the family it needs. Each is one who was asked for, or who is there already, or whom the
 * words name, or else the next in turn, so that a family sees each of its own: the count of scenes gives whose turn it
 * is. Nobody is left without a look, or the model would invent one.
 */
export function accompanied(
	db: Database,
	text: string,
	label: string,
	asked: Cast,
	character = currentRecipe(db)?.character,
): string {
	const count = db.get<{ count: number }>("SELECT count(*) AS count FROM scenes")?.count ?? 0;
	const words = askedOf(db, label);
	return ROLES.reduce((scene, role) => {
		const ids = (character?.[`${role}s`] ?? []).map(({ id }) => id);
		const next = count % Math.max(ids.length, 1);
		const wanted = asked[role].flatMap((id) => ids.find((one) => one === id) ?? []);
		const others = [...whoIn(db, role, words), ...ids.slice(next), ...ids.slice(0, next)];
		return withRelatives(role, scene, [...wanted, ...others], wanted.length > 0 ? wanted : ids);
	}, text);
}
