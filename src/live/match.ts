// From a phrase to the cards that show it, by plain code: the same phrase always gives the same cards, at once, and a
// test can say why. What depends on the language is in its module (`shared/speech/`).
//
// A wrong picture is worse than none, so each step may only take cards away: a word that means something else here, a
// thing denied, a thing that is over, and an abstract word when a concrete one is there.

import type { Kind } from "../bank/bank.ts";
import type { Clause, SpeechRules, Word } from "../shared/speech/language.ts";

/** A card as the matcher sees it. */
export type Candidate = {
	id: number;
	kind: Kind;
	aliases: readonly string[];
	/** Words that say this card is not the one meant, wherever they are in the phrase. */
	avoid?: readonly string[];
};

/**
 * The cards to show, in the order spoken, at most three. When the phrase orders them, those before `split` come first
 * and the others after, in two frames.
 */
export type Match<T extends Candidate = Candidate> = { cards: T[]; split?: number };

const CARDS_MAX = 3;

type Alias<T> = { card: T; words: string[] };
type Found<T> = { card: T; start: number; end: number };

/** The bank's aliases ready to match: the longest first, since it says the most. */
export class Matcher<T extends Candidate> {
	readonly #rules: SpeechRules;
	readonly #aliases: Alias<T>[];
	/** What keeps each card away, by its id. */
	readonly #avoided = new Map<number, string[][]>();
	/** The ids of the cards that always win and show alone. */
	readonly #urgent: ReadonlySet<number>;

