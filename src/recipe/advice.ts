// What plain code can say of a description before anything is drawn from it: two clothes that touch in one colour, a
// colour that is missing, a look that says too little. The assistant (`generate/assistant.ts`) says more, and better.

import type { Text } from "../i18n.ts";
import { plain } from "../shared/language.ts";

/** Whom or what a form describes. */
export const SUBJECTS = ["child", "adult", "sibling", "place"] as const;
export type Subject = (typeof SUBJECTS)[number];
export const isSubject = (value: unknown): value is Subject => (SUBJECTS as readonly unknown[]).includes(value);

/** One thing to say about one field: a warning, never a refusal. */
export type Remark = { field: string; text: Text; values?: Record<string, string> };

/** Each colour once, in the words of both languages, without accents. */
const COLOURS: Record<string, string> = {
	yellow: "yellow|jaunes?",
	blue: "blue|bleue?s?|navy|marine|turquoise",
	red: "red|rouges?|burgundy|bordeaux",
	green: "green|verte?s?|kaki|khaki",
	pink: "pink|roses?",
	purple: "purple|violet(?:te)?s?|mauves?|lilas|lilac",
	orange: "oranges?",
	brown: "brown|marrons?|brune?s?",
	beige: "beiges?|cream|creme|sable",
	grey: "gr[ea]y|grise?s?",
	black: "black|noire?s?",
	white: "white|blan(?:c|che)s?|ecru",
};
/** What says the hair, someone "brun" or "blonde" included. */
const HAIR =
	/\b(?:hair\w*|cheveu\w*|chauve|bald|tresses?|nattes?|couettes?|ponytails?|braids?|chignon|boucles|frange|crane|brune?s?|brunette|blonde?s?|roux|rousses?|chatains?|redhead\w*)\b/;

/** The colours `text` names, in the order it does. */
export function coloursIn(text: string): string[] {
	const words = plain(text);
	return Object.entries(COLOURS)
		.map(([name, said]) => ({ name, at: words.search(new RegExp(`\\b(?:${said})\\b`)) }))
		.filter(({ at }) => at >= 0)
		.sort((a, b) => a.at - b.at)
		.map(({ name }) => name);
}

/** The clothes that touch each other: in one colour, the one runs into the other in a small picture. */
const TOUCHING = [
	["top", "bottom"],
	["bottom", "shoes"],
	["top", "coat"],
	["bottom", "coat"],
] as const;
const COLOURED = ["top", "bottom", "shoes", "pyjamas", "coat", "hat", "gloves"] as const;

/** What to say of `fields`, at most one thing for each. */
export function remarksOn(subject: Subject, fields: Readonly<Record<string, string>>): Remark[] {
	const found = new Map<string, Remark>();
	const say = (remark: Remark) => found.has(remark.field) || found.set(remark.field, remark);
	const of = (name: string) => fields[name]?.trim() ?? "";
	if (subject === "child") {
		for (const name of COLOURED) {
			if (of(name) !== "" && coloursIn(of(name)).length === 0) {
				say({ field: name, text: "adviceNoColour" });
			}
		}
		for (const [one, other] of TOUCHING) {
			const [colour, same] = [coloursIn(of(one))[0], coloursIn(of(other))[0]];
			if (colour !== undefined && colour === same) {
				say({ field: other, text: "adviceSameColour", values: { other: of(one) } });
			}
		}
	}
	const description = of("description");
	if (description === "") {
		return [...found.values()];
	}
	if (subject !== "place" && !HAIR.test(plain(description))) {
		say({ field: "description", text: "adviceHair" });
	} else if ((subject === "adult" || subject === "sibling") && coloursIn(description).length < 3) {
		say({ field: "description", text: "adviceClothes" });
	} else if (subject === "place" && coloursIn(description).length < 2) {
		say({ field: "description", text: "advicePlace" });
	}
	return [...found.values()];
}
