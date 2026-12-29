// The full text of a request for a picture, always built the same way: from the recipe, one scene, and nothing that
// was said before.

import type { Kind } from "../bank/bank.ts";
import { Refused } from "../bank/refused.ts";
import { onOneLine } from "../shared/language.ts";
import { HIDDEN, isAboutSwimming, neverWithAChild, POOL_SHOES, showsSomeone, sunSuit } from "./decency.ts";
import { type Character, ROLES, type Role } from "./recipes.ts";

/** What a scene is about: `withCharacter` shows the recipe's child, and otherwise nobody. */
export type Scene = { text: string; withCharacter: boolean };
/** What a picture must be held to: nobody in it, such as a bath, or the character at the water, in the sun suit. */
export type Guard = "nobody" | "swimwear";
/** A scene that `sceneOf` let through, with its guard if it needs one. */
export type CheckedScene = Scene & { guard: Guard | undefined };

export const SCENE_MAX = 1200;

const POSSESSIVE = { she: ["her", "her"], he: ["his", "him"], they: ["their", "them"] } as const;

/** The words a scene may use for the character's own clothes, and for the adult, so that it works with any family. */
export const PLACEHOLDERS = [
	"{their}",
	"{them}",
	"{top}",
	"{bottom}",
	"{shoes}",
	"{pyjamas}",
	"{coat}",
	"{hat}",
	"{gloves}",
	"{sunsuit}",
	"{adult}",
	"{sibling}",
	"{place}",
] as const;

/** Who stands beside the child for the command line, before a family has said who they are. */
const ANY_ADULT = "with short brown hair, in a plain grey jumper, black trousers and black shoes";

/** Another child the family has not described, or no longer has. */
const ANY_SIBLING = "with other hair and other clothes";

/** Someone of the family in a scene: `{adult}` is any of the adults, `{adult_2}` the one of that number. */
const relative = (role: Role) => new RegExp(`\\{(${role[0]})${role.slice(1)}(?:_(\\d+))?\\}`, "gi");

/** Whether `scene` has someone of that role, whoever it is. */
export const hasRelative = (role: Role, scene: string): boolean => relative(role).test(scene);

/** The number of whoever has that role in a scene, once it is chosen. */
export function relativeIn(role: Role, scene: string): number | undefined {
	const found = [...scene.matchAll(relative(role))].find(([, , id]) => id !== undefined)?.[2];
	return found === undefined ? undefined : Number(found);
}

/** `scene` with number `id` in that role. */
export const withRelative = (role: Role, scene: string, id: number): string =>
	scene.replaceAll(relative(role), `{$1${role.slice(1)}_${id}}`);

/** `scene` with no one chosen yet, as the writer writes it. */
export const withAnyone = (scene: string): string =>
	ROLES.reduce((text, role) => text.replaceAll(relative(role), `{$1${role.slice(1)}}`), scene);

