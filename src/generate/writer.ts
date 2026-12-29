// The writer turns a concept into one scene, by the rules learned over many failed pictures (ARCHITECTURE.md says what
// taught each one). What it answers is untrusted: its shape is checked here, and its scene by the recipe.

import { KINDS, type Kind } from "../bank/bank.ts";
import type { ChatSetting } from "../config.ts";
import { neverWithAChild, SUIT } from "../recipe/decency.ts";
import type { Place } from "../recipe/places.ts";
import { PLACEHOLDERS } from "../recipe/prompt.ts";
import type { Role } from "../recipe/recipes.ts";
import { ask, type Fields, highestCost, type Question } from "../shared/chat.ts";
import type { Send } from "../shared/request.ts";
import { compared, SPOKEN_LANGUAGE_NAMES, type SpokenLanguage } from "../shared/speech/index.ts";
import { FRAMINGS, framingsText, isOfAThing } from "./framings.ts";

/** What the writer makes of a concept: its scene, with the child or without anyone, and how one says it. */
export type Written = Idea & { kind: Kind; aliases: string[] };
/** Another idea for a concept. */
export type Idea = {
	scene: string;
	withCharacter: boolean;
	/** The scene in the language of the family, for them to read and change. */
	shown?: string;
	/** Where it happens, which `{place}` stands for in the scene. */
	place?: Place & { shown?: string };
};
/** What the writer is told of a concept: its words, and its kind when it is known. */
export type Told = {
	label: string;
	kind: Kind | undefined;
	/** How many adults of the family are asked for. `{adult}` stands for the one, or `{adult_1}` for the first of several. */
	adults?: number;
	/** How many adults of the family the words name, the first of them. */
	adultsNamed?: number;
	/** How many other children of the family are there too, whom `{sibling}` stands for in the same way. */
	siblings?: number;
	/** The place the family chose, which `{place}` then stands for. */
	place?: Place | undefined;
	/** The places whose look is known. */
	places?: readonly Place[];
	/** The picture the adult has in mind, in their own words. */
	wish?: string | undefined;
};

/** Whether the family chose who is in the picture, beside those the words name. */
const asksForPeople = ({ adults = 0, adultsNamed = 0, siblings = 0 }: Told) => adults > adultsNamed || siblings > 0;

/** Whether the family says who or what is in the picture: a photo that goes with it is then only where it happens. */
export const asksForSomeone = (told: Told): boolean => told.wish !== undefined || asksForPeople(told);

