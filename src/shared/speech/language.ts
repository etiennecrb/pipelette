// What the matcher needs of a language (`live/match.ts`). Everything that depends on one sits in its module, such as
// `french.ts`: a second language is a second module, named in `index.ts`.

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
};
