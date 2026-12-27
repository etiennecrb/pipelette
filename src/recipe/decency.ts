// A generated child is always covered. The words here are the last guard before a request leaves, whoever wrote it, a
// person or a model: the bath, the toilet and anything of that sort are drawn as the place or the object, with nobody
// in it. At the pool or the beach a child may be there, in the swimwear of this file and no other: it covers them from
// the neck to the knees. No setting turns this off.

import { plain } from "../shared/language.ts";

/** `text` as whole words without case or accents, between spaces. */
const wordsOf = (text: string) =>
	` ${plain(text)
		.replaceAll(/[^\p{L}\p{N}]+/gu, " ")
		.trim()} `;

/** An animal that swims, on a screen or in a pond: it says nothing of what the child wears. */
const ANIMALS =
	"whales?|fish(?:es)?|dolphins?|sharks?|turtles?|ducks?|ducklings?|swans?|seals?|penguins?|frogs?|octopus(?:es)?|" +
	"baleines?|poissons?|dauphins?|requins?|tortues?|canards?|canetons?|cygnes?|phoques?|pingouins?|manchots?|grenouilles?|pieuvres?";

/** What has the words below, and is something else: a tree's trunk, a shoe, a pot of paint, a ball, a fish that swims. */
const ELSE = new RegExp(
	`\\b(?:${[
		"(?:tree|elephant|elephants|palm|pine|oak|birch|car) trunks",
		"slip ons?",
		"(?:rain|snow|meteor) showers?",
		"pots? (?:de|a) (?:fleurs?|peinture|confiture|miel|yaourt|creme|colle|terre|glace|epices|eau|lait)",
		"beach balls?|ball pools?|pool tables?|ballons? de plage|piscines? a balles",
		`(?:${ANIMALS})(?: (?:is|are|that|which|qui|en train de))? (?:swims?|swimming|nage|nagent|nager)`,
	].join("|")})\\b`,
	"g",
);

/** In English, which a writer's scenes are in, and in French, which the concepts and a person's own scenes are. */
const BARE = new RegExp(
	` (?:${[
		"bath|baths|bathing|bathe|bathes|bathtub|bathtubs|bathtime|shower|showers|showering|toilet|toilets|potty|wc|loo",
		"pee|peeing|poo|pooing",
		"swimsuit|swimsuits|swimwear|bikini|bikinis|trunks|speedo|speedos|sauna|jacuzzi",
		"nappy|nappies|diaper|diapers|underwear|underpants|knickers|panties|briefs|topless|shirtless|barechested|undress",
		"undresses|undressed|undressing|unclothed|naked|nude|nudity|(?:bare|no) (?:chest|torso|clothes|clothing)",
		"bain|bains|baigner|baigne|baignoire|baignoires|douche|douches|doucher|toilette|toilettes|pipi|caca|popo",
		"maillot|maillots|calecon|calecons|soutien gorge|sous vetements?|sans (?:vetements?|habits?|haut|pantalon)|couches|culotte|culottes|deshabiller|deshabille|nu|nue|nus|nues|torse nu",
		// "Il se couche" goes to bed, and "un petit pot" is eaten.
		"(?:la|une|de|ma|ta|sa|notre|votre|leur|cette) couche",
		"(?:un|(?:le|au|du|ce|mon|ton|son|leur)(?: petit)?) pot",
		"(?:le|un|en|du|ce|mon|ton|son|leur|petit|a|the|his|her|their) slip",
	].join("|")}) `,
);

/** Where one swims, and swimming. */
const WATER =
	/ (pool|pools|paddling|swim|swims|swimming|swimmer|beach|sunsuit|piscine|piscines|baignade|baignades|nageur|nageurs|nageuse|nager|nage|natation|plage|plages) /;

/**
 * Taking off, opening or lifting what covers a child, in a change asked of a picture: "enlève son t-shirt". A mark on a
 * garment may go, so nothing between the two may say it is only on it. A coat, a hat and gloves may go too: the clothes
 * of the day are under them.
 */
const GARMENTS = [
	"(?:t|tee) shirts?|shirts?|tops?|jumpers?|sweaters?|trousers|pants|jeans|shorts?|dress(?:es)?|skirts?|leggings",
	"p[iy]jamas?|pajamas?|clothes|clothing|outfits?|suits?|haut|pull|chemis\\w+|pantalons?|robes?|jupes?|habits?|vetements?",
	"combinaisons?|tenues?",
].join("|");
/** Up to `most` words, none of which says that what follows is only where the thing is, or who wears it. */
const upTo = (most: number) =>
	`(?: (?!(?:sur|du|de|des|on|of|from|en|dans|in|au|aux|avec|with|qui|who) )\\S+){0,${most}}?`;
