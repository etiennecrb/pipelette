// The recipe: the character, the style, the rules and the reference picture that keep a bank's pictures alike. Each
// change makes the next version, and nothing changes one: a card says which version it was made with.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Kind } from "../bank/bank.ts";
import { type Crop, isKind } from "../bank/bank.ts";
import type { Bytes } from "../bank/pictures.ts";
import { keepPicture } from "../bank/pictures.ts";
import { Refused } from "../bank/refused.ts";
import { appDir } from "../config.ts";
import type { Database } from "../db/database.ts";
import { type Language, onOneLine } from "../shared/language.ts";
import type { SpokenLanguage } from "../shared/speech/index.ts";
import { SUIT_COLOURS, type SuitColour, takesClothesOff } from "./decency.ts";

export const PRONOUNS = ["she", "he", "they"] as const;
export type Pronoun = (typeof PRONOUNS)[number];
/**
 * The child the pictures show. The starter is in English, as the prompts are, and a family writes its own in its
 * language. Always dressed, so each piece of clothing has its own field, and always the same way: whatever a scene needs
 * them in is chosen here once, and no scene names its own. In the starter each colour stands for one idea, such as
 * purple for the night, and pink for the cold on the hat and the gloves.
 */
export type Child = {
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
};
/** Everyone in the pictures. */
export type Character = Child & {
	/** Who may be with the child: whoever the family says it is made of. None until it has said so. */
	adults: Relative[];
	/** The other children of the family, if any. They are only in a picture that is about them too. */
	siblings: Relative[];
};

/**
 * Someone of the family, who looks the same in every picture: `description` is in any language, clothes included. The
 * name is the family's own word: it only chooses who is there, and is not sent. A scene has the number, which stays.
 * `pictureId` is the picture of them that the others are drawn from, once one was chosen.
 */
export type Relative = { id: number; name: string; description: string; pictureId?: number | undefined };
type Family = Pick<Character, "adults" | "siblings">;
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
	const kept = given.map(({ id, name, description, pictureId }) => ({
		id,
		name: onOneLine(name),
		description: onOneLine(description),
		...(pictureId !== undefined && { pictureId }),
	}));
	const said = kept.every(
		({ name, description }) =>
			name !== "" && name.length <= RELATIVE_NAME_MAX && description !== "" && description.length <= FIELD_MAX,
	);
	if ((role === "adult" && kept.length === 0) || kept.length > RELATIVES_MAX || !said) {
		throw new Refused(`${role}sMissing`, { max: RELATIVES_MAX });
	}
	if (kept.some(({ description }) => takesClothesOff(description))) {
		throw new Refused("notDressed");
	}
	return kept;
}

/** The fields of a child that are a text of the family's own. */
export const CHILD_TEXTS = ["description", "top", "bottom", "shoes", "pyjamas", "coat", "hat", "gloves"] as const;
export type ChildText = (typeof CHILD_TEXTS)[number];

/** `child` with each of its texts as `change` makes it. */
export const childWith = <C extends Child>(child: C, change: (text: string) => string): C => ({
	...child,
	...(Object.fromEntries(CHILD_TEXTS.map((name) => [name, change(child[name])])) as Pick<Child, ChildText>),
});

/** `people` with the look of each as `change` makes it. */
export const relativesWith = (people: readonly Relative[], change: (text: string) => string): Relative[] =>
	people.map((one) => ({ ...one, description: change(one.description) }));

export const characterWith = (character: Character, change: (text: string) => string): Character => ({
	...childWith(character, change),
	adults: relativesWith(character.adults, change),
	siblings: relativesWith(character.siblings, change),
});

/** What the reference picture shows of a child. Changing one of these takes another portrait. */
export const PORTRAYED = [
	"description",
	"pronoun",
	"top",
	"bottom",
	"shoes",
] as const satisfies readonly (keyof Child)[];

/** `character` with each field on one line, or a refusal when one is empty, too long, or about a child undressed. */
export function childOf(character: Record<keyof Child, string>): Child {
	const pronoun = PRONOUNS.find((known) => known === character.pronoun);
	const swimsuit = SUIT_COLOURS.find((known) => known === character.swimsuit);
	const fields = Object.fromEntries(CHILD_TEXTS.map((name) => [name, onOneLine(character[name])])) as Pick<
		Child,
		ChildText
	>;
	if (
		pronoun === undefined ||
		swimsuit === undefined ||
		Object.values(fields).some((text) => text === "" || text.length > FIELD_MAX)
	) {
		throw new Refused("characterMissing");
	}
	if (Object.values(fields).some((text) => takesClothesOff(text))) {
		throw new Refused("notDressed");
	}
	return { ...fields, pronoun, swimsuit };
}

