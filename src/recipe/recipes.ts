// The recipe: the character, the style, the rules and the reference picture that keep a bank's pictures alike. Each
// change makes the next version, and nothing changes one: a card says which version it was made with.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Kind } from "../bank/bank.ts";
import { type Crop, isKind } from "../bank/bank.ts";
import type { Bytes } from "../bank/pictures.ts";
import { keepPicture } from "../bank/pictures.ts";
import { Refused } from "../bank/refused.ts";
import { appDir } from "../config.ts";
import type { Database } from "../db/database.ts";
import type { SpokenLanguage } from "../shared/speech/index.ts";
import { isAboutSwimming, neverWithAChild, SUIT_COLOURS, type SuitColour } from "./decency.ts";

export const PRONOUNS = ["she", "he", "they"] as const;
export type Pronoun = (typeof PRONOUNS)[number];
/**
 * Who the pictures show. The starter is in English, as the prompts are, and a family writes its own in its language. Always dressed, so each piece of clothing has its own field,
 * and always the same way: whatever a scene needs them in is chosen here once, and no scene names its own. In the
 * starter each colour stands for one idea, such as purple for the night, and pink for the cold on the hat and the gloves.
 */
export type Character = {
	description: string;
	pronoun: Pronoun;
	top: string;
	bottom: string;
	shoes: string;
	pyjamas: string;
	coat: string;
	hat: string;
	gloves: string;
	/** Its colour alone: `decency.ts` has its cut. */
	swimsuit: SuitColour;
	/** Who may be with the child: whoever the family says it is made of. None until it has said so. */
	adults: Relative[];
	/** The other children of the family, if any. They are only in a picture that is about them too. */
	siblings: Relative[];
};

/**
 * Someone of the family, who looks the same in every picture: `description` is in any language, clothes included. The
 * name is the family's own word: it only chooses who is there, and is not sent. A scene has the number, which stays.
 */
export type Relative = { id: number; name: string; description: string };
export const ROLES = ["adult", "sibling"] as const;
export type Role = (typeof ROLES)[number];

export type Recipe = {
	version: number;
	character: Character;
	style: string;
	rules: string;
	referenceId: number;
	createdBy: string;
	createdAt: string;
};

/** What every prompt with the character asks for. A version keeps the rules it was made with. */
export const RULES = [
	"The child is the main subject and is large in the frame.",
	"The child's face and every body part that does the action are fully visible, unless the scene shows the child from behind.",
	"The action is obvious at a glance.",
	"Show only the objects the action needs, used as in real life.",
	"The child has exactly two arms and two hands.",
	"The child is fully dressed.",
].join("\n");

export const FIELD_MAX = 300;
export const STYLE_MAX = 600;
export const RELATIVES_MAX = 8;
export const RELATIVE_NAME_MAX = 40;

type Row = Omit<Recipe, "character"> & { character: string };
const SELECT = `SELECT version, character, style, rules, reference_id AS referenceId, created_by AS createdBy,
	created_at AS createdAt FROM recipes`;
const recipe = (row: Row): Recipe => ({ ...row, character: storedCharacter(row.character) });

/** The recipe new pictures are made with, or `undefined` before the first is chosen. */
export function currentRecipe(db: Database): Recipe | undefined {
	const row = db.get<Row>(`${SELECT} ORDER BY version DESC LIMIT 1`);
	return row === undefined ? undefined : recipe(row);
}

export function recipeVersion(db: Database, version: number): Recipe | undefined {
	const row = db.get<Row>(`${SELECT} WHERE version = :version`, { version });
	return row === undefined ? undefined : recipe(row);
}

export function recipes(db: Database): Recipe[] {
	return db.all<Row>(`${SELECT} ORDER BY version DESC`).map(recipe);
}

/** `given` with each text on one line, or a refusal: of no adult at all, or of anyone without a name or a look. */
export function relativesOf(role: Role, given: readonly Relative[]): Relative[] {
	const line = (text: string) => text.replaceAll(/\s+/g, " ").trim();
	const kept = given.map(({ id, name, description }) => ({ id, name: line(name), description: line(description) }));
	const said = kept.every(
		({ name, description }) =>
			name !== "" && name.length <= RELATIVE_NAME_MAX && description !== "" && description.length <= FIELD_MAX,
	);
	if ((role === "adult" && kept.length === 0) || kept.length > RELATIVES_MAX || !said) {
		throw new Refused(`${role}sMissing`, { max: RELATIVES_MAX });
	}
	if (kept.some(({ description }) => neverWithAChild(description) || isAboutSwimming(description))) {
		throw new Refused("notDressed");
	}
	return kept;
}