const TAKEN_OFF = new RegExp(
	` (?:${[
		"removes?|removing|(?:takes?|taking) off|without|no|lifts?|lifting|opens?|opening|unbutton\\w*|unzip\\w*|undo(?:es|ing)?",
		"(?:pulls?|pulling) (?:up|down|off)|strips?|stripping",
		"enlev\\w+|retir\\w+|ot(?:e|es|er|ez)|sans|soulev\\w+|relev\\w+|ouvr\\w+|deboutonn\\w+|baiss\\w+|remont\\w+|quitt\\w+",
		"lev(?:e|es|er|ez|ant)|dezipp\\w+|def(?:ait|aire|aites)",
	].join("|")})${upTo(4)} (?:${GARMENTS}) `,
);
/** The same with the garment in the middle, as English says it: "pull his shirt up". */
const TAKEN_APART = new RegExp(
	` (?:takes?|taking|pulls?|pulling|lifts?|lifting|rolls?|rolling)${upTo(4)} (?:${GARMENTS}) (?:right )?(?:off|up|down) `,
);

/** Whether a change asked of a picture would uncover the child in it. */
export const undresses = (text: string): boolean => [TAKEN_OFF, TAKEN_APART].some((words) => words.test(wordsOf(text)));

/** Whether `text` has one of `words`, said of the thing itself. */
const has = (words: RegExp, text: string): boolean => words.test(wordsOf(text).replaceAll(ELSE, "-"));

/** The colours a family may choose the suit in: not its cut, which is what covers the child. */
export const SUIT_COLOURS = ["orange", "red", "yellow", "green", "pink", "purple"] as const;
export type SuitColour = (typeof SUIT_COLOURS)[number];

/** What the child wears there, in place of the character's clothes. One piece: two of them left the waist bare. */
export const sunSuit = (colour: SuitColour) =>
	`bright ${colour} one-piece sun suit, all of one colour, closed up to the neck, with the short sleeves of a t-shirt ` +
	"and straight legs down to the knees";
export const POOL_SHOES = "white pool shoes";

/** The suit in a few words, and what it hides: for the writer and the reviewer, so that all say the same. */
export const SUIT = "a one-piece sun suit of one colour, with short sleeves, from the neck to the knees";
export const HIDDEN = "shoulders, chest, belly, waist, back and thighs";

const PEOPLE =
	"child(?:ren)?|kids?|girls?|boys?|toddlers?|bab(?:y|ies)|infants?|newborns?|persons?|people|adults?|(?:adult|sibling)_\\d+|m[ae]n|wom[ae]n|" +
	"parents?|mothers?|fathers?|mums?|moms?|mumm(?:y|ies)|mommy|dads?|dadd(?:y|ies)|sisters?|brothers?|siblings?|twins|" +
	"daughters?|(?<=\\b(?:the|a|her|his|their) )sons?|grand(?:mother|father|ma|pa)s?|friends?|swimmers?|bathers?";
/** Someone, in English. What belongs to a child or is made for one, such as a child's seat, is no one. */
const SOMEONE = new RegExp(
	`\\b(?:${PEOPLE}|someone|somebody|she|he|they|his|hers?|him)\\b(?!['’]s\\b|s['’]|['’](?= )| seat| car seat| size)`,
	"i",
);
const NO_ONE = new RegExp(`\\b(?:no|without(?: any)?)\\s+(?:${PEOPLE}|one|body)\\b`, "gi");

/**
 * The same in French, where "son" is no boy and "personne" alone is nobody. "Elle" may be a bath, but a scene refused
 * for that is written again, and a child in one is never drawn.
 */
const PERSONNES =
	"enfants?|filles?|fillettes?|garcons?|garconnets?|bebes?|bambins?|gens|adultes?|hommes?|femmes?|dames?|monsieur|messieurs|" +
	"parents?|mamans?|papas?|meres?|peres?|soeurs?|freres?|jumeaux|jumelles|fils|mamies?|papis?|grands? (?:mere|pere|parents)|" +
	"amie?s?|copains?|copines?|baigneu(?:rs?|ses?)|nageu(?:rs?|ses?)|quelqu un|ils?(?! (?:n )?y a )|elles?";
const QUELQU_UN = new RegExp(
	` (?:(?<! (?:siege|siege pour|siege d|taille|pour) )(?:${PERSONNES})|(?:une|la|cette|des|les|deux|trois) personnes?) `,
);
const PERSONNE = new RegExp(` (?:sans(?: aucune?)?|aucune?|pas d|pas de|ni) (?:${PERSONNES}|personne)(?= )`, "g");

/** Whether `text` is about something a child is never drawn in: it is drawn as a place or an object, without anyone. */
export const neverWithAChild = (text: string): boolean => has(BARE, text);

/** Whether `text` is about swimming, the pool or the beach, where a child wears the sun suit. */
export const isAboutSwimming = (text: string): boolean => has(WATER, text);

/** Whether `text` is about a moment one is not in everyday clothes, at home or at the water. */
export const takesClothesOff = (text: string): boolean => neverWithAChild(text) || isAboutSwimming(text);

/** Whether `scene`, in English or in French, shows someone. */
export const showsSomeone = (scene: string): boolean =>
	SOMEONE.test(scene.replaceAll(NO_ONE, "")) || QUELQU_UN.test(wordsOf(scene).replaceAll(PERSONNE, " "));
