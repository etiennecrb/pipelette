// French, as an adult speaks it to a young child. The rules are written for the case that costs the most, a wrong
// picture in front of the child: a phrase they are not sure of matches nothing.

import { lines } from "./french-lines.ts";
import type { Clause, Order, SpeechRules, Word } from "./language.ts";

/** Every definite article and possessive is one form: "tes chaussures" is "ses chaussures" said to the child. */
const ARTICLES = new Set("le la les l' mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs".split(" "));
const ARTICLE = "(le)";
/** So is every reflexive: "te laver les mains" is "se laver les mains". */
const REFLEXIVES = new Set("me te se m' t' s'".split(" "));
const REFLEXIVE = "(se)";

const SUBJECTS = new Set("je j' tu il elle on nous vous ils elles ca c'".split(" "));

/** What opens a clause of its own. */
const CONNECTORS = new Set("mais puis ensuite alors donc car sinon apres avant quand si".split(" "));
/** What opens a clause that waits for another, which often follows with no comma: "quand tu as fini on va au parc". */
const SUBORDINATE = new Set(["quand", "si", "des"]);
/** A subject that opens the clause that was waited for, but after one of these: "quand tu as fini avec elle". */
const SECOND_SUBJECTS = new Set("je j' tu il elle on ils elles ca c'".split(" "));
const BEFORE_A_SUBJECT = new Set("que qu' qui avec pour chez sans et ou".split(" "));
/** What goes on with the clause before it, its negation included, unless a subject follows. */
const LINKS = new Set(["et", "ou", "ni"]);

/** With "ne" or without it, as one speaks. */
const DENIALS = new Set("pas jamais rien aucun aucune sans ni".split(" "));
/** "plus" is "no more", but before one of these: "plus tard". */
const AFTER_MORE = new Set("tard vite fort doucement haut bas loin pres souvent longtemps".split(" "));
/** Verbs whose "de" takes back what follows: "arrête de jouer". */
const STOPPING = new Set("arrete arretes arreter arretez evite eviter interdit".split(" "));
const OVER = new Set("fini finie finis finies termine terminé terminée".split(" "));

/** Words that are another word after, or before, one of these: "du bois" is not to drink. */
const HOMONYMS: Record<string, { after?: string; before?: string }> = {
	bois: { after: `${ARTICLE} un du de en au` },
	joue: { after: `${ARTICLE} une` },
	range: { after: "un" },
	lit: { after: "il elle on qui" },
	stop: { after: `${ARTICLE} un panneau` },
	arrete: { after: `${REFLEXIVE} il elle on ca qui` },
	attends: { after: `je j' tu ${REFLEXIVE} ${ARTICLE} nous vous` },
	aide: { after: "je j' tu il elle on ca qui" },
	bain: { after: "de" },
	maison: { after: "fait fais" },
	manger: { after: "a" },
	voiture: { after: "petite petites" },
	voitures: { after: "petite petites" },
	non: { before: "plus" },
	oui: { after: "que" },
	avant: { after: "en" },
};
/** "à manger" is a meal, but after one of these: "la salle à manger", "donne à manger au chat". */
const EATEN_AT = new Set(["salle", "donne", "donner", "donnes"]);

const FILLERS = new Set("bien vite donc aussi juste vraiment toi".split(" "));
const ARTICLE_FORMS = new Set([ARTICLE, "un", "une", "des"]);
/**
 * The verbs one does anything with: what one sees is what comes after them. "Prendre le train" and "prendre le bain"
 * have nothing in common, where "se laver les mains" and "se laver les dents" do.
 */
const LIGHT_VERBS = [
	"aller va vas vais allons allez",
	"avoir ai as a avons avez ont",
	"chercher cherche cherches cherchez",
	"choisir choisis choisit choisissez",
	"donner donne donnes donnez",
	"etre es est suis sommes etes sont",
	"faire fais fait faisons faites",
	"falloir faut",
	"mettre mets met mettons mettez mis mise",
	"pouvoir peux peut pouvez",
	"prendre prends prend prenons prenez pris prise",
	"regarder regarde regardes regardez",
	"venir viens vient venez",
	"voir vois voit voyez",
	"vouloir veux veut voulez",
];
/** What says nothing of the thing a name is for: who, where, when, how, how much, and what links two words. */
const COMMON = new Set([
	...ARTICLE_FORMS,
	...FILLERS,
	...SUBJECTS,
	REFLEXIVE,
	..."a au aux avec chez dans de d' du en entre et ici la ou par pour qu' que qui sans sous sur vers y".split(" "),
	..."ce ces cet cette eux heure lui moi moment ne n' pas temps tous tout toute toutes".split(" "),
	..."grand grande grands grandes petit petite petits petites".split(" "),
	...LIGHT_VERBS.flatMap((forms) => forms.split(" ")),
]);

