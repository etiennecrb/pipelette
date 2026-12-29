// What a person reads and types is in their language. What a model is given was measured in English. So a text the app
// or the writer made has both: a person sees theirs, and one they leave as it is keeps the English it stands for. What
// they change is used as they typed it.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { appDir } from "../config.ts";
import type { Database } from "../db/database.ts";
import { type Text, t } from "../i18n.ts";
import { LANGUAGES, type Language, onOneLine } from "../shared/language.ts";
import { isNamed, withoutName } from "./kin.ts";
import {
	type Character,
	currentRecipe,
	type Recipe,
	ROLES,
	recipes,
	type StarterConcept,
	starterFamily,
	starterRecipe,
} from "./recipes.ts";

/** `scene` with nobody and no place chosen: a sentence says the same whoever is in it. */
const generic = (scene: string) => onOneLine(scene).replaceAll(/\{(adult|sibling|place)_\d+\}/gi, "{$1}");

/** A text for the models, and what it is in the language of whoever reads it. */
export type Wording = { text: string; shown: string };

/** The starter's texts in `language`, or none when it has only the English. */
function ofTheStarter(language: Language): Wording[] {
	const file = (name: string) => join(appDir, "starter", `${name}.${language}.json`);
	if (!existsSync(file("character"))) {
		return [];
	}
	const read = (name: string): unknown => JSON.parse(readFileSync(file(name), "utf8"));
	const { character, style, formerStyles } = starterRecipe();
	const theirs = read("character") as {
		character: Partial<Record<keyof Character, string>>;
		style: string;
		formerStyles: string[];
	};
	const words = Object.entries(theirs.character).map(([name, shown]) => ({
		text: String(character[name as keyof Character]),
		shown,
	}));
	const concepts = read("concepts") as StarterConcept[];
	const said = [...concepts, ...concepts.flatMap(({ former = [] }) => former)];
	const scenes = said.flatMap(({ scene, shown, place, placeShown }) => [
		{ text: scene, shown },
		...(place === undefined || placeShown === undefined ? [] : [{ text: place, shown: placeShown }]),
	]);
	const family = starterFamily(language).map(({ id, description }) => ({
		text: starterFamily("en").find((one) => one.id === id)?.description ?? description,
		shown: description,
	}));
	// A bank, or a picture to change, may still have a style the app had before.
	const former = formerStyles.map((text, index) => ({ text, shown: theirs.formerStyles[index] ?? text }));
	return [...words, { text: style, shown: theirs.style }, ...former, ...family, ...scenes];
}

/** Texts by what they say in English, and by what they say to a person. */
type Index = Record<keyof Wording, Map<string, Wording>>;
const keyOf = (text: string) => generic(text).toLowerCase();

const STARTER = new Map<Language, Index>();

function starterWordings(language: Language): Index {
	const known = STARTER.get(language);
	if (known !== undefined) {
		return known;
	}
	// The first of two that say the same is the one that counts.
	const texts = ofTheStarter(language).toReversed();
	const by = (side: keyof Wording) => new Map(texts.map((one) => [keyOf(one[side]), one]));
	const index = { text: by("text"), shown: by("shown") };
	STARTER.set(language, index);
	return index;
}

/** Remembers what `text` is in `language`. */
export function keepWording(db: Database, language: Language, text: string, shown: string | undefined): void {
	if (shown === undefined || onOneLine(shown) === "") {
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
		) ?? starterWordings(language).text.get(keyOf(text))
	)?.shown;
}

/** `scene` with one more sentence, in both languages when it has both. */
export function withSentence(db: Database, language: Language, scene: string, more: Wording): string {
	const text = `${scene} ${more.text}`;
	const shown = wordingOf(db, language, scene);
	keepWording(db, language, text, shown === undefined ? undefined : `${shown} ${more.shown}`);
	return text;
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
		) ?? starterWordings(language).shown.get(keyOf(shown));
	return known?.text ?? onOneLine(shown);
}

/** The English that a text the app or the writer made stands for, in either of its languages, when it is one. */
export function fromWording(db: Database, typed: string): string | undefined {
	const wanted = generic(typed);
	const key = keyOf(typed);
	const made = LANGUAGES.map(starterWordings).map(({ text, shown }) => text.get(key) ?? shown.get(key));
	return (
		db.get<Wording>(
			`SELECT text, shown FROM wordings WHERE text = :wanted COLLATE NOCASE OR shown = :wanted COLLATE NOCASE
			 ORDER BY text = :wanted COLLATE NOCASE DESC, id DESC LIMIT 1`,
			{ wanted },
		) ?? made.find((one) => one !== undefined)
	)?.text;
}

