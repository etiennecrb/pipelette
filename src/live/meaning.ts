// The card that means what was said, when no card has the words: "au jardin" for the card "parc". A model picks it,
// from the cards alone, and only once plain code has found nothing (`live/match.ts`). It may answer that none does, and
// code checks what it says. What was said only passes through: it is neither written nor logged.

import type { Kind } from "../bank/bank.ts";
import type { ChatSetting } from "../config.ts";
import { type Answer, ask, type Fields, highestCost, type Question } from "../shared/chat.ts";
import type { Send } from "../shared/request.ts";

export type Meant = { id: number; label: string; kind: Kind; aliases: readonly string[] };

const CARDS_MAX = 3;
/** A phrase longer than this is talk between adults more often than something said to a child. */
const WORDS_MAX = 25;
/** The other ways to say a card that the model is shown: enough to tell what it is. */
const ALIASES_SHOWN = 4;
/** The moment passes while one waits, and a late picture is a wrong one. */
const HURRY = { timeout: 5_000, outputMax: 1_500 };
/** How many answers are kept, in memory, so that the same words show the same card at once. */
const REMEMBERED = 200;

const SYSTEM = `An adult speaks to a young child who understands pictures better than words. A screen shows the child picture cards of what the adult says. You are given what was said, as a speech model heard it, and the cards. No card has the very words. Say which cards mean the same thing, if any.

A card means the same when the child, seeing it, would understand exactly what the adult is saying: another word for the same thing, place or action ("vélo" for "bicyclette"), or a place or a thing so alike that a family uses one word for the other ("parc" for "jardin").

A wrong card teaches the child a wrong word. It is far worse than none. So answer with no card:
- when the card is only about the same subject, or is used, seen or done there: a toothbrush is not the dentist, a car is not a journey, an apron is not a meal;
- when it is a more precise or another kind of thing: a cat is not a dog, a coat is not a hat, a swimming pool is not the sea;
- when what is said is denied, over, a memory, a figure of speech or talk between adults;
- when you hesitate.
Most phrases have no card. An empty list is a good answer.

For each card, copy from what was said, letter for letter, the few words that mean it.`;

const SCHEMA = {
	name: "cards",
	schema: {
		type: "object",
		additionalProperties: false,
		required: ["cards"],
		properties: {
			cards: {
				type: "array",
				items: {
					type: "object",
					additionalProperties: false,
					required: ["words", "card"],
					properties: { words: { type: "string" }, card: { type: "integer" } },
				},
			},
		},
	},
};

/** The question. The cards go by their place in the list, so that no other number is one. */
export function questionOf(said: string, cards: readonly Meant[]): Question {
	const lines = cards.map(({ label, kind, aliases }, index) => {
		const others = aliases.filter((alias) => alias !== label).slice(0, ALIASES_SHOWN);
		return `${index + 1}. ${label} (${kind})${others.length === 0 ? "" : `: ${others.join(", ")}`}`;
	});
	return {
		system: SYSTEM,
		text: `The cards:\n${lines.join("\n")}\n\nWhat was said: ${JSON.stringify(said)}`,
		schema: SCHEMA,
		hurry: HURRY,
	};
}

const plain = (text: string) =>
	` ${text
		.toLowerCase()
		.replaceAll(/[^\p{L}\p{N}]+/gu, " ")
		.trim()} `;

/** The places in `cards` that an answer names, in the order spoken: only for words that were said. */
function readPlaces({ cards: answer }: Fields, said: string, cards: readonly Meant[]): number[] | undefined {
	if (!Array.isArray(answer)) {
		return undefined;
	}
	const found = (answer as ({ words?: unknown; card?: unknown } | null)[]).flatMap((one) => {
		const place = typeof one?.card === "number" ? one.card - 1 : -1;
		const words = plain(typeof one?.words === "string" ? one.words : "");
		const at = words.trim() === "" ? -1 : plain(said).indexOf(words);
		return cards[place] === undefined || at === -1 ? [] : [{ place, at }];
	});
	const places = [...new Set(found.sort((a, b) => a.at - b.at).map(({ place }) => place))];
	// More than the display holds is a model that is guessing.
	return places.length > CARDS_MAX ? [] : places;
}

/** Finds a card by its meaning. `paid` counts each request against the day's limit. */
export class Meaning {
	readonly #setting: ChatSetting;
	readonly #send: Send | undefined;
	readonly #known = new Map<string, readonly number[]>();

	constructor(setting: ChatSetting, send?: Send) {
		this.#setting = setting;
		this.#send = send;
	}

	get model(): string {
		return this.#setting.model;
	}

	/** The cards that mean `said`, none most of the time. */
	async find<T extends Meant>(
		said: string,
		cards: readonly T[],
		paid: (most: number, request: () => Promise<Answer<readonly number[]>>) => Promise<{ value: readonly number[] }>,
	): Promise<T[]> {
		if (said.split(/\s+/).length > WORDS_MAX) {
			return [];
		}
		const question = questionOf(said, cards);
		// The whole question is what is remembered: a card that is new, or has a new word, may mean it better.
		let places = this.#known.get(question.text);
		if (places === undefined) {
			({ value: places } = await paid(highestCost(this.#setting, question), () =>
				ask(this.#setting, question, (fields) => readPlaces(fields, said, cards), this.#send),
			));
			this.#known.set(question.text, places);
			for (const oldest of [...this.#known.keys()].slice(0, Math.max(0, this.#known.size - REMEMBERED))) {
				this.#known.delete(oldest);
			}
		}
		return places.flatMap((place) => cards[place] ?? []);
	}
}