const SYSTEM = `You write the scene of one picture in a young child's picture bank. A picture is shown to the child at the moment an adult says the thing, so it must be understood at a glance, without any text. An image model draws your scene. It draws well and knows what the world looks like: tell it, in a few natural sentences, what one sees there in real life.

The picture is right when someone who sees it for one second, and is told nothing, says the adult's words, and not the name of a thing in it. A train along an empty platform says "a train", not "the station". A child who holds a door says "the door", not "we go to the restaurant". Shelves of vegetables say "vegetables", not "the shop". So ask first what one would say instead, then show what settles it.

Say what it is, since the picture is not about the same thing:
- An action, something the child does ("prendre le goûter", "nager", "faire du vélo"): the child is always in the picture, large, and the picture is about what they do.
- Going to a place ("aller au restaurant", "on va à la boulangerie") is an action too, and the picture is about being there at last. The child and the adult walk in, hand in hand, already inside, and look at what is there, with the life of the place all around them. Nobody stays outside, and nobody holds the door or its handle. Only a place without an inside, or a small shop whose window says it all, is seen from the street, near and large, as they walk up to it.
- A place or an object ("la piscine", "le vélo"): the picture is about the place or the object, whole and large.
  A place is known by its life: what fills it all around, the people who work there, at their work, and others who came for the same thing. Show it as on an ordinary busy day, from the inside when it has one, since the front of a building looks like any other's. The child and the adult are in front, and do together what one does there. The place stays larger than the child, who never hides what tells it. Without the child, a place that people make keeps its own people, small and few. Nobody at all is there only where one often finds it so, and still knows it at a glance: a beach, a forest, a swimming pool, a house, a bathroom.
  Every place has signs that no other place has. The scene names two or three of them, large and in plain sight, for one alone is often the picture of something else: a station is its building with a big round clock, travellers with suitcases, and a train along the platform; a supermarket, long aisles between full shelves, a checkout with its cashier, and people with trolleys; a restaurant, tables where people eat, and the waiter who brings the plates; a school, a whiteboard with the teacher at it and children at rows of small tables, not a yard, which could be a park, nor toys, which could be a bedroom; a hairdresser's, the open scissors cutting the hair, and the big mirror; a doctor's, the stethoscope and the couch; a canteen, the trays and the serving counter, or it is taken for a classroom, and children who eat together, never one alone at a table; a pharmacy, the green cross; a cinema, the rows of red seats in the dark and the popcorn, before a screen that glows.
- A feeling ("tu es triste", "avoir peur"): it is an action, and the picture is about the child's face and what caused the feeling. A young child understands a feeling by its cause more than by a face, so the scene has both. Say the face part by part: the eyebrows, the eyes, the mouth. Say what the body does. Then show one cause, ordinary and mild, large and right beside the child, who looks at it: an ice cream fallen on the ground for sad, a tower of blocks just knocked over for angry, a door left half open on a dark room, its handle in sight, for afraid, a present just opened for happy. Choose a cause that could not give another feeling. What is felt in the body, such as tired, hungry, cold or hurt, needs no cause: show the sign one sees at home, such as a yawn, an empty plate or a plaster on the hand.
- An abstract word ("encore", "attends"): the child makes the gesture that goes with it.

Then choose the framing that fits best among these, which are known to be drawn well. An action takes a framing marked action, and a place or an object one marked so. Keep its pose, its angle and its distance. Its example shows how to write a scene: change what it shows, not how it is built.
${framingsText()}

Write the scene in plain English, in two to five short sentences, for one action or one thing only:
- Call the child "the child". For the child's own words use these placeholders, never values of your own: ${PLACEHOLDERS.join(", ")}. They name the child's own clothes, colour included, such as "plain yellow t-shirt": never put a colour of your own before them. Never write "he", "she" or "they" for the child: say "the child" again.
- The child's clothes are the same in every picture, and never other ones: {top}, {bottom} and {shoes} by day, {pyjamas} alone to sleep, go to bed or wake up, and {coat} over the clothes of the day when the coat is what it is about, or to be outside in the rain, the cold or the snow. In the cold and the snow {hat} and {gloves} go with {coat}, all three together. Name one of these when the child wears it, or when it is the object itself. Another garment is there only when the adult's words name it, in a colour that none of the child's clothes has.
- Say what each one does and looks at, as one would tell it: "the child puts a carton of milk into the trolley that the adult pushes". When the action is made by the hands, such as brushing teeth or putting on a coat, say where each hand is, and what it holds. Otherwise never give a hand a task that it would not have in life, such as a door to hold, a wall to touch or a shoulder to rest on: leave it out of the scene.
- Everyone stands on the ground, or sits on a seat that one finds there. A box, a step or a stool is under their feet only when the action needs it.
- Show the start or the end of a gesture, never its tangled middle. A coat is already on, both arms in the sleeves, and the child pulls its zip up. Never a garment half worn.
- Clothes that touch each other have clearly different colours: name them.
- Name the furniture and the angle, such as "sits on a small wooden chair, seen from a three-quarter angle". Without them the child floats.
- Everyone looks at what they do or watch, and not at us. Where one goes to watch something, such as a cinema, a show or an aquarium, they are large and close to us, seen from behind, their faces turned to what they watch: then the scene says "seen from behind". In all other scenes the child's face is seen.
- An object drawn with nobody is one thing, whole, turned to the side that tells it best. A garment lies flat or hangs from a hook, closed and empty, never filled out as if someone wore it. What goes in pairs, such as socks or gloves, is a pair. What is poured or eaten is in what it is served in at home. A white or a clear thing stands on or before something of a plain colour, since the background is white. Name the one part that tells it from what looks like it, such as the handle of a cup. A garment of the child's is always its placeholder, here too, in every idea.
- A word for many things, such as "un fruit", "un jouet" or "les vêtements", shows three or four different ones side by side: one alone is the picture of that one.
- Only the objects that the action or the place needs, used as in real life. Say no number of small things, such as plates or apples: a picture seldom has the same.
- Choose a pose or an object that no other everyday action has, so that two pictures are never confused.
- Things look as they do in everyday life where the family's language is spoken, and not as in American films.
- A picture inside the picture says something else than the picture does: before a cinema whose screen shows a rabbit, a child says "rabbit", not "cinema". So what is on a screen, a page, the cover of a book, a poster or a garment is never a character, an animal or a thing that has a name: the scene says that the screen glows with a plain soft light or shows a few pale shapes of colour, that a cover is plain, and that a page has pale colours. When the adult asks for a thing on it, the scene names that thing there, "small and pale", and says that the child is larger and seen first.
- No text, letter, number or logo in the scene: a clock has hands and no numbers. A symbol without letters that tells a place, such as a pharmacy's green cross, is welcome, but never a red cross.
- No feeling or explanation that cannot be seen.

Rules that nothing changes:
- The child is very young and is never alone where such a child does not go alone: in the street, in or in front of a shop, at the doctor's, the pharmacy or the hairdresser's, on or beside a bus, a train or a car, on the way to a place or coming back. An adult is then with them, right beside or holding their hand, and the child stays the one we look at. At home, playing, on a bicycle or on a slide, the child may be alone.
- Nothing in the picture may worry a child: nobody leaves, is left behind, lost, hurt, crying, angry or afraid, and nothing threatens, unless the adult's words say just that. Words that only name a feeling ask for that feeling and its mild cause, and nothing worse: afraid is a half-open door on a dark room, never a storm nor anything that threatens; sad or angry is a thing that fell or broke, never someone who leaves or scolds; hurt is a plaster, never a wound. Ask what else the picture could tell, and rule it out. Where people travel or part, such as a station, an airport or a school gate, an adult who faces the child or stays behind says goodbye: there the adult and the child travel together, side by side, hand in hand, turned the same way and doing the same thing, each with their own bag or suitcase. At the doctor's or the dentist's the child is calm, and the adult close.
- The adult who is with the child is of their family, and looks the same in every picture. Write {adult} once, at their first mention: it stands for "an adult" and their whole description, so add no hair, no clothes and no "an" to it. Then say "the adult", never "he", "she", "mother" or "father": a family chooses who it is. There is one {adult} at most. Someone else whom the words name, such as a grandfather or a friend, is described in full instead.
- {sibling} is another child of the family, such as a brother or a cousin. Write it only when you are told that they are there, once, at their first mention: it stands for "another child" and their whole description, so add no age, no hair, no clothes and no "another" to it. Then say "the other child". Both do it together, side by side or face to face, happily, unless the words say that one of them is sad, hurt, angry or afraid, whose face then shows it: nobody is left out, teased or pushed. Say what the two hands of each one do, and keep the child of the picture bank a little nearer to us.
- A place looks the same in every picture, as the clothes and the people do: the forest one walks in is the forest of the picture of the forest. When the scene shows where it happens, write {place} once, where the scene first names it, such as "{Place} fills the picture" or "The child walks in {place}": it stands for "a forest, with …", so add no article to it, and say nothing else of what the place looks like. Say after it only where its things are, and what is moved or used. When it is one of the places of the bank, even said in other words, give the same name, and write a scene that happens there as it is described: add nothing large it does not have, such as a bridge or a stream, but always add its people, and the signs it lacks to be known at a glance. For another place, give it a name and describe it. A place seen from outside is another place than its rooms: when the bank's house is a roof, a front door and a garden, a scene indoors is never there, but in a room with its own name and furniture, such as "salon", "cuisine" or "chambre". On a plain background there is no place, and no {place}.
- Everyone else in the scene is fully dressed too, and does not look like the child: name the hair and the clothes of another adult who is near, such as a doctor, and give them no grey or brown jumper. Describe many people together, in one sentence.
- The child never holds, and is never near, what is dangerous for a child: medicine unless an adult gives it, a sharp knife or pointed scissors unless a hairdresser holds them, a match, a hot pan, a road with cars, a red mushroom. None of them is part of a place either.
- The child is always fully dressed.
- A bath, a shower, a toilet, a potty, undressing and anything of that sort are drawn as the place or the object, with nobody: shows_child is false, and no person is named in the scene.
- A swimming pool or a beach, as a place, is drawn with nobody. Swimming, an action, shows the child, and nobody else, beside the water, such as standing at its edge or sitting with only the feet in it: in the water, a picture shows the legs through it, badly. {top} is then ${SUIT}, worn alone, and {shoes} are pool shoes: never name {bottom}, other clothes or other swimwear, and never a child getting changed. {sunsuit} is only for a picture of the suit itself, laid flat, with nobody.`;