/** `scene` with no article before someone of the family: "the {adult_1}", for "la maman", would be "the an adult". */
const withoutArticle = (scene: string): string =>
	scene.replaceAll(
		/(?<![\p{L}\p{N}])(?:(?:the|an?|la|le|une?) |l['’])\{((?:adult|sibling)(?:_\d+)?)\}/giu,
		(said, name: string) =>
			`{${/^\p{Lu}/u.test(said) ? name.charAt(0).toUpperCase() : name.charAt(0)}${name.slice(1)}}`,
	);

/** `scene` with the character's own words in place of its placeholders. */
export function fillScene(scene: string, character: Character): string {
	const [their, them] = POSSESSIVE[character.pronoun];
	const { top, bottom, shoes, pyjamas, coat, hat, gloves } = character;
	const sunsuit = sunSuit(character.swimsuit);
	// A writer invents "{they}" at times: "the child" goes with any verb.
	const values: Record<string, string> = {
		...{ their, them, they: "the child" },
		...{ top, bottom, shoes, pyjamas, coat, hat, gloves, sunsuit },
	};
	const [anyone] = character.adults;
	const relatives: Record<string, (id: string | undefined) => string> = {
		adult: (id) => {
			const adult = character.adults.find((one) => String(one.id) === id) ?? anyone;
			return `an adult (${adult?.description ?? ANY_ADULT})`;
		},
		sibling: (id) => {
			const sibling = character.siblings.find((one) => String(one.id) === id || id === undefined);
			return `another child (${sibling?.description ?? ANY_SIBLING})`;
		},
	};
	return withoutArticle(scene).replaceAll(/\{(\w+)\}/g, (whole, name: string) => {
		const [, role = "", id] = /^([a-z]+?)(?:_(\d+))?$/.exec(name.toLowerCase()) ?? [];
		const value = Object.hasOwn(relatives, role) ? relatives[role]?.(id) : values[name.toLowerCase()];
		if (value === undefined) {
			return whole;
		}
		return /^[A-Z]/.test(name) ? value.charAt(0).toUpperCase() + value.slice(1) : value;
	});
}

/** The words of `scene` for `character`. At the water the suit takes the place of the top and the bottom, as one piece. */
export function wordsFor({ text, guard }: CheckedScene, character: Character): string {
	if (guard !== "swimwear") {
		return fillScene(text, character);
	}
	const suit = sunSuit(character.swimsuit);
	const onePiece = text.replaceAll(/\{top\}(?:,| and| et) \{bottom\}/gi, "{top}");
	return fillScene(onePiece, { ...character, top: suit, bottom: suit, shoes: POOL_SHOES });
}

const byDay = ({ top, bottom, shoes }: Character) => `a ${top}, ${bottom} and ${shoes}`;

/** What the child wears in `scene`, always from the character's own wardrobe. */
export function clothesIn({ text, guard }: CheckedScene, character: Character): string {
	if (guard === "swimwear") {
		return `a ${sunSuit(character.swimsuit)}, and ${POOL_SHOES}`;
	}
	if (/\{pyjamas\}/i.test(text)) {
		return character.pyjamas;
	}
	const { coat, hat, gloves } = character;
	const outdoors = Object.entries({ coat: `a ${coat}`, hat: `a ${hat}`, gloves })
		.filter(([name]) => new RegExp(`\\{${name}\\}`, "i").test(text))
		.map(([, piece]) => piece);
	const over = outdoors.length === 0 ? "" : `, and, when the scene says they are on, ${outdoors.join(", ")}`;
	return `${byDay(character)}${over}`;
}

/** Whether the child wears something else than in the reference picture, whose clothes must then not be copied. */
const inOtherClothes = ({ text, guard }: CheckedScene) => guard === "swimwear" || /\{pyjamas\}/i.test(text);

/** What a picture of `text` must be held to, or a refusal: see `decency.ts` for what a child is never drawn in. */
function guardOf(label: string, { text, withCharacter }: Scene): Guard | undefined {
	const about = [label, text];
	const bare = about.some(neverWithAChild);
	const swimming = about.some(isAboutSwimming);
	// Only the character gets the swimwear: anyone else at the pool would be drawn in anything.
	const nobody = bare || (swimming && !withCharacter);
	if ((nobody && (withCharacter || showsSomeone(text))) || (swimming && hasRelative("sibling", text))) {
		throw new Refused("notDressed");
	}
	const covered = swimming ? "swimwear" : undefined;
	return nobody ? "nobody" : covered;
}

/** `text` as a scene for `label`, or a refusal. */
export function sceneOf(label: string, text: string, withCharacter: boolean): CheckedScene {
	const clean = onOneLine(text);
	if (clean === "") {
		throw new Refused("sceneMissing");
	}
	if (clean.length > SCENE_MAX) {
		throw new Refused("sceneTooLong", { max: SCENE_MAX });
	}
	return { text: clean, withCharacter, guard: guardOf(label, { text: clean, withCharacter }) };
}

/** `scene` with what was changed in its picture since, which the scene does not say. */
export const changed = (scene: string, changes: readonly string[]): string =>
	changes.length === 0 ? scene : `${scene} Changed since, as the family asked: ${changes.join(" ")}`;

/** `scene` held to what it is with `changes` made to its picture: a child they send to the pool wears the sun suit. */
export const guardedWith = (label: string, scene: Scene, changes: readonly string[]): CheckedScene => ({
	...scene,
	guard: guardOf(label, { ...scene, text: changed(scene.text, changes) }),
});

const NOBODY = "There is nobody in the picture: no child, no adult.";
/**
 * Those who make a place what it is, such as travellers, when the child of the bank is not there. A picture with a clear
 * subject is about that child, so they are scenery, other children too. Told only to be small, they were often children
 * who shop or take the train alone.
 */
const ITS_OWN_PEOPLE =
	"The people of the place are part of its background: few, small because they are far from us, fully dressed, each " +
	"with other hair and other clothes, and busy with what one does there. Unless the scene says otherwise, they are " +
	"mostly adults, and nobody stands out as if the picture were about them.";
const PLACE_RULES = [
	"The place or the object is the main subject, large in the frame, and recognised at a glance.",
	"Show only what is needed to recognise it.",
];

/** Whether a scene without the child has people of its own: a station is not one without its travellers. */
export const hasItsOwnPeople = ({ text, withCharacter, guard }: CheckedScene): boolean =>
	!withCharacter && guard !== "nobody" && showsSomeone(text);

const WHOLE_CHILD = [
	"The child is whole, with the face visible unless the scene shows the child from behind.",
	"The child has exactly two arms and two hands.",
	"The child is fully dressed.",
];

/** The rules of a place or an object with the child, who is there to make it understood: the recipe's are for actions. */
const HELPED_RULES = {
	place: [
		"The place is the main subject: it fills most of the picture and is recognised at a glance.",
		"The child is smaller than the place, and hides nothing that tells what it is. What the child holds or does is easy to see.",
		"Show only what is needed to recognise the place and what the child does there.",
		"Anyone else is fully dressed, looks different from the child, and is less visible.",
		...WHOLE_CHILD,
	].join("\n"),
	object: [
		"The object is the main subject: whole, as large as the scene allows, and recognised at a glance.",
		"The child only shows what it is for, and hides nothing that tells what it is.",
		"Show only that object, the child, and what the scene names.",
		...WHOLE_CHILD,
	].join("\n"),
} as const;

const ALWAYS = "No text, no letters and no numbers anywhere. One single picture, square, on a plain background.";

/** What has a picture of its own on it, which a child would name instead of what the card means. */
const HAS_A_PICTURE =
	/\b(?:screens?|televisions?|tvs?|tablets?|computers?|phones?|cinema|cartoons?|films?|books?|pages?|posters?|paintings?)\b/i;
const QUIET_PICTURE =
	"Anything shown on a screen, a page, a cover or a wall is pale, soft and simple, and never stands out: no character, " +
	"no animal and no face there, unless the scene names one, and then small. The people and what they do are seen first.";

const COVERED =
	"The sun suit is one single piece of one colour, from the neck to the elbows and the knees, and nothing is worn over " +
	`it: ${HIDDEN} are covered. No other swimwear, and nobody else in the picture.`;

/** A bank is learned by its pictures: the same clothes each time, down to their colours. */
const SAME_CLOTHES =
	"The child wears exactly the clothes named for the character, in the same shapes and colours as in every other " +
	"picture, with nothing added but what the scene names.";

/** And the same family, whose people otherwise have another face and another jumper each time. */
const SAME_ADULT =
	"The adult the scene describes is of the child's family, and is the same person in every picture: exactly that hair " +
	"and exactly those clothes, in those colours.";
const SAME_SIBLING =
	"The other child the scene describes is of the same family, and is the same in every picture: exactly that age, that " +
	"hair and those clothes, fully dressed. That child is not the one of the reference picture: never the same face, " +
	"hair or clothes, and a little less in view.";

/**
 * A body as it is at that age: some models draw a doll's head on it. Not one of the recipe's rules, which a version
 * keeps as they were: this reaches the banks that are there already.
 */
const BODY =
	"Proportions: the child has the true body of a child of that age, with a head of natural size, slim limbs, small " +
	"hands and feet.";
const EVERY_BODY = `${BODY} Everyone else has the true body of their own age too: adults are about seven heads tall.`;

/** Nobody is cut, and the margin is narrow: with a wide one, the child is drawn small. */
const WHOLE_IN_FRAME =
	"Everyone in front is whole in the frame, never cut by its edge, unless the scene asks for a closer view, such as from " +
	"the waist up. The drawing stays large, with only a narrow white margin all around.";

/** The pictures that may go with a request, in the order they are sent, which is how the request names them. */
const SENT = ["model", "portrait", "photo", "drawing", "style"] as const;
type Sent<T> = { [name in (typeof SENT)[number]]?: T | undefined };

/** The pictures that go with a request, in the order `picturePrompt` and `characterPrompt` name them. */
export const inOrder = <T>(sent: Sent<T>): T[] => SENT.flatMap((name) => sent[name] ?? []);

/** What a request calls each of the pictures `sent` with it: its place among them. */
function placesOf(sent: Sent<unknown>): (name: keyof Sent<unknown>) => string {
	const there = SENT.filter((name) => sent[name]);
	return (name) => {
		if (there.length === 1) {
			return "attached";
		}
		return name === "style" ? "last" : (["first", "second", "third"][there.indexOf(name)] ?? "last");
	};
}

/** A page of the app's own book (`style.ts`), sent last. It may not take the place of what another picture gives. */
function matchStyle(called: ReturnType<typeof placesOf>, { model, photo }: With): string {
	const stays = (what: string, name: keyof Sent<unknown>) =>
		` ${what} is still the one of the ${called(name)} picture: only the way it is drawn comes from the last one.`;
	return (
		`The ${called("style")} picture is another page of the same book, for the style alone: match its line, its washes, ` +
		"its muted colours and its white background, and take nothing of what it shows." +
		(model ? stays("The composition", "model") : "") +
		(photo ? stays("The place or the object", "photo") : "")
	);
}

/** The pictures that go with a request for a picture, beside the child's portrait. */
export type With = { photo?: boolean; model?: boolean | "place"; style?: boolean };

/**
 * The request for a picture of `scene`, for a concept of `kind`. `photo` says that a photo of the real place or object
 * goes with it, `model` that a picture goes first which already shows the scene, with other people, or in a `place`
 * that may have changed too, and `style` that a page of the app's own book goes last.
 */
export function picturePrompt(
	recipe: { character: Character; style: string; rules: string },
	scene: CheckedScene,
	kind: Kind,
	{ photo = false, model = false, style = false }: With = {},
): string {
	const { character } = recipe;
	const swimming = scene.guard === "swimwear";
	const clothes = clothesIn(scene, character);
	const called = placesOf({ model, portrait: scene.withCharacter, photo, style });
	const first = called("model");
	const parts = ["Draw one illustration for a young child's picture bank."];
	if (model) {
		parts.push(
			`The ${first} picture already shows the scene below, as it looked before. Draw that picture again: the same ` +
				"composition, the same objects, the same angle and distance" +
				(scene.withCharacter
					? ", and the same pose for each one, with every hand where it is. The people are the ones described here, " +
						`with their own hair and their own clothes: nothing of the look of the people in the ${first} picture stays.`
					: ".") +
				(model === "place"
					? ` The place is the one the scene describes, with its own things, shapes and colours, wherever the ${first} picture differs.`
					: ""),
		);
	}
	if (scene.withCharacter) {
		const kept = inOtherClothes(scene)
			? "the same face and the same hair, in the clothes named here and not in those of the reference."
			: "the same face, the same hair and the same clothes.";
		parts.push(
			`Character: ${character.description}, in ${clothes}. This is the child of the ${called("portrait")} picture, the reference: keep ${kept} ` +
				`Take ${model ? `the pose from the ${first} picture and the expression from the scene` : "the pose and the expression from the scene"}, not from the reference.`,
		);
	}
	if (photo) {
		parts.push(
			`The ${called("photo")} picture is a photo of the real place or object: draw that one, ` +
				"with its shape and its colours, in the style below. Leave out anyone who is in the photo.",
		);
	}
	parts.push(`Scene: ${wordsFor(scene, character)}`);
	parts.push(`Style: ${recipe.style}`);
	const withChild = kind === "place" || kind === "object" ? HELPED_RULES[kind] : recipe.rules;
	const rules = [
		...(scene.withCharacter
			? [withChild, SAME_CLOTHES]
			: [hasItsOwnPeople(scene) ? ITS_OWN_PEOPLE : NOBODY, ...PLACE_RULES]),
		...(scene.withCharacter && hasRelative("adult", scene.text) ? [SAME_ADULT] : []),
		...(scene.withCharacter && hasRelative("sibling", scene.text) ? [SAME_SIBLING] : []),
		...(swimming ? [COVERED] : []),
		// One drawn from a picture keeps what that picture shows.
		...(!model && HAS_A_PICTURE.test(scene.text) ? [QUIET_PICTURE] : []),
		ALWAYS,
	];
	parts.push(`Rules:\n${rules.join("\n")}`);
	if (scene.withCharacter) {
		// One drawn from a picture keeps its distance, whoever its edge cuts.
		parts.push(model ? EVERY_BODY : `${EVERY_BODY} ${WHOLE_IN_FRAME}`);
	}
	if (style) {
		parts.push(matchStyle(called, { model, photo }));
	}
	return parts.join("\n\n");
}

/**
 * The request that changes one picture: the first one sent with it. The reference follows when it shows the child. It
 * says what a person `asked` for, and the `repair` of its faults. `revised` says that the scene is the one of the
 * picture once it is changed, and not the one it had before.
 */
export function fixPrompt(
	recipe: { character: Character; style: string },
	scene: CheckedScene,
	{ asked, repair = "", revised = false }: { asked?: string; repair?: string; revised?: boolean },
): string {
	const { character } = recipe;
	const swimming = scene.guard === "swimwear";
	const instruction = [
		asked === undefined ? "" : `change this, which the family asks for: ${JSON.stringify(asked)}.`,
		repair,
	]
		.filter((part) => part !== "")
		.join(" Also, ");
	const parts = revised
		? [
				`In the first picture, ${instruction}`,
				`Once it is changed, the picture shows this: ${wordsFor(scene, character)}`,
				"Draw the change plainly, even where it moves people or things to another place, or shows the place from the " +
					"inside. All that it does not touch stays exactly as it is in the first picture: the place, the angle and the " +
					"distance, the things, the people with their faces, their hair and their clothes, and the colours.",
			]
		: [`Keep everything in the first picture identical, but: ${instruction}`];
	if (scene.withCharacter) {
		const kept = inOtherClothes(scene) ? "face and hair. The child is" : "face, hair and clothes:";
		parts.push(
			`The second picture is only the reference for the child's ${kept} ${character.description}, in ${clothesIn(scene, character)}. ` +
				`Its smile and its pose are not to copy${revised ? ". " : ": both stay as they are in the first picture, unless the change is about them. "}` +
				`The child has exactly two arms and two hands, and is fully dressed.${swimming ? ` ${COVERED}` : ""}`,
		);
	} else {
		// Someone may come in with what is asked, or leave: a scene written again for it says which. A repair speaks of the
		// child even when they are not there.
		const comesIn = !revised && scene.guard !== "nobody" && showsSomeone(asked ?? "");
		const someone = hasItsOwnPeople(scene) || comesIn;
		parts.push(someone ? "Everyone in the picture is fully dressed." : "There is nobody in the picture.");
	}
	if (!revised) {
		parts.push(`The picture shows this scene, but for that change: ${wordsFor(scene, character)}`);
	}
	parts.push(`Style: ${recipe.style}\n${ALWAYS}`);
	return parts.join("\n\n");
}

/**
 * The request for a new character's portrait. `drawing` says that a drawing of them goes with it, and `style` that a page
 * of the app's own book goes last.
 */
export function characterPrompt(
	character: Character,
	style: string,
	sent: { drawing?: boolean; style?: boolean } = {},
): string {
	const called = placesOf(sent);
	const parts = [
		"Draw the main character of a young child's picture bank. This picture will be the reference for all the others.",
		`Character: ${character.description}, in ${byDay(character)}. An invented child, who looks like no real person.`,
	];
	if (sent.drawing) {
		parts.push(
			`The ${called("drawing")} picture is a drawing of this character: keep their hair, their colours and their clothes, in the style below.`,
		);
	}
	parts.push(
		"Scene: the child stands facing us, relaxed, with a small smile, both arms down by the sides with a little space " +
			"between the arms and the body, the whole body visible from head to shoes, and nothing else in the picture.",
		`Style: ${style}`,
		`Rules:\nThe child has exactly two arms and two hands.\nThe child is fully dressed.\n${ALWAYS}`,
		`${BODY} The child fills most of the height of the picture, with only a narrow white margin all around.`,
	);
	if (sent.style) {
		parts.push(matchStyle(called, {}));
	}
	return parts.join("\n\n");
}
