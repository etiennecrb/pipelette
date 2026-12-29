// Someone who looks at a picture as a child would, without being told what it should show, and then someone who is asked
// what is in it. The pictures eval scores with these two. They are the reviewer's model with neither its questions nor
// the scene: told the scene, it finds in a picture what the scene says.

import type { Picture } from "../src/bank/pictures.ts";
import type { Spending } from "../src/bank/spending.ts";
import type { ChatSetting } from "../src/config.ts";
import { ask, type Fields, highestCost, type Question } from "../src/shared/chat.ts";
import { plain } from "../src/shared/language.ts";

/** What was looked for in a picture, whether it is there, and what decided it. */
export type Seen = { what: string; ok: boolean; reason: string };

/** Its answer, like the words of the cards, is in the language of the family. */
const NAME: Omit<Question, "pictures"> = {
	system:
		"Tu regardes une image d'un imagier pour un jeune enfant. On ne te dit pas ce qu'elle doit montrer. Un parent la montre à l'enfant une seconde. Réponds en français.",
	text: "Que montre cette image ? Donne les trois mots ou courtes expressions que les gens diraient le plus en la voyant, du plus probable au moins probable, comme le titre d'une carte (un lieu, un objet, une action ou une émotion).",
	schema: {
		name: "named",
		schema: {
			type: "object",
			additionalProperties: false,
			required: ["titles"],
			properties: { titles: { type: "array", items: { type: "string" } } },
		},
	},
};

const LOOK =
	"You look at one picture and say what is in it, exactly as it is drawn. For each statement, first say in at most 15 words what you see in the picture that decides it, then whether the statement is true. It is false when only a part of it is true, when what it names is too small or too hidden to be seen at a glance, and when you cannot tell.";
const ANSWER = {
	type: "object",
	additionalProperties: false,
	required: ["reason", "ok"],
	properties: { reason: { type: "string" }, ok: { type: "boolean" } },
};

function lookFor(statements: readonly string[]): Omit<Question, "pictures"> {
	const names = statements.map((_, index) => `statement_${index + 1}`);
	return {
		system: LOOK,
		text: statements.map((statement, index) => `${names[index]}: ${statement}.`).join("\n"),
		schema: {
			name: "seen",
			schema: {
				type: "object",
				additionalProperties: false,
				required: names,
				properties: Object.fromEntries(names.map((name) => [name, ANSWER])),
			},
		},
	};
}

/** Whether one of `titles` is what the picture may be called. */
export const isNamed = (titles: readonly string[], named: readonly string[]): boolean =>
	titles.some((title) => named.some((name) => new RegExp(name).test(plain(title))));

export class Stranger {
	readonly #setting: ChatSetting;
	readonly #spending: Spending;

	constructor(setting: ChatSetting, spending: Spending) {
		this.#setting = setting;
		this.#spending = spending;
	}

	async #ask<T>(picture: Picture, question: Omit<Question, "pictures">, read: (fields: Fields) => T | undefined) {
		const whole = { ...question, pictures: [picture] };
		const most = highestCost(this.#setting, whole);
		const { value } = await this.#spending.pay("reviewer", this.#setting.model, most, () =>
			ask(this.#setting, whole, read),
		);
		return value;
	}

	/** The first names that come to mind. */
	name(picture: Picture): Promise<string[]> {
		return this.#ask(picture, NAME, ({ titles }) =>
			Array.isArray(titles) ? titles.filter((title) => typeof title === "string").slice(0, 3) : undefined,
		);
	}

	/** Which of `statements` are true of the picture. */
	see(picture: Picture, statements: readonly string[]): Promise<Seen[]> {
		return this.#ask(picture, lookFor(statements), (fields) => {
			const seen = statements.flatMap((what, index) => {
				const { ok, reason } = (fields[`statement_${index + 1}`] ?? {}) as { ok?: unknown; reason?: unknown };
				return typeof ok === "boolean" ? [{ what, ok, reason: String(reason ?? "") }] : [];
			});
			return seen.length === statements.length ? seen : undefined;
		});
	}
}
