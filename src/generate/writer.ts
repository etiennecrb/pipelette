// The writer turns a concept into one scene, by the rules learned over many failed pictures (ARCHITECTURE.md says what
// taught each one). What it answers is untrusted: its shape is checked here, and its scene by the recipe.

import { KINDS, type Kind } from "../bank/bank.ts";
import type { ChatSetting } from "../config.ts";
import { neverWithAChild, SUIT } from "../recipe/decency.ts";
import { PLACEHOLDERS } from "../recipe/prompt.ts";
import { ask, type Fields, highestCost, type Question } from "../shared/chat.ts";
import type { Send } from "../shared/request.ts";
import { SPOKEN_LANGUAGE_NAMES, type SpokenLanguage } from "../shared/speech/index.ts";

/** What the writer makes of a concept: its scene, with the child or without anyone, and how one says it. */
export type Written = { kind: Kind; withCharacter: boolean; scene: string; aliases: string[] };

const SYSTEM = `You write the scene of one picture in a young child's picture bank. A picture is shown to the child at the moment an adult says the thing, so it must be understood at a glance, without any text. An image model draws your scene.

Write the scene in plain English, in two to five short sentences, for one action or one thing only:
- Call the child "the child". For the child's own words use these placeholders, never values of your own: ${PLACEHOLDERS.join(", ")}. {top}, {bottom} and {shoes} name the clothes the child always wears, colour included, such as "plain yellow t-shirt": never put a colour of your own before them.
- Describe the pose, not the result: where each hand is, and what it holds. The child has two hands: say what both do.
- Show the start or the end of a gesture, never its tangled middle. A coat is already on, both arms in the sleeves, and the child pulls its zip up. Never a garment half worn.
- Clothes that touch each other have clearly different colours: name them.
- Name the furniture and the angle, such as "sits on a small wooden chair, seen from a three-quarter angle". Without them the child floats.
- Only the objects the action needs, used as in real life.
- Choose a pose or an object that no other everyday action has, so that two pictures are never confused.
- No text, sign, logo, letter or number in the scene, and no feeling or explanation that cannot be seen.

Rules that nothing changes:
- The child is always fully dressed.
- A bath, a shower, a toilet, a potty, undressing and anything of that sort are drawn as the place or the object, with nobody: shows_child is false, and no person is named in the scene.
- A swimming pool, a beach and swimming show the child, alone, beside the water, such as standing at its edge or sitting with only the feet in it: in the water, a picture shows the legs through it, badly. {top}, {bottom} and {shoes} are then ${SUIT}, and pool shoes: name no other clothes or swimwear, and never a child getting changed.
- Any other place, and an object, is drawn alone, with nobody.`;

const SCENE = { type: "string", description: "The scene, in English, with the placeholders." };

const WRITTEN = {
	name: "scene",
	schema: {
		type: "object",
		additionalProperties: false,
		required: ["kind", "shows_child", "scene", "aliases"],
		properties: {
			kind: {
				type: "string",
				enum: KINDS,
				description: "action, place, object, or core for an abstract word such as again, wait or no",
			},
			shows_child: {
				type: "boolean",
				description: "true for an action the child does, a pool or a beach, false otherwise",
			},
			scene: SCENE,
			aliases: {
				type: "array",
				items: { type: "string" },
				description: "Up to 12 short ways an adult says this to the child",
			},
		},
	},
};

const TIGHTENED = {
	name: "scene",
	schema: { type: "object", additionalProperties: false, required: ["scene"], properties: { scene: SCENE } },
};

function conceptQuestion(label: string, language: SpokenLanguage, withPhoto: boolean): Question {
	const name = SPOKEN_LANGUAGE_NAMES[language];
	return {
		system: SYSTEM,
		text: `What the adult says, in ${name}: ${JSON.stringify(label)}

Write its scene. Then list, in ${name}, up to 12 short forms an adult says to the child for it: the infinitive, the imperative said to one child ("mets tes chaussures"), the present. Never a past form, which speaks of something done. Never one word that often means something else, and never a form that names another action.${
			withPhoto
				? "\n\nA photo of the family's own place or object goes with the scene: write a short scene that says only the angle, and that the place is empty."
				: ""
		}`,
		schema: WRITTEN,
	};
}

const OTHERS = {
	name: "scenes",
	schema: {
		type: "object",
		additionalProperties: false,
		required: ["scenes"],
		properties: { scenes: { type: "array", items: SCENE } },
	},
};

