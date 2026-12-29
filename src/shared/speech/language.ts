// What the matcher needs of a language (`live/match.ts`), and what reads a list of cards in it. Everything that depends on
// one sits in its module, such as `french.ts`: a second language is a second module, named in `index.ts`.

/** One word of a phrase, in the form two ways of saying the same thing share. */
export type Word = {
	/** The word as it is compared: no case, no accent that does not matter, every article alike. */
	form: string;
	/** The word as it was said, in lower case. */
	said: string;
	/** Whether punctuation comes just before it. */
	pause: boolean;
};

/** A stretch of a phrase that is affirmed or denied as one. Words `start` to `end`, `end` left out. */
export type Clause = {
	start: number;
	end: number;
	/** What it says does not happen: "on ne va pas à la piscine". */
	denied: boolean;
	/** The first word of its negation, when it has one of its own. */
	denial?: number;
	/** It says something is over: "la piscine, c'est fini". */
	over: boolean;
};

/**
 * A word that orders two things: what follows a `next` comes second and what precedes it first; `first` marks what
 * follows it as first; what follows a `before` comes second, and what follows an `after` first.
 */
export type Order = { at: number; kind: "next" | "first" | "before" | "after" };

/** One card of what a parent asks for, typed or said in one go. */
export type Line = {
	/** The words it was read from. */
	said: string;
	/** What one says to the child for it. */
	label: string;
	/** The picture they have in mind, in their own words, when they described one. */
	scene?: string;
};
/** Whether two lines ask for the same card. */
export const isSameLine = (one: Line, other: Line): boolean =>
	one.label.toLowerCase() === other.label.toLowerCase() && one.scene === other.scene;

export type SpeechRules = {
	/** Each word of `text`, in order. */
	words(text: string): Word[];
	/** Words that may stand inside an alias without changing it: "mets vite tes chaussures". */
	fillers: ReadonlySet<string>;
	/** The forms of the articles, which say nothing at the start of a name: "la forêt" is "forêt". */
	articles: ReadonlySet<string>;
	/** The forms two names may share and still have nothing in common: "jouer dans la neige", "sauter dans les flaques". */
	common: ReadonlySet<string>;
	/** The aliases, in their compared form, whose card always wins and shows alone. */
	urgent: ReadonlySet<string>;
	/** The words that turn the very next one into its contrary: "n'attends pas". */
	forbids: ReadonlySet<string>;
	/** Whether words `start` to `end` mean something else here, such as "du bois" for "bois". */
	misread(words: readonly Word[], start: number, end: number): boolean;
	clauses(words: readonly Word[]): Clause[];
	orders(words: readonly Word[]): Order[];
	/** Words that link a second object to the same verb: "mets tes chaussures ET ton manteau". */
	links: ReadonlySet<string>;
	/** What the live display writes over the two frames of an ordered phrase. */
	frames: { first: string; second: string };
	/** The cards that `text` asks for, after those of `before`, which stay as they are, each once. */
	lines(text: string, before?: readonly Line[]): Line[];
	/** Some cards as one asks for them aloud, for a child who is a girl, a boy, or neither of these. */
	asked(who: "she" | "he" | "they"): string;
};