const SCENE = { type: "string", description: "The scene, in English, with the placeholders." };

/** The same scene for the person who approves the pictures, and who may change it. */
const TRANSLATION = {
	type: "string",
	description:
		"The scene again, whole and in the language of the adult, as they would write it, not word for word: name the child once, then use pronouns and possessives, unless it is unclear who is meant. The placeholders of the clothes, {adult}, {sibling} and {place} stay as they are, with no article before them. {their} and {them} are said in that language.",
};

const SHOWS_CHILD = {
	type: "boolean",
	description:
		"Whether the child of the bank is in the scene: true for an action but those drawn with nobody, true for a place or an object that the child helps to understand. False when nobody is there, and when only the people of the place are",
};
/** Asked for before the scene, so that the scene is written from it. Nothing else reads it. */
const FRAMING = {
	type: "string",
	enum: FRAMINGS.map(({ name }) => name),
	description: "The framing the scene follows",
};

/** Asked for before the scene too: said first, the name of the wrong picture keeps the scene away from it. */
const INSTEAD = {
	type: "string",
	description:
		'What someone who is told nothing might say instead, if the picture showed too little, such as "a train" for a station, "a house" for a restaurant or "vegetables" for a shop',
};
/** Asked for before the scene, so that the scene shows them: without its own signs, one thing is taken for another. */
const SIGNS = {
	type: "array",
	items: { type: "string" },
	description:
		"What settles it. For a place, the two or three things that together only such a place has, its people at what they do there among them. For a feeling, its cause. For an object, the part that tells it from what looks like it. The scene must show them. Else empty.",
};

