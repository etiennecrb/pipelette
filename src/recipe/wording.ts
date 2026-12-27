// What a person reads and types is in their language. What a model is given was measured in English. So a text the app
// or the writer made has both: a person sees theirs, and one they leave as it is keeps the English it stands for. What
// they change is used as they typed it.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { appDir } from "../config.ts";
import type { Database } from "../db/database.ts";
import { type Text, t } from "../i18n.ts";
import type { Language } from "../shared/language.ts";
import { places, withPlace } from "./places.ts";
import { PLACEHOLDERS, relativeIn, withRelative } from "./prompt.ts";
import { type Character, currentRecipe, ROLES, recipes, type StarterConcept, starterRecipe } from "./recipes.ts";

const line = (text: string) => text.replaceAll(/\s+/g, " ").trim();

/** `scene` with nobody and no place chosen: a sentence says the same whoever is in it. */
const generic = (scene: string) => line(scene).replaceAll(/\{(adult|sibling|place)_\d+\}/gi, "{$1}");

type Wording = { text: string; shown: string };

/** The starter's texts in `language`, or none when it has only the English. */
function ofTheStarter(language: Language): Wording[] {
	const file = (name: string) => join(appDir, "starter", `${name}.${language}.json`);
	if (!existsSync(file("character"))) {
		return [];
	}
	const read = (name: string): unknown => JSON.parse(readFileSync(file(name), "utf8"));
	const { character, style } = starterRecipe();
	const theirs = read("character") as { character: Partial<Record<keyof Character, string>>; style: string };
	const words = Object.entries(theirs.character).map(([name, shown]) => ({
		text: String(character[name as keyof Character]),
		shown,
	}));
	const scenes = (read("concepts") as StarterConcept[]).flatMap(({ scene, shown, place, placeShown }) => [
		{ text: scene, shown },
		...(place === undefined || placeShown === undefined ? [] : [{ text: place, shown: placeShown }]),
	]);
	return [...words, { text: style, shown: theirs.style }, ...scenes];
}

const STARTER = new Map<Language, Wording[]>();

function starterWordings(language: Language): Wording[] {
	const known = STARTER.get(language) ?? ofTheStarter(language);
	STARTER.set(language, known);
	return known;
}

const alike = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();

/** Whether two scenes say the same, whoever is in them. */
export const sameScene = (one: string, other: string): boolean => alike(generic(one), generic(other));

/** Remembers what `text` is in `language`. */
export function keepWording(db: Database, language: Language, text: string, shown: string | undefined): void {
	if (shown === undefined || line(shown) === "") {
		return;
	}
	db.run(
		`INSERT INTO wordings (language, text, shown) VALUES (:language, :text, :shown)
		 ON CONFLICT (language, text) DO UPDATE SET shown = excluded.shown`,
		{ language, text: generic(text), shown: generic(shown) },
	);
}

/** `text` in `language`, when it is known there. */
export function wordingOf(db: Database, language: Language, text: string): string | undefined {
	const wanted = generic(text);
	return (
		db.get<Wording>(
			"SELECT text, shown FROM wordings WHERE language = :language AND text = :wanted COLLATE NOCASE LIMIT 1",
			{ language, wanted },
		) ?? starterWordings(language).find(({ text: known }) => alike(generic(known), wanted))
	)?.shown;
}

/** `text` for a person who reads `language`. One they typed themselves is as they typed it. */
export const shownIn = (db: Database, language: Language, text: string): string =>
	wordingOf(db, language, text) ?? text;

/** The text that what a person sent stands for: the one they were shown, or their own words once they changed it. */
export function keptFrom(db: Database, language: Language, shown: string): string {
	const wanted = generic(shown);
	const known =
		db.get<Wording>(
			`SELECT text, shown FROM wordings WHERE language = :language AND shown = :wanted COLLATE NOCASE
			 ORDER BY id DESC LIMIT 1`,
			{ language, wanted },
		) ?? starterWordings(language).find((one) => alike(generic(one.shown), wanted));
	return known?.text ?? line(shown);
}