/** Everyone, checked. A child may be described before the adults of the family are. */
export function characterOf({ adults, siblings, ...child }: Record<keyof Child, string> & Family): Character {
	return {
		...childOf(child),
		adults: adults.length === 0 ? [] : relativesOf("adult", adults),
		siblings: relativesOf("sibling", siblings),
	};
}

export function styleOf(text: string): string {
	const style = onOneLine(text);
	if (style === "" || style.length > STYLE_MAX) {
		throw new Refused("styleMissing", { max: STYLE_MAX });
	}
	return style;
}

/**
 * Makes the next version of the recipe, and gives its number. What is not given stays as it is, so that a child, a
 * family and a drawing style each change by themselves. The first version has the app's own style.
 */
export function addRecipe(
	db: Database,
	{ by, ...changed }: Partial<Pick<Recipe, "character" | "style" | "referenceId">> & { by: string },
): number {
	const now = currentRecipe(db);
	const { character, style, referenceId } = { style: starterRecipe().style, ...now, ...changed };
	if (character === undefined || referenceId === undefined) {
		throw new Refused("noRecipe");
	}
	const version = (now?.version ?? 0) + 1;
	db.run(
		`INSERT INTO recipes (version, character, style, rules, reference_id, created_by, created_at)
		 VALUES (:version, :character, :style, :rules, :referenceId, :by, :now)`,
		{
			version,
			character: JSON.stringify(character),
			style,
			rules: RULES,
			referenceId,
			by,
			now: new Date().toISOString(),
		},
	);
	return version;
}

const starterFile = (...path: string[]) => join(appDir, "starter", ...path);
/** What each file of the starter says, read once. */
const STARTER = new Map<string, unknown>();

function starterJson(name: string): unknown {
	const known = STARTER.get(name) ?? JSON.parse(readFileSync(starterFile(name), "utf8"));
	STARTER.set(name, known);
	return known;
}

/** The character and the style the app comes with. */
export type Starter = {
	character: Character;
	style: string;
	/** Those it came with before. */
	formerStyles: string[];
	/** The pictures that show the style, with nobody in them, the first one before the others. */
	stylePictures: string[];
	reference: string;
};

export function starterRecipe(): Starter {
	return starterJson("character.json") as Starter;
}

/** The adults the starter's pictures were drawn with, in `language` when it has them there. */
export function starterFamily(language: Language): Relative[] {
	const file = `character.${language}.json`;
	const { family } = starterJson(existsSync(starterFile(file)) ? file : "character.json") as { family: Relative[] };
	return family;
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
	/** The concept of the list that is the place where this scene happens, which it describes in full all the same. */
	at?: string;
	/** What it said before, which a bank from then still has, with the picture drawn from it. */
	former?: Pick<StarterConcept, "scene" | "shown" | "place" | "placeShown">[];
	picture?: string;
	/** Which adult of the starter's family that picture shows, if any. */
	adult?: number;
	crop?: Crop;
};

export function starterConcepts(language: SpokenLanguage): StarterConcept[] {
	return (starterJson(`concepts.${language}.json`) as StarterConcept[]).filter(({ kind }) => isKind(kind));
}

/** Whether the recipe's portrait is the one the app comes with, whose child its ready pictures show. */
export function hasStarterPortrait(db: Database): boolean {
	const id = currentRecipe(db)?.referenceId ?? 0;
	return db.get<{ origin: string }>("SELECT origin FROM pictures WHERE id = :id", { id })?.origin === "starter";
}

/** Makes the starter character the recipe, with the rest of the `family`, and gives its version. */
export function useStarterRecipe(db: Database, by: string, family: Partial<Family> = {}): number {
	return db.transaction(() => {
		const { character, reference } = starterRecipe();
		const referenceId = keepPicture(db, "starter", starterPicture(reference));
		return addRecipe(db, { character: { ...character, ...family }, referenceId, by });
	});
}