/** `character` with each field on one line, or a refusal when one is empty, too long, or about a child undressed. */
export function characterOf(
	character: Record<Exclude<keyof Character, "adults" | "siblings">, string> & Pick<Character, "adults" | "siblings">,
): Character {
	const pronoun = PRONOUNS.find((known) => known === character.pronoun);
	const line = (text: string) => text.replaceAll(/\s+/g, " ").trim();
	const swimsuit = SUIT_COLOURS.find((known) => known === character.swimsuit);
	const { description, top, bottom, shoes, pyjamas, coat, hat, gloves } = character;
	const fields = {
		description: line(description),
		top: line(top),
		bottom: line(bottom),
		shoes: line(shoes),
		pyjamas: line(pyjamas),
		coat: line(coat),
		hat: line(hat),
		gloves: line(gloves),
	};
	const adults = relativesOf("adult", character.adults);
	const siblings = relativesOf("sibling", character.siblings);
	if (
		pronoun === undefined ||
		swimsuit === undefined ||
		Object.values(fields).some((text) => text === "" || text.length > FIELD_MAX)
	) {
		throw new Refused("characterMissing");
	}
	if (Object.values(fields).some((text) => neverWithAChild(text) || isAboutSwimming(text))) {
		throw new Refused("notDressed");
	}
	return { ...fields, pronoun, swimsuit, adults, siblings };
}

export function styleOf(text: string): string {
	const style = text.replaceAll(/\s+/g, " ").trim();
	if (style === "" || style.length > STYLE_MAX) {
		throw new Refused("styleMissing", { max: STYLE_MAX });
	}
	return style;
}

/** Makes the next version of the recipe, and gives its number. */
export function addRecipe(
	db: Database,
	added: { character: Character; style: string; referenceId: number; by: string },
): number {
	const version = (currentRecipe(db)?.version ?? 0) + 1;
	db.run(
		`INSERT INTO recipes (version, character, style, rules, reference_id, created_by, created_at)
		 VALUES (:version, :character, :style, :rules, :referenceId, :by, :now)`,
		{
			version,
			character: JSON.stringify(added.character),
			style: added.style,
			rules: RULES,
			referenceId: added.referenceId,
			by: added.by,
			now: new Date().toISOString(),
		},
	);
	return version;
}

const starterFile = (...path: string[]) => join(appDir, "starter", ...path);
const starterJson = (name: string): unknown => JSON.parse(readFileSync(starterFile(name), "utf8"));

/** The character and the style the app comes with. */
export function starterRecipe(): { character: Character; style: string; reference: string } {
	return starterJson("character.json") as { character: Character; style: string; reference: string };
}

/** A character as the database has it. One from before some of its clothes were chosen has the starter's, and no family. */
export function storedCharacter(text: string): Character {
	const { pyjamas, coat, hat, gloves, swimsuit } = starterRecipe().character;
	const kept = JSON.parse(text) as Pick<Character, "description" | "pronoun" | "top" | "bottom" | "shoes">;
	return { pyjamas, coat, hat, gloves, swimsuit, adults: [], siblings: [], ...kept };
}

/** One of the starter's pictures, by the name its lists give it. */
export function starterPicture(name: string): Bytes {
	if (!/^[a-z-]+\.jpg$/.test(name)) {
		throw new Error(`${name} is not one of the starter's pictures`);
	}
	return new Uint8Array(readFileSync(starterFile("pictures", name)));
}

/** A concept the app comes with, whose scene works with any character. `picture` shows it with the starter's own. */
export type StarterConcept = {
	label: string;
	kind: Kind;
	child: boolean;
	aliases: string[];
	scene: string;
	/** The scene in the language of the list, for a person to read. */
	shown: string;
	/** What the place of the scene looks like, for the other scenes that happen there. */
	place?: string;
	placeShown?: string;
	picture?: string;
	crop?: Crop;
};

export function starterConcepts(language: SpokenLanguage): StarterConcept[] {
	return (starterJson(`concepts.${language}.json`) as StarterConcept[]).filter(({ kind }) => isKind(kind));
}

/** Pictograms to start with for the abstract words, by their ARASAAC number. The app comes with the numbers alone. */
export type StarterPictograms = { label: string; aliases: string[]; ids: number[] };

export function starterPictograms(language: SpokenLanguage): StarterPictograms[] {
	return starterJson(`arasaac.${language}.json`) as StarterPictograms[];
}

/** Makes the starter character the recipe, with the rest of the `family`, and gives its version. */
export function useStarterRecipe(
	db: Database,
	by: string,
	family: Partial<Pick<Character, "adults" | "siblings">> = {},
): number {
	return db.transaction(() => {
		const { character, style, reference } = starterRecipe();
		const referenceId = keepPicture(db, "starter", starterPicture(reference));
		return addRecipe(db, { character: { ...character, ...family }, style, referenceId, by });
	});
}