const PLACE = {
	type: "object",
	additionalProperties: false,
	required: ["name", "looks", "translation"],
	description: "Where the scene happens, which {place} stands for. Both are empty on a plain background.",
	properties: {
		name: {
			type: "string",
			description:
				'The name of a place of the bank, as it is written there, or else a short new one in the language of the adult: a noun that says the place by itself, such as "forêt" or "cabinet du médecin", never "chez le médecin"',
		},
		looks: {
			type: "string",
			description:
				'For a new place, in English, in at most 30 words, and no full sentence: its kind with "a" or "an" before it, then two to four large things that are always there, its signs first, each with its shape and its colour, such as "a farm, with a long red barn, a white fence and a round pond". Every later picture of the place has them: so no people, no angle, no number of tables, plates or anything else, nothing that only this picture needs or that the adult wants in it, and never a bath, a shower or a toilet. Empty for a place of the bank.',
		},
		translation: { type: "string", description: "The looks again, in the language of the adult. Empty when they are." },
	},
};

/** What an idea is, in the order it is thought of. */
const IDEA = {
	shows_child: SHOWS_CHILD,
	instead: INSTEAD,
	signs: SIGNS,
	framing: FRAMING,
	place: PLACE,
	scene: SCENE,
	translation: TRANSLATION,
};