/** The words that stand for what is described elsewhere, and that a person may write between braces: "{haut}". */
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

/** Whom or what a token such as `adult_2` names, even one the family has since removed. */
function nameOf(db: Database, kind: string, id: number): string | undefined {
	if (kind === "place") {
		return db.get<{ name: string }>("SELECT name FROM places WHERE id = :id", { id })?.name;
	}
	const role = ROLES.find((one) => one === kind);
	if (role === undefined) {
		return undefined;
	}
	const named = (all: readonly Recipe[]) =>
		all.flatMap(({ character }) => character[`${role}s`]).find((one) => one.id === id)?.name;
	const now = currentRecipe(db);
	// Only someone who left the family is looked for in every version there was.
	return (now === undefined ? undefined : named([now])) ?? named(recipes(db));
}

/** A scene for a person to read: in their language, with their own clothes, people and places in it, and no brace. */
export function sceneRead(db: Database, language: Language, scene: string): string {
	const character = currentRecipe(db)?.character ?? starterRecipe().character;
	const names = new Map<string, string>();
	for (const [, kind = "", id] of scene.matchAll(/\{(adult|sibling|place)_(\d+)\}/gi)) {
		names.set(kind.toLowerCase(), nameOf(db, kind.toLowerCase(), Number(id)) ?? "");
	}
	const { top, bottom, shoes, pyjamas, coat, hat, gloves } = character;
	const clothes: Record<string, string> = { top, bottom, shoes, pyjamas, coat, hat, gloves };
	const shown = wordingOf(db, language, scene);
	// A translation keeps "{their}" at times, before clothes that need no such word in another language than English.
	const words = language === "en" ? shown : shown?.replaceAll(/\{their\} /gi, "");
	return (words ?? scene).replaceAll(/\{(\w+?)(?:_\d+)?\}/g, (_, said: string) => {
		const kind = said.toLowerCase();
		const piece = Object.hasOwn(clothes, kind) ? clothes[kind] : undefined;
		const word = Object.hasOwn(WORDS, kind) ? t(language, WORDS[kind as keyof typeof WORDS]) : kind;
		const text = piece === undefined ? names.get(kind) || word : shownIn(db, language, piece);
		return kind === said ? text : text.charAt(0).toUpperCase() + text.slice(1);
	});
}

/**
 * A picture a person describes, or a change they ask for, in their own words. The people they name become the app's own
 * words for them, one of each role, or else what they look like: no name leaves the app. `drawn` is the family a picture
 * to change was drawn with: only who was there then has a word for them, and looks as they did.
 */
export function askedOf(db: Database, typed: string, drawn?: Character): string {
	const now = currentRecipe(db)?.character;
	return ROLES.reduce(
		(asked, role) => {
			const today = now?.[`${role}s`] ?? [];
			const then = drawn?.[`${role}s`] ?? today;
			const main = [...then, ...today].find(
				({ id, name }) => then.some((one) => one.id === id) && isNamed(asked, name),
			);
			return [...then, ...today].reduce((text, { id, name, description }) => {
				const looks = `(${then.find((one) => one.id === id)?.description ?? description})`;
				return withoutName(text, name, id === main?.id ? `{${role}_${id}}` : looks, looks);
			}, asked);
		},
		onOneLine(typed).replaceAll(/[{}]/g, ""),
	);
}

/**
 * What someone said, with a word of the app's own for each name of the family, and the way back: a model that only sorts
 * their words does it without the names.
 */
export function withoutNames(db: Database, said: string): { text: string; named: (told: string) => string } {
	const character = currentRecipe(db)?.character;
	const people = ROLES.flatMap((role) =>
		(character?.[`${role}s`] ?? []).map(({ id, name }) => ({ word: `${role}_${id}`, name })),
	);
	return {
		text: people.reduce(
			(text, { word, name }) => withoutName(text, name, `{${word}}`, `{${word}}`),
			onOneLine(said).replaceAll(/[{}]/g, ""),
		),
		named: (told) =>
			told
				.replaceAll(
					/\{(\w+)\}/g,
					(_, word: string) => people.find((one) => one.word === word.toLowerCase())?.name ?? word,
				)
				.replaceAll(/[{}]/g, ""),
	};
}
