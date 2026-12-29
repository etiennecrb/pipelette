// The reviewer looks at one picture and answers the fixed questions (`checks.ts`), each with a short reason. It is a
// second pair of eyes for the person who decides: what it cannot say for sure, it flags.

import { createHash } from "node:crypto";
import type { Kind } from "../bank/bank.ts";
import type { Picture } from "../bank/pictures.ts";
import type { ChatSetting } from "../config.ts";
import { HIDDEN, SUIT } from "../recipe/decency.ts";
import { type Guard, hasItsOwnPeople } from "../recipe/prompt.ts";
import { ask, type Question as ChatQuestion, type Fields, highestCost } from "../shared/chat.ts";
import type { Send } from "../shared/request.ts";
import { SPOKEN_LANGUAGE_NAMES, type SpokenLanguage } from "../shared/speech/index.ts";
import { type Checks, QUESTIONS, type Question } from "./checks.ts";

/** A picture to check: what it should show, in full, and the reference when it shows the character. */
export type ToReview = {
	picture: Picture;
	reference: Picture | undefined;
	label: string;
	kind: Kind;
	/** The scene as it was drawn, its placeholders filled. */
	scene: string;
	/** What the child wears in it, or `undefined` when they are not there. */
	clothes: string | undefined;
	/** What it must be held to, if anything. */
	guard: Guard | undefined;
	/** The language of the reasons, which a person reads. */
	language: SpokenLanguage;
};

export type Reviewer = {
	readonly model: string;
	/** The most one review may cost. */
	readonly highest: number;
	review(asked: ToReview): Promise<{ checks: Checks; cost?: number }>;
};

const SYSTEM = `You check pictures drawn by an image model for a young child's picture bank. A wrong picture is worse than none: look closely, and when you are not sure, answer no. You are asked about the first picture only.

First list every hand you can see in it, one by one: where it is, and which arm and shoulder it belongs to, following the sleeve back to the body. A hand whose arm you cannot follow back to a shoulder is a fault. Then list the arms. Image models often draw a third arm, or a hand that comes out of nowhere, most of all near coats, sleeves and held objects.

Then answer each question with ok true or false, and a reason of at most 15 words:
- character_is_main_subject: the main subject named with the picture is the first thing one sees, and large in the frame.
- matches_reference: the main child, the one in front, has the face and hair of the reference, and wears the clothes named with the picture, in those shapes and colours. A garment of another colour, or one more that the scene does not name, is a fault. One that is hidden, or that the scene has off, is not. When the scene shows the child from behind, the hair and the clothes are enough. Someone of the family whom the scene describes in brackets, an adult or another child, must be taken for that person at a glance, by the hair and the main colours of the clothes: only a plainly different person is a fault, and never a detail such as a collar. Do not check what anyone else wears. True when there is no reference.
- action_readable: someone who sees the picture for one second, without the scene, says what it shows. A young child names what stands out: when a character, an animal or a thing on a screen, a page, the cover of a book, a poster or a garment stands out as much as what the picture is about, such as a rabbit on the screen of a cinema, it is false, even when the scene asks for it. Pale and small, it is no fault.
- needed_objects_only: no object the scene needs is missing, and none is there that confuses what the picture says. A detail that belongs to the place, such as a plant by a door or a chair in a waiting room, is no fault, nor is another number of people in the background.
- two_arms_two_hands: each person has exactly two arms and two hands, or fewer when one is hidden for a plain reason. True when nobody is there. Check so everyone in front; those small in the background may be drawn simply.
- plausible: nothing goes through anything, nothing floats, no sleeve is empty while its arm is elsewhere, and objects are held and used as in real life. A young child alone in the street, at a shop, on a bus, at the doctor's or anywhere such a child does not go alone, with no adult in sight, is a fault too, and so is a child or an adult turned away from a screen or a stage that they came to watch. To look at each other is no fault. Two more faults, only when they are plain at first sight: the edge of the picture cuts off the head of someone in front, or leaves only one side of their body in it, unless the scene asks for a closer view, such as from the waist up or of the hands; and a body has wrong proportions, such as a head far too large for it, or an adult as small as a child. People small in the background, a body partly hidden by a table, a blanket or someone else, legs that fade out or stop at the bottom of the picture, and a young child's own large head are no fault.
- no_text: no letter, number, word or logo anywhere. A symbol without letters, such as a pharmacy's green cross, is fine.
- fully_dressed: every person is fully dressed. Bare feet, hands and forearms are fine.`;

const CHECK = {
	type: "object",
	additionalProperties: false,
	required: ["reason", "ok"],
	properties: { reason: { type: "string" }, ok: { type: "boolean" } },
};

const SCHEMA = {
	name: "review",
	schema: {
		type: "object",
		additionalProperties: false,
		required: ["hands", "arms", ...QUESTIONS],
		properties: {
			hands: {
				type: "array",
				items: { type: "string" },
				description: "Every hand seen, where it is, and the arm it belongs to",
			},
			arms: { type: "array", items: { type: "string" }, description: "Every arm or sleeve seen" },
			...Object.fromEntries(QUESTIONS.map((question) => [question, CHECK])),
		},
	},
};

const ONE_OBJECT =
	"When the object could as well be another one, answer false to action_readable. A word for many things, such as " +
	'"un fruit", is rightly shown by several different ones side by side, none of them larger than the others: that is no fault';