/** The words that stand for what is described elsewhere, as a person writes them in a scene: "{haut}". */
const WORDS = {
	top: "wordTop",
	bottom: "wordBottom",
	shoes: "wordShoes",
	pyjamas: "wordPyjamas",
	coat: "wordCoat",
	hat: "wordHat",
	gloves: "wordGloves",
	sunsuit: "wordSunsuit",
	adult: "wordAdult",
	sibling: "wordSibling",
	place: "wordPlace",
} as const satisfies Record<string, Text>;

export const wordsToUse = (language: Language): string =>
	Object.values(WORDS)
		.map((word) => `{${t(language, word)}}`)
		.join(" ");

/** Whom or what a token such as `adult_2` names, even one the family has since removed. */
function nameOf(db: Database, kind: string, id: number): string | undefined {
	if (kind === "place") {
		return db.get<{ name: string }>("SELECT name FROM places WHERE id = :id", { id })?.name;
	}
	const role = ROLES.find((one) => one === kind);
	return role === undefined
		? undefined
		: recipes(db)
				.flatMap(({ character }) => character[`${role}s`])
				.find((one) => one.id === id)?.name;
}

/**
 * A scene for a person to read. `toChange` leaves out who the people are, since that is chosen beside it: a name they
 * then write in the scene is their choice.
 */
export function sceneShown(db: Database, language: Language, scene: string, toChange = false): string {
	const ids = new Map(
		[...scene.matchAll(/\{(adult|sibling|place)_(\d+)\}/gi)].map(([, kind = "", id]) => [
			kind.toLowerCase(),
			Number(id),
		]),
	);
	return shownIn(db, language, scene).replaceAll(/\{(\w+?)(?:_\d+)?\}/g, (whole, said: string) => {
		const kind = said.toLowerCase();
		const id = ids.get(kind);
		const name = id === undefined || (toChange && kind !== "place") ? undefined : nameOf(db, kind, id);
		if (name !== undefined) {
			return `{${name}}`;
		}
		if (!Object.hasOwn(WORDS, kind)) {
			return whole;
		}
		const word = t(language, WORDS[kind as keyof typeof WORDS]);
		return `{${kind === said ? word : word.charAt(0).toUpperCase() + word.slice(1)}}`;
	});
}

const escaped = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A scene a person sent, as the app keeps it: its words between braces made the app's own, and names understood. */
export function sceneTyped(db: Database, language: Language, typed: string): string {
	const character = currentRecipe(db)?.character;
	const people = ROLES.flatMap((role) =>
		(character?.[`${role}s`] ?? []).map(({ id, name }) => ({ role, name, token: `{${role}_${id}}` })),
	);
	const named = [...people, ...places(db).map(({ id, name }) => ({ name, token: `{place_${id}}` }))];
	const tokens = generic(typed).replaceAll(/\{([^{}]*)\}/g, (whole, said: string) => {
		const found = named.find(({ name }) => alike(name, said.trim()));
		if (found !== undefined) {
			return found.token;
		}
		const word = Object.entries(WORDS).find(([, text]) => alike(t(language, text), said.trim()))?.[0];
		if (word !== undefined) {
			return `{${/^\p{Lu}/u.test(said.trim()) ? word.charAt(0).toUpperCase() + word.slice(1) : word}}`;
		}
		return (PLACEHOLDERS as readonly string[]).includes(whole.toLowerCase()) ? whole : said;
	});
	const kept = keptFrom(db, language, tokens);
	if (!alike(kept, tokens)) {
		const placeId = /\{place_(\d+)\}/i.exec(tokens)?.[1];
		const there = placeId === undefined ? kept : withPlace(kept, Number(placeId));
		return ROLES.reduce((text, role) => {
			const id = relativeIn(role, tokens);
			return id === undefined ? text : withRelative(role, text, id);
		}, there);
	}
	// "Papa lit une histoire" is their father, without any braces.
	return ROLES.reduce((text, role) => {
		if (new RegExp(`\\{${role}`, "i").test(text)) {
			return text;
		}
		for (const { name, token } of people.filter((one) => one.role === role)) {
			const said = new RegExp(`(?<![\\p{L}\\p{N}{])${escaped(name)}(?![\\p{L}\\p{N}}])`, "iu");
			if (said.test(text)) {
				return text.replace(said, token);
			}
		}
		return text;
	}, tokens);
}