	constructor(cards: readonly T[], rules: SpeechRules) {
		this.#rules = rules;
		this.#aliases = cards
			.flatMap((card) => card.aliases.map((alias) => ({ card, words: rules.words(alias).map((word) => word.form) })))
			.filter(({ words }) => words.length > 0)
			.sort((a, b) => b.words.length - a.words.length);
		for (const { id, avoid = [] } of cards) {
			const words = avoid.map((text) => rules.words(text).map((word) => word.form)).filter((one) => one.length > 0);
			this.#avoided.set(id, words);
		}
		this.#urgent = new Set(
			this.#aliases.filter(({ words }) => rules.urgent.has(words.join(" "))).map(({ card }) => card.id),
		);
	}

	/** What to show for `phrase`, or `undefined` to change nothing. */
	match(phrase: string): Match<T> | undefined {
		const words = this.#rules.words(phrase);
		const found = this.#find(words);
		const clauses = this.#rules.clauses(words);
		const clauseOf = ({ start }: Found<T>) => clauses.find((clause) => start >= clause.start && start < clause.end);

		const urgent = found.find((one) => this.#urgent.has(one.card.id) && !this.#refused(words, one, clauseOf(one)));
		if (urgent !== undefined) {
			return { cards: [urgent.card] };
		}
		const said = found.filter((one) => {
			const clause = clauseOf(one);
			return clause === undefined || !(clause.denied || (clause.over && one.card.kind !== "core"));
		});
		const concrete = said.filter(({ card }) => card.kind !== "core");
		const kept = concrete.length > 0 ? this.#ordered(words, concrete) : { found: said };
		const cards = [...new Map(kept.found.map(({ card }) => [card.id, card])).values()];
		if (cards.length === 0) {
			return undefined;
		}
		const split = "split" in kept ? kept.split : undefined;
		const framed = split !== undefined && cards.length === kept.found.length && cards.length <= CARDS_MAX;
		return { cards: cards.slice(0, CARDS_MAX), ...(framed ? { split } : {}) };
	}

	/**
	 * What a phrase that matched nothing still says, and the cards that could mean it (`live/meaning.ts`). Plain code has
	 * the last word on what it knows. What is denied is left out, and a phrase that says something is over is dropped
	 * whole. So is a card whose own words were said and turned down, and an abstract one, whose word is all it means.
	 */
	left(phrase: string): { said: string; cards: T[] } | undefined {
		const words = this.#rules.words(phrase);
		const clauses = this.#rules.clauses(words);
		// "Le jardin, c'est fini": what is over is often named just before.
		const kept = clauses.some(({ over }) => over) ? [] : clauses.filter(({ denied }) => !denied);
		const said = kept.map(({ start, end }) => words.slice(start, end).map((word) => word.said));
		const named = new Set(this.#find(words, true).map(({ card }) => card.id));
		const cards = this.#aliases
			.map(({ card }) => card)
			.filter(
				({ id, kind }) => kind !== "core" && !this.#urgent.has(id) && !named.has(id) && !this.#isAvoided(words, id),
			);
		return said.length === 0 || cards.length === 0
			? undefined
			: { said: said.map((clause) => clause.join(" ").replaceAll("' ", "'")).join(", "), cards: [...new Set(cards)] };
	}

	/** Where each alias is in `words`, the longest first, none over another. `misread` keeps those that mean another thing. */
	#find(words: readonly Word[], misread = false): Found<T>[] {
		const found: Found<T>[] = [];
		const taken = new Set<number>();
		const take = (one: Found<T>) => {
			for (let at = one.start; at < one.end; at++) {
				taken.add(at);
			}
			found.push(one);
		};
		for (const { card, words: alias } of this.#aliases) {
			if (!misread && this.#isAvoided(words, card.id)) {
				continue;
			}
			for (let start = 0; start < words.length; start++) {
				const end = this.#endOf(alias, words, start);
				const free = end !== undefined && !words.slice(start, end).some((_, index) => taken.has(start + index));
				if (end !== undefined && free && (misread || !this.#rules.misread(words, start, end))) {
					take({ card, start, end });
				}
			}
		}
		for (const one of this.#linked(words, found, taken)) {
			take(one);
		}
		return found.sort((a, b) => a.start - b.start);
	}

	/** Whether `words` have one of those that keep card `id` away. */
	#isAvoided(words: readonly Word[], id: number): boolean {
		const avoided = this.#avoided.get(id) ?? [];
		return avoided.some((said) => words.some((_, start) => this.#endOf(said, words, start) !== undefined));
	}

	/** Where `alias` ends in `words` when it starts at `start`: every word in order, with only fillers in between. */
	#endOf(alias: readonly string[], words: readonly Word[], start: number): number | undefined {
		let at = start;
		for (const [index, form] of alias.entries()) {
			while (
				index > 0 &&
				words[at]?.form !== form &&
				this.#rules.fillers.has(words[at]?.form ?? "") &&
				!words[at]?.pause
			) {
				at++;
			}
			const word = words[at];
			// An alias is one breath: a pause inside it is two things said.
			if (word?.form !== form || (index > 0 && word.pause)) {
				return undefined;
			}
			at++;
		}
		return at;
	}

	/** A second object of the same verb: "mets tes chaussures et ton manteau" says "mets ton manteau" too. */
	#linked(words: readonly Word[], found: readonly Found<T>[], taken: ReadonlySet<number>): Found<T>[] {
		const more: Found<T>[] = [];
		for (const { start, end } of found) {
			const verb = words[start]?.form;
			let at = end - start > 1 ? this.#nextObject(words, end) : undefined;
			while (at !== undefined) {
				const from = at;
				const next = this.#aliases
					.filter(
						({ card, words: [first, ...rest] }) =>
							first === verb && rest.length > 0 && !this.#isAvoided(words, card.id),
					)
					.map((alias) => ({ ...alias, end: this.#endOf(alias.words.slice(1), words, from) }))
					.find((alias) => alias.end !== undefined && !taken.has(from));
				if (next?.end === undefined) {
					break;
				}
				more.push({ card: next.card, start: from, end: next.end });
				at = this.#nextObject(words, next.end);
			}
		}
		return more;
	}

	/** Where a list goes on after `end`: past an "et", or right after a comma. */
	#nextObject(words: readonly Word[], end: number): number | undefined {
		if (this.#rules.links.has(words[end]?.form ?? "")) {
			return end + 1;
		}
		return words[end]?.pause === true ? end : undefined;
	}

	/** `found` in the order things happen, when the phrase says one, and where the second frame starts. */
	#ordered(words: readonly Word[], found: readonly Found<T>[]): { found: readonly Found<T>[]; split?: number } {
		const orders = this.#rules.orders(words);
		const parts = (first: Found<T>[], second: Found<T>[]) =>
			first.length > 0 && second.length > 0 ? { found: [...first, ...second], split: first.length } : undefined;
		const before = (at: number) => found.filter(({ start }) => start < at);
		const after = (at: number) => found.filter(({ start }) => start > at);
		for (const { at, kind } of orders) {
			const [following, ...later] = after(at);
			if (following === undefined) {
				continue;
			}
			const others = [...before(at), ...later];
			const split = {
				// "On met le manteau, puis on va au parc."
				next: () => parts(before(at), after(at)),
				// "On mange, mais d'abord on se lave les mains." What comes before it waits.
				first: () => (before(at).length > 0 ? parts([following, ...later], before(at)) : undefined),
				// "Avant de manger, on se lave les mains."
				before: () => parts(others, [following]),
				// "Après le bain, on dort."
				after: () => parts([following], others),
			}[kind]();
			if (split !== undefined) {
				return split;
			}
		}
		return { found };
	}

	/**
	 * Whether even an urgent word is taken back: "n'attends pas", "attends pas". One further off is about something
	 * else, and a transcription may leave out the comma: "on ne court pas stop".
	 */
	#refused(words: readonly Word[], { start, end }: Found<T>, clause: Clause | undefined): boolean {
		const { denial } = clause ?? {};
		const { urgent, forbids } = this.#rules;
		const isForbidden = (at: number) => forbids.has(words[at]?.form ?? "");
		if (denial === end && !isForbidden(end)) {
			return true;
		}
		// "Tu ne dois pas attendre": only the bare word is surely an order of its own.
		return urgent.has(words[start]?.form ?? "") ? isForbidden(start - 1) : denial !== undefined && denial < start;
	}
}