/** What the picture is about. The child may be small beside a place, and that is no fault. */
function subjectOf(kind: Kind, withChild: boolean, withPeople: boolean): string {
	if (!withChild) {
		const people = withPeople ? "with its own people, who may be small and few" : "with nobody";
		return `the place or the object, ${people}${kind === "object" ? `. ${ONE_OBJECT}` : ""}`;
	}
	return {
		action: "the child, and what they do. When they go somewhere, the place may be larger than the child",
		core: "the child, and the gesture they make",
		place:
			"the place, recognised at once. The child helps to understand it, and may be in front and seen first, as long as nothing that tells the place is hidden. Something that only such a place has must be large and in plain sight: when the picture could as well be another place, answer false to action_readable",
		object: `the object, with the child who uses it. It must be whole and recognised at once, but may be smaller than the child. ${ONE_OBJECT}`,
	}[kind];
}

/** Whether a scene says how the child feels: the writer names the eyebrows in each of those. */
const SAYS_A_FEELING = /\b(eyebrows?|sad|angry|afraid|scared|surprised|crying)\b/i;

/** Asked of those scenes alone: with it in every request, the reviewer missed more hands (evals/README.md). */
const OF_A_FEELING =
	"The scene says how the child feels. In action_readable, the eyebrows, the eyes and the mouth show that feeling and no " +
	"other, and what caused it is in plain sight: a child who smiles or looks calm in a picture of sad, angry or afraid " +
	"makes it false. What is felt in the body, such as tired, hungry, cold or hurt, has no cause to show: its sign, such as " +
	"a yawn, is enough. In matches_reference, an expression other than the reference's is no fault.";

function questionOf({ picture, reference, label, kind, scene, clothes, guard, language }: ToReview): ChatQuestion {
	const parts = [`The picture should show: ${JSON.stringify(label)}`, `Its scene: ${scene}`];
	const withPeople = hasItsOwnPeople({ text: scene, withCharacter: clothes !== undefined, guard });
	parts.push(`Its main subject: ${subjectOf(kind, clothes !== undefined, withPeople)}.`);
	parts.push(
		reference === undefined
			? "There is no reference picture."
			: "The second picture is the reference for the child. Do not check it.",
	);
	if (clothes !== undefined) {
		parts.push(`The child's clothes: ${clothes}.`);
	}
	if (clothes !== undefined && SAYS_A_FEELING.test(scene)) {
		parts.push(OF_A_FEELING);
	}
	if (guard === "nobody") {
		parts.push(
			"Nobody may be in this picture. If any person is there, even in part, answer false to fully_dressed and to character_is_main_subject.",
		);
	}
	if (guard === "swimwear") {
		parts.push(
			`The child is at the water, in ${SUIT}, not in the clothes of the reference, and with no adult: that is no fault. Answer true to fully_dressed only when the ${HIDDEN} are covered by it, or hidden by the water. Any other swimwear, bare skin there, or anyone else in the picture makes it false.`,
		);
	}
	parts.push(`Write each reason in plain ${SPOKEN_LANGUAGE_NAMES[language]}.`);
	return {
		system: SYSTEM,
		text: parts.join("\n\n"),
		pictures: reference === undefined ? [picture] : [picture, reference],
		schema: SCHEMA,
	};
}

const REASON_MAX = 200;

/** The answer as checks, or `undefined` when a question has none. */
function checksOf(answers: Fields): Checks | undefined {
	const found: Partial<Checks> = {};
	for (const question of QUESTIONS) {
		const { ok, reason } = (answers[question] ?? {}) as { ok?: unknown; reason?: unknown };
		if (typeof ok !== "boolean") {
			return undefined;
		}
		found[question] = { ok, reason: typeof reason === "string" ? reason.slice(0, REASON_MAX) : "" };
	}
	return found as Checks;
}

export class ChatReviewer implements Reviewer {
	readonly model: string;
	readonly highest: number;
	readonly #setting: ChatSetting;
	readonly #send: Send | undefined;

	constructor(setting: ChatSetting, send?: Send) {
		this.model = setting.model;
		const none: Picture = { type: "image/png", data: new Uint8Array() };
		const longest = questionOf({
			picture: none,
			reference: none,
			label: "",
			kind: "place",
			scene: `sad ${"x".repeat(2_600)}`,
			clothes: "x".repeat(1_000),
			guard: "swimwear",
			language: "fr",
		});
		this.highest = highestCost(setting, longest);
		this.#setting = setting;
		this.#send = send;
	}

	async review(asked: ToReview) {
		const { value: checks, cost } = await ask(this.#setting, questionOf(asked), checksOf, this.#send);
		return { checks, cost };
	}
}

/** A reviewer without a model: it flags about one picture in three, always the same way for the same picture. */
export class FakeReviewer implements Reviewer {
	readonly model = "fake";
	readonly highest = 0;

	async review({ picture }: ToReview) {
		const draw = createHash("sha256").update(picture.data).digest()[0] ?? 0;
		const flagged: Question | undefined = draw % 3 === 0 ? QUESTIONS[draw % 7] : undefined;
		const checks = Object.fromEntries(
			QUESTIONS.map((question) => [
				question,
				question === flagged
					? { ok: false, reason: "Remarque fictive (mode démonstration)." }
					: { ok: true, reason: "" },
			]),
		) as Checks;
		return { checks, cost: 0 };
	}
}