function othersQuestion(label: string, scenes: readonly string[], count: number): Question {
	return {
		system: SYSTEM,
		text: `The adult says ${JSON.stringify(label)}. These scenes show it already:
${scenes.map((scene) => `- ${scene}`).join("\n")}

Write exactly ${count} more, for the same thing said. An adult will choose between the pictures, so each must be another idea, told from the others at a glance even when small: another moment of the gesture or another pose, and with it another angle, another distance or another main object. The same pose with other details is no new idea. Each one alone must still say the same thing to the child, at least as clearly. Keep whether the child is in it.`,
		schema: OTHERS,
	};
}

function tightenQuestion(label: string, scene: string, problems: readonly string[]): Question {
	return {
		system: SYSTEM,
		text: `The scene of ${JSON.stringify(label)} was:
${scene}

The pictures drawn from it had these faults:
${problems.map((problem) => `- ${problem}`).join("\n")}

Write the scene again, changing only what avoids these faults: a simpler pose, each hand's place, fewer objects, or a clearer angle. Keep the action, and keep whether the child is in it.`,
		schema: TIGHTENED,
	};
}

export type Writer = {
	readonly model: string;
	/** The most either request may cost. */
	readonly highest: number;
	write(label: string, language: SpokenLanguage, withPhoto: boolean): Promise<{ value: Written; cost?: number }>;
	/** At most `count` other scenes for the same concept, each unlike `scenes` and unlike the others. */
	others(label: string, scenes: readonly string[], count: number): Promise<{ value: string[]; cost?: number }>;
	/** The scene again, tightened on what failed. */
	tighten(label: string, scene: string, problems: readonly string[]): Promise<{ value: string; cost?: number }>;
};

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

function writtenOf({ kind, shows_child, scene, aliases }: Fields): Written | undefined {
	const known = KINDS.find((name) => name === kind);
	if (known === undefined || typeof shows_child !== "boolean" || !isText(scene) || !Array.isArray(aliases)) {
		return undefined;
	}
	return { kind: known, withCharacter: shows_child, scene, aliases: aliases.filter(isText).slice(0, 12) };
}

export class ChatWriter implements Writer {
	readonly model: string;
	readonly highest: number;
	readonly #setting: ChatSetting;
	readonly #send: Send | undefined;

	constructor(setting: ChatSetting, send?: Send) {
		this.model = setting.model;
		// The scenes a request quotes and the most faults there can be are shorter than this.
		this.highest = highestCost(setting, { ...tightenQuestion("", "", []), text: "x".repeat(10_000) });
		this.#setting = setting;
		this.#send = send;
	}

	write(label: string, language: SpokenLanguage, withPhoto: boolean) {
		return ask(this.#setting, conceptQuestion(label, language, withPhoto), writtenOf, this.#send);
	}

	others(label: string, scenes: readonly string[], count: number) {
		const read = ({ scenes: found }: Fields) =>
			Array.isArray(found) && found.some(isText) ? found.filter(isText).slice(0, count) : undefined;
		return ask(this.#setting, othersQuestion(label, scenes, count), read, this.#send);
	}

	tighten(label: string, scene: string, problems: readonly string[]) {
		const read = ({ scene: found }: Fields) => (isText(found) ? found : undefined);
		return ask(this.#setting, tightenQuestion(label, scene, problems), read, this.#send);
	}
}

/** A writer without a model: a scene that says little, enough to try the studio. */
export class FakeWriter implements Writer {
	readonly model = "fake";
	readonly highest = 0;

	async write(label: string, _language: SpokenLanguage, withPhoto: boolean) {
		const withCharacter = !withPhoto && !neverWithAChild(label);
		const scene = withCharacter
			? `The child stands, seen from the front, in {their} {top} and {bottom}, and shows with both hands: ${label}.`
			: `The place or the object, seen from the front, with nobody: ${label}.`;
		return {
			value: { kind: withCharacter ? ("action" as const) : ("place" as const), withCharacter, scene, aliases: [label] },
			cost: 0,
		};
	}

	async others(_label: string, scenes: readonly string[], count: number) {
		const angles = ["the side", "a three-quarter angle", "above", "far away", "very close", "behind", "below"];
		const value = Array.from({ length: count }, (_, index) => {
			const angle = angles[(scenes.length + index - 1) % angles.length];
			return `${scenes[0]} Idea ${scenes.length + index + 1}, seen from ${angle}.`;
		});
		return { value, cost: 0 };
	}

	async tighten(_label: string, scene: string) {
		return { value: `${scene} Both hands are clearly visible.`, cost: 0 };
	}
}