const setOf = (text: string | undefined) => new Set(text?.split(" ") ?? []);
const homonyms = new Map(
	Object.entries(HOMONYMS).map(([word, { after, before }]) => [word, { after: setOf(after), before: setOf(before) }]),
);

/** `word` without its accents, but a last "é", which tells "mangé", done, from "mange", to do. */
function plain(word: string): string {
	const participle = /é(e?s?)$/.exec(word);
	const stem = participle === null ? word : word.slice(0, participle.index);
	const bare = stem.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("œ", "oe").replaceAll("æ", "ae");
	return participle === null ? bare : `${bare}é${participle[1]}`;
}

function form(said: string): string {
	if (ARTICLES.has(said)) {
		return ARTICLE;
	}
	return REFLEXIVES.has(said) ? REFLEXIVE : plain(said);
}

/** An elided word with its apostrophe, or a whole one; "aujourd'hui" is one word. */
const WORD = /aujourd'hui|(?:jusqu|lorsqu|puisqu|qu|[cdjlmnst])'|[\p{L}\p{M}\p{N}]+/gu;

function words(text: string): Word[] {
	const clean = text
		.normalize("NFC")
		.toLowerCase()
		.replaceAll(/[’ʼ`´]/g, "'");
	const found: Word[] = [];
	let end = 0;
	for (const match of clean.matchAll(WORD)) {
		const between = clean.slice(end, match.index);
		found.push({ said: match[0], form: form(match[0]), pause: found.length > 0 && /[,;:.!?…()"«»]/.test(between) });
		end = match.index + match[0].length;
	}
	return found;
}

/** Whether a clause of its own starts at `at`. */
function opens(all: readonly Word[], at: number): boolean {
	const word = all[at];
	if (word === undefined || at === 0) {
		return at === 0;
	}
	if (word.pause || CONNECTORS.has(word.form) || LINKS.has(word.form)) {
		return true;
	}
	const next = all[at + 1]?.form;
	return (word.form === "d'" && next === "abord") || (word.form === "des" && (next === "que" || next === "qu'"));
}

/** Whether, in the clause that starts at `start` and waits for another, that other one starts at `at`. */
function comes(all: readonly Word[], start: number, at: number): boolean {
	if (!SUBORDINATE.has(all[start]?.form ?? "") || !SECOND_SUBJECTS.has(all[at]?.said ?? "")) {
		return false;
	}
	const first = all.findIndex((word, index) => index > start && SUBJECTS.has(word.said));
	// Between the two there is a verb.
	return first !== -1 && at > first + 1 && !BEFORE_A_SUBJECT.has(all[at - 1]?.form ?? "");
}

/** Whether what starts at `at` goes on with the clause before: "ni au parc", "et au parc", ", au parc". */
function goesOn(all: readonly Word[], at: number): boolean {
	const word = all[at];
	const next = word !== undefined && LINKS.has(word.form) ? all[at + 1] : word;
	return next !== undefined && !SUBJECTS.has(next.said) && !CONNECTORS.has(next.form) && next.form !== "d'";
}

/** Where the negation of words `start` to `end` is, when they have one. */
function denialIn(all: readonly Word[], start: number, end: number): number | undefined {
	for (let at = start; at < end; at++) {
		const word = all[at]?.form ?? "";
		const next = all[at + 1]?.form ?? "";
		if ((word === "ne" || word === "n'") && /^oubli/.test(next)) {
			// "N'oublie pas de te laver les mains" asks for it.
			return denialIn(all, all[at + 2]?.form === "pas" ? at + 3 : at + 2, end);
		}
		if (word === "ne" || word === "n'" || DENIALS.has(word)) {
			return at;
		}
		if (word === "plus" && !AFTER_MORE.has(next)) {
			return at;
		}
		if (STOPPING.has(word) && (next === "de" || next === "d'")) {
			return at + 2;
		}
	}
	return undefined;
}

/** Whether words `start` to `end` speak of what was named just before: "la piscine, on n'Y va pas", "tu ne LE mets pas". */
function pointsBack(all: readonly Word[], start: number, end: number): boolean {
	const at = all.findIndex(
		(word, index) => index >= start && index < end && (word.form === "ne" || word.form === "n'"),
	);
	const next = at === -1 ? undefined : all[at + 1]?.form;
	return next === "y" || next === "en" || next === ARTICLE;
}

function clauses(all: readonly Word[]): Clause[] {
	const found: Clause[] = [];
	for (let start = 0; start < all.length; ) {
		let end = start + 1;
		while (end < all.length && !opens(all, end) && !comes(all, start, end)) {
			end++;
		}
		const denial = denialIn(all, start, end);
		const before = found.at(-1);
		const first = all[start]?.form ?? "";
		// "La piscine, non" and "la piscine, pas aujourd'hui" deny what was just said.
		const takesBack = first === "pas" || (first === "non" && end === start + 1) || pointsBack(all, start, end);
		if (before !== undefined && all[start]?.pause && takesBack) {
			before.denied = true;
		}
		const carried = before?.denied === true && goesOn(all, start);
		found.push({
			start,
			end,
			denied: denial !== undefined || carried,
			...(denial === undefined ? {} : { denial }),
			over: all.slice(start, end).some((word) => OVER.has(word.form)),
		});
		start = end;
	}
	return found;
}

/**
 * What the "après" at `at` says: "après on mange" and "et après, dodo", what comes next; "après le bain", what comes
 * before it. "On mange, après la sieste" may say either: `undefined`, and no order is better than a wrong one.
 */
function orderOfAfter(all: readonly Word[], at: number): Order["kind"] | undefined {
	const next = all[at + 1];
	if (all[at - 1]?.form === "et" || next?.pause === true || SUBJECTS.has(next?.said ?? "")) {
		return "next";
	}
	const goesOn = all.slice(at).some(({ said }) => SUBJECTS.has(said));
	if (at === 0 || all[at]?.pause !== true || goesOn) {
		return "after";
	}
	return next?.form === ARTICLE ? undefined : "next";
}

function orders(all: readonly Word[]): Order[] {
	const ordered = all.some((word, at) => word.form === "abord" && all[at - 1]?.form === "d'");
	const found: Order[] = [];
	for (const [at, word] of all.entries()) {
		if (word.form === "abord" && all[at - 1]?.form === "d'") {
			found.push({ at, kind: "first" });
		} else if (word.form === "puis" || word.form === "ensuite") {
			found.push({ at, kind: "next" });
		} else if (word.form === "apres") {
			const kind = ordered ? "next" : orderOfAfter(all, at);
			if (kind !== undefined) {
				found.push({ at, kind });
			}
		} else if (word.form === "avant") {
			found.push({ at, kind: "before" });
		}
	}
	return found;
}

function misread(all: readonly Word[], start: number, end: number): boolean {
	const homonym = end === start + 1 ? homonyms.get(all[start]?.form ?? "") : undefined;
	if (homonym === undefined) {
		return false;
	}
	const before = all[start]?.pause === true ? undefined : all[start - 1];
	const after = all[end]?.pause === true ? undefined : all[end];
	if (all[start]?.form === "manger") {
		return before?.form === "a" && EATEN_AT.has(all[start - 2]?.form ?? "");
	}
	return (
		(before !== undefined && (homonym.after.has(before.form) || homonym.after.has(before.said))) ||
		(after !== undefined && homonym.before.has(after.form))
	);
}

export const french: SpeechRules = {
	words,
	fillers: FILLERS,
	articles: ARTICLE_FORMS,
	common: COMMON,
	urgent: new Set(["stop", "attends"]),
	forbids: new Set(["ne", "n'"]),
	misread,
	clauses,
	orders,
	links: new Set(["et"]),
	frames: { first: "d’abord", second: "après" },
	lines,
	asked: (who) =>
		`la boulangerie, le bus, et une carte où ${{ she: "elle", he: "il", they: "on" }[who]} fait du toboggan au parc`,
};