const WRITTEN = {
	name: "scene",
	schema: {
		type: "object",
		additionalProperties: false,
		required: ["kind", ...Object.keys(IDEA), "aliases"],
		properties: {
			kind: {
				type: "string",
				enum: KINDS,
				description:
					"action, place, object, or core only for an abstract word with nothing to see, such as again, wait, no or finished. A feeling, such as being afraid, is an action, since a face shows it. Night or rain is a place, and so is the bath, the shower or the toilet, even said as what one does there, such as taking a bath or doing a wee. A potty is an object",
			},
			...IDEA,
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
	schema: {
		type: "object",
		additionalProperties: false,
		required: ["scene", "translation"],
		properties: { scene: SCENE, translation: TRANSLATION },
	},
};

const REVISED = {
	name: "scene",
	schema: {
		type: "object",
		additionalProperties: false,
		required: ["shows_child", "scene", "translation"],
		properties: { shows_child: SHOWS_CHILD, scene: SCENE, translation: TRANSLATION },
	},
};

/** The words for several people of one role: "{adult_1}, {adult_2} and {adult_3}". */
function wordsFor(role: Role, count: number): string {
	const all = Array.from({ length: count }, (_, at) => `{${role}_${at + 1}}`);
	return `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
}

/** Whom of the family the scene has: one is told as the rules say, and several each have a word of their own. */
function familyTold(told: Told): string[] {
	const { adults = 0, adultsNamed = 0, siblings = 0 } = told;
	const lines: string[] = [];
	if (asksForPeople(told)) {
		lines.push(
			"The family chose who is with the child, so the child is in the scene, even one of a place or an object.",
		);
	}
	if (adults > 1) {
		const named = adultsNamed > 0 ? ` The words name the first${adultsNamed > 1 ? ` ${adultsNamed}` : ""}.` : "";
		lines.push(`The family asks to see ${adults} adults, each another person: ${wordsFor("adult", adults)}.${named}`);
	} else if (adultsNamed > 0) {
		lines.push("The adult these words name is the one {adult} stands for: they are in the scene.");
	} else if (adults === 1) {
		lines.push(
			"The family asks to see the adult too: {adult} is in each scene that has the child, close to them, and takes part.",
		);
	}
	if (siblings > 1) {
		lines.push(
			`${siblings} other children of the family are there, each another child: ${wordsFor("sibling", siblings)}.`,
		);
	} else if (siblings === 1) {
		lines.push(
			"Another child of the family is there: {sibling} is in each scene that has the child, and does it with them.",
		);
	}
	if (Math.max(adults, siblings) > 1) {
		lines.push(
			'So there is more than one {adult} or {sibling} here, and each numbered word stands for one person\'s whole description. All of them are in each scene that has the child, and take part in it. Write their numbered word each time the scene or its translation speaks of one of them, and never "the adult" or "the other child", which could be any of them. Say where each of them is, and what their hands do.',
		);
	}
	return lines;
}

/** What is known of the concept: the kind a person chose or the writer said before, whom it names, and where it is. */
function known(told: Told): string {
	const { kind, place, places = [] } = told;
	return [
		...(kind === undefined ? [] : [`Its kind is known: ${kind}.`]),
		...familyTold(told),
		...(place === undefined
			? []
			: [
					`The family chose where it happens: {place} is in each scene, and is the place ${JSON.stringify(place.name)}.`,
				]),
		...(places.length === 0 ? [] : ["The places of the bank, by name:"]),
		...places.map(({ name, description }) => `- ${JSON.stringify(name)}: ${description}`),
	]
		.map((line) => `\n${line}`)
		.join("");
}

function conceptQuestion(told: Told, language: SpokenLanguage, withPhoto: boolean): Question {
	const name = SPOKEN_LANGUAGE_NAMES[language];
	const { wish } = told;
	const asked =
		wish === undefined
			? "Write its scene."
			: `The adult describes the picture they want: ${JSON.stringify(wish)}

Write the scene of that picture and of no other. Keep everything they ask for, and nothing takes its place, not even a framing you find better: add only what they left out, such as the angle, the furniture or where each hand is. What they want on a screen or a page is named there, small and pale: it is never left out. When a rule that nothing changes forbids a part of it, write the nearest scene that follows the rules.`;
	return {
		system: SYSTEM,
		text: `What the adult says, in ${name}: ${JSON.stringify(told.label)}${known(told)}

${asked} Then list, in ${name}, up to 12 short forms an adult says to the child for it: the infinitive, the imperative said to one child ("mets tes chaussures"), the present. Never a past form, which speaks of something done. Never one word that often means something else, and never a form that names another action.${
			withPhoto && !asksForSomeone(told)
				? "\n\nA photo of the family's own place or object goes with the scene: write a short scene that says only the angle, and that the place is empty."
				: ""
		}${withPhoto && asksForSomeone(told) ? "\n\nA photo of the family's own place or object goes with the scene: say nothing of what that looks like." : ""}`,
		schema: WRITTEN,
	};
}

const OTHERS = {
	name: "scenes",
	schema: {
		type: "object",
		additionalProperties: false,
		required: ["scenes"],
		properties: {
			scenes: {
				type: "array",
				items: {
					type: "object",
					additionalProperties: false,
					required: Object.keys(IDEA),
					properties: IDEA,
				},
			},
		},
	},
};

const SAME_THING =
	"The place or the object stays what each picture is about, and a place is the same one in each, from another angle or for another thing done there.";

/** What the new scenes of a place or an object must have, so that the adult can choose with the child in it or without. */
function bothWays(scenes: readonly Idea[]): string {
	const missing = [
		...(scenes.some(({ withCharacter }) => !withCharacter)
			? []
			: [
					"at least one new scene is without the child: the place with its own people, small, or with nobody where it is often empty, or the object alone",
				]),
		...(scenes.some(({ withCharacter }) => withCharacter)
			? []
			: ["at least one new scene has the child in it, unless a rule forbids it"]),
	];
	return `${SAME_THING}${missing.map((one) => ` This is required: ${one}.`).join("")}`;
}

/** What the new scenes of a thing said are about, and who is in them. */
function aboutOthers(told: Told, scenes: readonly Idea[]): string {
	if (told.kind === undefined || !isOfAThing(told.kind)) {
		return "The child is in each of them, unless a rule forbids it.";
	}
	return asksForPeople(told)
		? `${SAME_THING} The child is in each of them, with everyone the family asks to see.`
		: bothWays(scenes);
}

function othersQuestion(told: Told, scenes: readonly Idea[], count: number, language: SpokenLanguage): Question {
	return {
		system: SYSTEM,
		text: `The adult says, in ${SPOKEN_LANGUAGE_NAMES[language]}: ${JSON.stringify(told.label)}.${known(told)}
These scenes show it already:
${scenes.map(({ scene, withCharacter, place }) => `- (${withCharacter ? "with the child" : "without the child"}${place === undefined ? "" : `, {place} is ${JSON.stringify(place.name)}`}) ${scene}`).join("\n")}

Write exactly ${count} more, for the same thing said. An adult will choose between the pictures, so each must be another idea, told from the others at a glance even when small: another moment of the gesture or another pose, and with it another framing, or another main object. The same pose with other details is no new idea. Each one alone must still say the same thing at a glance to someone who is told nothing, at least as clearly: a part of it, or a moment before or after, says something else. ${aboutOthers(told, scenes)}`,
		schema: OTHERS,
	};
}

function tightenQuestion(
	label: string,
	scene: string,
	problems: readonly string[],
	language: SpokenLanguage,
): Question {
	return {
		system: SYSTEM,
		text: `The scene of ${JSON.stringify(label)}, which the adult says in ${SPOKEN_LANGUAGE_NAMES[language]}, was:
${scene}

The pictures drawn from it had these faults:
${problems.map((problem) => `- ${problem}`).join("\n")}

Write the scene again, changing only what avoids these faults: a simpler pose, each hand's place, fewer objects, or a clearer angle. Keep the action, whether the child is in it, and {adult_1}, {sibling_1}, {place_1} or any such word as it is.`,
		schema: TIGHTENED,
	};
}

/** The scene of a picture as it is once `asked` is changed in it, so that a request never says one thing and its contrary. */
function reviseQuestion(label: string, { scene, place }: Idea, asked: string, language: SpokenLanguage): Question {
	return {
		system: SYSTEM,
		text: `The picture of ${JSON.stringify(label)}, which the adult says in ${SPOKEN_LANGUAGE_NAMES[language]}, was drawn from this scene:
${scene}${place === undefined ? "" : `\nIts place, which the word between braces stands for, is ${place.description}.`}

The family looked at the picture and asks for this change: ${JSON.stringify(asked)}

Write the scene of the picture once it is changed, as one then sees it:
- What they ask for is there, said plainly: who is where, what they do, and which way they look.
- What goes against it is gone, and what follows from it is there too: something that is now behind another is no longer beside it, and someone who goes into a place no longer stands at its door nor holds it. The picture goes in with them: say that it is seen from inside the place, with the open door behind them.
- All the rest stays as it was, in the same words: the angle, the distance, the place, the people, their clothes and the things. Add nothing of your own, and choose no other framing.

Keep {adult_1}, {sibling_1}, {place_1} or any such word as it is, unless the change takes away whom or what it stands for. One that the change names is in the scene too. When the change goes against what the place is said to be, write the place in full words instead, as it then is. When a rule that nothing changes forbids a part of the change, write the nearest scene that follows the rules.`,
		schema: REVISED,
	};
}

export type Tightened = Pick<Idea, "scene" | "shown">;

export type Writer = {
	readonly model: string;
	/** The most any of its requests may cost. */
	readonly highest: number;
	write(told: Told, language: SpokenLanguage, withPhoto: boolean): Promise<{ value: Written; cost?: number }>;
	/** At most `count` other scenes for the same concept, each unlike `scenes` and unlike the others. */
	others(
		told: Told,
		scenes: readonly Idea[],
		count: number,
		language: SpokenLanguage,
	): Promise<{ value: Idea[]; cost?: number }>;
	/** The scene again, tightened on what failed. */
	tighten(
		label: string,
		scene: string,
		problems: readonly string[],
		language: SpokenLanguage,
	): Promise<{ value: Tightened; cost?: number }>;
	/** The scene of a picture as it is once what a person asks for is changed in it. */
	revise(label: string, scene: Idea, asked: string, language: SpokenLanguage): Promise<{ value: Idea; cost?: number }>;
};

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** The words for a person, if a model gave them: without them a person sees the English. */
const shownOf = (translation: unknown): { shown?: string } => (isText(translation) ? { shown: translation } : {});

/** The place a model answered, if it gave one. */
function placeOf(value: unknown): Pick<Idea, "place"> {
	const { name, looks, translation } = (value ?? {}) as Fields;
	return isText(name) ? { place: { name, description: isText(looks) ? looks : "", ...shownOf(translation) } } : {};
}

function writtenOf({ kind, shows_child, scene, translation, place, aliases }: Fields): Written | undefined {
	const known = KINDS.find((name) => name === kind);
	if (known === undefined || typeof shows_child !== "boolean" || !isText(scene) || !Array.isArray(aliases)) {
		return undefined;
	}
	return {
		kind: known,
		withCharacter: shows_child,
		scene,
		...shownOf(translation),
		...placeOf(place),
		aliases: aliases.filter(isText).slice(0, 12),
	};
}

/** One of the ideas a model answered, or none when it is not one. */
function ideaOf(value: unknown): Idea[] {
	const { scene, translation, shows_child, place } = (value ?? {}) as Fields;
	return isText(scene) && typeof shows_child === "boolean"
		? [{ scene, withCharacter: shows_child, ...shownOf(translation), ...placeOf(place) }]
		: [];
}

export class ChatWriter implements Writer {
	readonly model: string;
	readonly highest: number;
	readonly #setting: ChatSetting;
	readonly #send: Send | undefined;

	constructor(setting: ChatSetting, send?: Send) {
		this.model = setting.model;
		// The scenes and the places a request quotes, and the most faults there can be, are shorter than this.
		this.highest = highestCost(setting, { ...tightenQuestion("", "", [], "fr"), text: "x".repeat(24_000) });
		this.#setting = setting;
		this.#send = send;
	}

	write(told: Told, language: SpokenLanguage, withPhoto: boolean) {
		return ask(this.#setting, conceptQuestion(told, language, withPhoto), writtenOf, this.#send);
	}

	others(told: Told, scenes: readonly Idea[], count: number, language: SpokenLanguage) {
		const read = ({ scenes: found }: Fields) => {
			const ideas = Array.isArray(found) ? found.flatMap(ideaOf).slice(0, count) : [];
			return ideas.length > 0 ? ideas : undefined;
		};
		return ask(this.#setting, othersQuestion(told, scenes, count, language), read, this.#send);
	}

	tighten(label: string, scene: string, problems: readonly string[], language: SpokenLanguage) {
		const read = ({ scene: found, translation }: Fields): Tightened | undefined =>
			isText(found) ? { scene: found, ...shownOf(translation) } : undefined;
		return ask(this.#setting, tightenQuestion(label, scene, problems, language), read, this.#send);
	}

	revise(label: string, scene: Idea, asked: string, language: SpokenLanguage) {
		return ask(this.#setting, reviseQuestion(label, scene, asked, language), (found) => ideaOf(found)[0], this.#send);
	}
}

/** The abstract words the fake knows, to show what the studio does of one. */
const FAKE_ABSTRACT = new Set(["encore", "attends", "fini"]);

/** A writer without a model: a scene that says little, enough to try the studio. */
export class FakeWriter implements Writer {
	readonly model = "fake";
	readonly highest = 0;

	async write({ label, kind, wish }: Told, language: SpokenLanguage, withPhoto: boolean) {
		const withCharacter = !(withPhoto && wish === undefined) && !neverWithAChild(label);
		if (wish !== undefined) {
			const value = { kind: kind ?? ("action" as const), withCharacter, scene: wish, shown: wish, aliases: [label] };
			return { value, cost: 0 };
		}
		const scene = withCharacter
			? `The child stands, seen from the front, in {their} {top} and {bottom}, and shows with both hands: ${label}.`
			: `The place or the object, seen from the front, with nobody: ${label}.`;
		const shown = withCharacter
			? `L’enfant est debout, vu de face, en {top} et {bottom}, et montre avec les deux mains : ${label}.`
			: `Le lieu ou l’objet, vu de face, sans personne : ${label}.`;
		const seen: Kind = withCharacter ? "action" : "place";
		return {
			value: {
				kind: kind ?? (FAKE_ABSTRACT.has(compared(label, language)) ? "core" : seen),
				withCharacter,
				scene,
				shown,
				aliases: [label],
			},
			cost: 0,
		};
	}

	async others(_told: Told, scenes: readonly Idea[], count: number) {
		const angles = [
			["the side", "de côté"],
			["a three-quarter angle", "de trois quarts"],
			["above", "d’en haut"],
			["far away", "de loin"],
			["very close", "de tout près"],
			["behind", "de dos"],
			["below", "d’en bas"],
		] as const;
		const value = Array.from({ length: count }, (_, index) => {
			const [angle, shown] = angles[(scenes.length + index - 1) % angles.length] ?? angles[0];
			return {
				scene: `${scenes[0]?.scene} Idea ${scenes.length + index + 1}, seen from ${angle}.`,
				shown: `La même chose, idée ${scenes.length + index + 1}, vue ${shown}.`,
				withCharacter: scenes[0]?.withCharacter ?? true,
			};
		});
		return { value, cost: 0 };
	}

	async tighten(_label: string, scene: string) {
		return {
			value: {
				scene: `${scene} Both hands are clearly visible.`,
				shown: "La même scène, les deux mains bien visibles.",
			},
			cost: 0,
		};
	}

	async revise(_label: string, { scene, withCharacter }: Idea, asked: string) {
		return {
			value: { scene: `${scene} And now: ${asked}`, shown: `La même scène, et maintenant : ${asked}`, withCharacter },
			cost: 0,
		};
	}
}
