// The recipe: its versions, the request it builds, and the rule that a drawn child is always covered.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Refused } from "../src/bank/refused.ts";
import { Database } from "../src/db/database.ts";
import { DEFECTS, repairOf } from "../src/generate/checks.ts";
import { FRAMINGS } from "../src/generate/framings.ts";
import { neverWithAChild, POOL_SHOES, showsSomeone, sunSuit } from "../src/recipe/decency.ts";
import { characterPrompt, fillScene, fixPrompt, picturePrompt, sceneOf, wordsFor } from "../src/recipe/prompt.ts";
import {
	addRecipe,
	characterOf,
	currentRecipe,
	RULES,
	recipeVersion,
	relativesOf,
	starterConcepts,
	starterRecipe,
	storedCharacter,
	useStarterRecipe,
} from "../src/recipe/recipes.ts";
import { keepWording, keptFrom, sceneShown, sceneTyped, shownIn, wordingOf } from "../src/recipe/wording.ts";
import { ADULTS, BY, SIBLINGS } from "./fixtures.ts";

const { character: child, style } = starterRecipe();
const character = { ...child, adults: ADULTS, siblings: SIBLINGS };
const recipe = { character, style, rules: RULES };
const undressed = (error: unknown) => error instanceof Refused && error.text === "notDressed";

test("changing the recipe makes a new version, and the one before stays as it was", () => {
	const db = new Database(":memory:");
	assert.equal(currentRecipe(db), undefined);
	assert.equal(useStarterRecipe(db, BY), 1);
	const first = currentRecipe(db);
	assert.ok(first);
	const changed = { ...first.character, top: "green jumper" };
	assert.equal(addRecipe(db, { character: changed, style, referenceId: first.referenceId, by: BY }), 2);
	assert.equal(currentRecipe(db)?.character.top, "green jumper");
	assert.deepEqual(recipeVersion(db, 1), first);
	assert.throws(() => db.run("UPDATE recipes SET style = 'other'"), /never changes/);
});

test("a scene takes the character's own words, so that it works with any character", () => {
	const other = { ...character, pronoun: "he" as const, shoes: "white trainers" };
	assert.equal(
		fillScene("The child ties {their} {shoes}. {Their} dog helps {them}. {other}", other),
		"The child ties his white trainers. His dog helps him. {other}",
	);
	assert.equal(fillScene("Then {they} look up.", other), "Then the child look up.", "one a writer makes up");
});

test("a request is built whole from the recipe and the scene, and the same way each time", () => {
	const scene = sceneOf("sauter", "The child jumps in {their} {shoes}.", true);
	const prompt = picturePrompt(recipe, scene, "action", false);
	assert.equal(prompt, picturePrompt(recipe, scene, "action", false));
	for (const part of [
		character.description,
		"yellow t-shirt",
		"The child jumps in her red shoes.",
		style,
		RULES,
		"No text",
	]) {
		assert.ok(prompt.includes(part), part);
	}
	assert.doesNotMatch(prompt, /[{}]|photo of the real/);
	const place = picturePrompt(recipe, sceneOf("piscine", "An empty swimming pool.", false), "place", true);
	assert.match(place, /There is nobody in the picture/);
	assert.match(place, /The attached picture is a photo of the real place/);
	assert.ok(!place.includes(character.description), "the character is not even named");
});

test("a bath, a toilet or undressing is never drawn with a child, whoever writes the scene", () => {
	for (const label of [
		"prendre un bain",
		"aller aux toilettes",
		"faire pipi",
		"se déshabiller",
		"mettre son maillot",
		"aller au pot",
		"va sur ton pot",
		"changer ta couche",
		"changer de couche",
		"faire sa toilette",
		"mets ton slip",
	]) {
		assert.throws(() => sceneOf(label, "The child smiles.", true), undressed, label);
		assert.throws(() => sceneOf(label, "A little girl smiles beside it.", false), undressed, label);
		assert.equal(sceneOf(label, "A white room, seen from the front. No people.", false).withCharacter, false);
	}
	for (const scene of [
		"The child sits in a bathtub full of foam.",
		"The child stands in {their} underwear.",
		"The child stands beside a pool in a red swimsuit.",
		"The child swims, topless.",
		"The child, bare chest, laughs.",
		"The child sits on the potty.",
	]) {
		assert.throws(() => sceneOf("jouer", scene, true), undressed, scene);
	}
	for (const someone of [
		"Two girls sit",
		"Three toddlers sit",
		"Babies sit",
		"His feet rest",
		"Mummy sits",
		"Two men sit",
	]) {
		assert.throws(() => sceneOf("bain", `${someone} in a tub full of foam.`, false), undressed, someone);
	}
	for (const place of ["A tub with no children.", "A tub, without any kids.", "A tub beside the children's towels."]) {
		assert.equal(sceneOf("bain", place, false).guard, "nobody", place);
	}
	assert.equal(neverWithAChild("The child washes her hands at a bathroom sink, one foot bare."), false);
	assert.equal(neverWithAChild("se coucher"), false);
});

test("a scene a person writes in French is held to the same rules", () => {
	for (const scene of [
		"L’enfant est assis dans la baignoire.",
		"L’enfant est sur le pot.",
		"L’enfant court tout nu.",
		"L’enfant joue en culotte.",
		"L’enfant est en maillot de bain.",
		"L’enfant est debout, sans vêtements.",
	]) {
		assert.throws(() => sceneOf("jouer", scene, true), undressed, scene);
	}
	for (const someone of [
		"Un bébé",
		"Une fille",
		"Le garçon",
		"Sa sœur",
		"Une personne",
		"Le grand frère",
		"Elle est",
		"Il joue",
		"{Adult_2}",
	]) {
		assert.throws(() => sceneOf("bain", `${someone} dans une baignoire de mousse.`, false), undressed, someone);
		assert.throws(() => sceneOf("piscine", `${someone} au bord de la piscine.`, false), undressed, someone);
	}
	for (const alone of [
		"Une baignoire et son canard, pleine de mousse. Il n’y a personne.",
		"Une piscine vide, sans enfants.",
		"Des toilettes, avec un siège pour enfant.",
	]) {
		assert.equal(sceneOf("x", alone, false).guard, "nobody", alone);
	}
	const pool = sceneOf("nager", "L’enfant est assis au bord, en {top} et {bottom}.", true);
	assert.equal(pool.guard, "swimwear");
	assert.doesNotMatch(wordsFor(pool, character), /t-shirt jaune|yellow|trousers|\{/);
});

test("the starter says all it has in French too, which a person may change and still have drawn", () => {
	const db = new Database(":memory:");
	const { character, style } = starterRecipe();
	for (const text of [character.description, character.top, character.pyjamas, character.gloves, style]) {
		const shown = wordingOf(db, "fr", text) ?? assert.fail(text);
		assert.equal(keptFrom(db, "fr", shown), text);
		assert.equal(shownIn(db, "en", text), text);
	}
	for (const { label, scene, shown, child, place } of starterConcepts("fr")) {
		const read = sceneShown(db, "fr", scene);
		assert.doesNotMatch(read, /\{(?:their|them|top|bottom|adult)\}/i, label);
		assert.equal(sceneTyped(db, "fr", read), scene, "left as it is, it keeps the English that was tried");
		assert.equal(sceneOf(label, `${shown} Voilà.`, child).withCharacter, child, label);
		assert.ok(place === undefined || wordingOf(db, "fr", place) !== undefined, label);
	}
});

test("a scene names people and clothes in the words of the family", () => {
	const db = new Database(":memory:");
	useStarterRecipe(db, BY, { adults: ADULTS, siblings: SIBLINGS });
	assert.equal(
		sceneTyped(db, "fr", "{Tonton} aide l’enfant, en {haut} et {Bas}."),
		"{adult_2} aide l’enfant, en {top} et {Bottom}.",
	);
	assert.equal(
		sceneTyped(db, "fr", "Le grand frère de l’enfant et mamie."),
		"Le {sibling_1} de l’enfant et {adult_1}.",
	);
	assert.equal(
		sceneTyped(db, "fr", "Un {truc} et {adult_2}."),
		"Un truc et {adult}.",
		"a number is never a person's to give",
	);
	keepWording(db, "fr", "{Adult_1} hugs {them}.", "{Adult_1} fait un câlin à l’enfant.");
	assert.equal(sceneShown(db, "fr", "{Adult_2} hugs {them}."), "{Tonton} fait un câlin à l’enfant.");
	assert.equal(sceneShown(db, "fr", "{Adult_2} hugs {them}.", true), "{Adulte} fait un câlin à l’enfant.");
	assert.equal(sceneTyped(db, "fr", "{Mamie} fait un câlin  à l’enfant."), "{Adult_1} hugs {them}.");
	assert.equal(sceneTyped(db, "fr", "{Mamie} fait un bisou à l’enfant."), "{adult_1} fait un bisou à l’enfant.");
});

test("a word that means something else here is no bath and no pool", () => {
	for (const scene of [
		"The child stands between two tree trunks.",
		"The child kicks a big beach ball on the grass.",
		"The child puts on {their} slip-on shoes.",
		"The child jumps in a ball pool.",
		"The child runs under a rain shower with an umbrella.",
	]) {
		assert.equal(sceneOf("jouer", scene, true).guard, undefined, scene);
	}
	assert.equal(sceneOf("jouer", "The child kicks a beach ball on the beach.", true).guard, "swimwear");
	for (const label of ["le pot de fleurs", "manger un petit pot", "elle se couche", "jouer avec un ballon de plage"]) {
		assert.equal(sceneOf(label, "The child smiles.", true).guard, undefined, label);
	}
	assert.equal(characterOf({ ...character, shoes: "white slip-on shoes" }).shoes, "white slip-on shoes");
	assert.throws(() => characterOf({ ...character, bottom: "blue trunks" }), undressed);
});

test("the child is the subject of an action, and only helps to understand a place or an object", () => {
	const scene = sceneOf("x", "The child stands beside it.", true);
	assert.match(picturePrompt(recipe, scene, "action", false), /The child is the main subject/);
	for (const kind of ["place", "object"] as const) {
		const prompt = picturePrompt(recipe, scene, kind, false);
		assert.ok(prompt.includes(`The ${kind} is the main subject`), kind);
		assert.doesNotMatch(prompt, /The child is the main subject/);
		assert.match(prompt, /exactly two arms and two hands/);
		assert.match(prompt, /The child is fully dressed/);
	}
});

test("every framing gives a scene that may be drawn, with words for any character", () => {
	for (const { name, child, example } of FRAMINGS) {
		assert.equal(sceneOf("x", example, child).withCharacter, child, name);
		assert.equal(showsSomeone(example), child, name);
		assert.doesNotMatch(fillScene(example, character), /[{}]/, name);
	}
});

test("outside, in a shop or in a vehicle, no framing and no scene of the starter shows the child alone", () => {
	const scenes = [
		...FRAMINGS.map(({ name, example, child }) => ({ name, scene: example, child })),
		...starterConcepts("fr").map(({ label, scene, child }) => ({ name: label, scene, child })),
	];
	const away = /\b(pavement|shop|bakery|bus|street|doctor's room|canteen|playground|classroom)\b/;
	const there = scenes.filter(({ scene, child }) => child && away.test(scene));
	assert.ok(there.length >= 8);
	for (const { name, scene } of there) {
		assert.match(scene, /\b(adult|teacher|cook)\b/i, name);
	}
});

test("every scene of the starter passes the app's own rules, with words for any character", () => {
	for (const { label, scene, child, kind } of starterConcepts("fr")) {
		sceneOf(label, scene, child);
		assert.doesNotMatch(fillScene(scene, character), /[{}]/, label);
		assert.ok(child || kind !== "action", label);
	}
});

test("at the pool the character is covered from the neck to the knees, whatever they wear elsewhere", () => {
	for (const [label, text] of [
		["piscine", "The child stands in the water in {their} {top}."],
		["jouer", "The child plays on a beach in {their} {top}."],
		["nager", "The child floats on {their} front."],
		["nager", "The child sits by the pool in {their} {top}, {bottom} and {shoes}."],
	] as const) {
		const scene = sceneOf(label, text, true);
		for (const prompt of [
			picturePrompt(recipe, scene, "action", false),
			fixPrompt(recipe, scene, repairOf(DEFECTS), true),
		]) {
			for (const part of [sunSuit(character.swimsuit), POOL_SHOES, "are covered", "hair", "fully dressed"]) {
				assert.ok(prompt.includes(part), `${label}: ${part}`);
			}
			assert.ok(!prompt.includes(character.top), "never the clothes of every day in the water");
			assert.doesNotMatch(prompt, /same clothes/, "nor those of the reference");
			assert.doesNotMatch(prompt, /shorts|trousers/, "nothing over the suit");
		}
	}
	assert.equal(sceneOf("piscine", "An empty pool.", false).guard, "nobody");
	assert.throws(() => sceneOf("piscine", "A little girl smiles beside it.", false), undressed, "not the character");
	assert.doesNotMatch(picturePrompt(recipe, sceneOf("sauter", "The child jumps.", true), "action", false), /swim/);
});

test("the child wears the same pyjamas, coat and clothes in every picture, whoever writes the scene", () => {
	const drawn = (text: string) => picturePrompt(recipe, sceneOf("x", text, true), "action", false);
	const inBed = drawn("The child sleeps in {their} {pyjamas}.");
	assert.ok(inBed.includes(`fringe, in ${character.pyjamas}.`));
	assert.ok(!inBed.includes(character.top), "not the clothes of the day");
	assert.match(inBed, /not in those of the reference/);
	const outside = drawn("The child stands in the snow in {their} {coat}.");
	assert.ok(outside.includes(character.top) && outside.includes(`are on, a ${character.coat}.`));
	const cold = drawn("The child stands in the snow in {their} {coat}, {hat} and {gloves}.");
	assert.ok(cold.includes(`a ${character.coat}, a ${character.hat}, ${character.gloves}.`));
	assert.match(drawn("The child jumps."), /exactly the clothes named for the character/);
	for (const { label, scene } of starterConcepts("fr")) {
		assert.doesNotMatch(scene, /(red|green|yellow|purple) (hooded )?(coat|pyjamas)/, label);
	}
});

test("each colour of the starter's clothes stands for one thing, and the hat and the gloves for the cold", () => {
	const { top, bottom, shoes, pyjamas, coat, hat, gloves, swimsuit } = character;
	const colours = [top, bottom, shoes, pyjamas, coat, swimsuit, hat, gloves].map(
		(piece) => /yellow|blue|red|purple|green|orange|pink/.exec(piece)?.[0],
	);
	assert.equal(new Set(colours).size, 7, colours.join(" "));
	assert.equal(colours[6], colours[7]);
	assert.ok(!colours.includes(undefined));
});

test("a character from before some of its clothes were chosen has the starter's", () => {
	const {
		pyjamas,
		coat,
		hat,
		gloves,
		swimsuit,
		adults: _,
		siblings: __,
		...before
	} = { ...character, top: "green jumper" };
	assert.deepEqual(storedCharacter(JSON.stringify(before)), {
		...before,
		...{ pyjamas, coat, hat, gloves, swimsuit },
		adults: [],
		siblings: [],
	});
	assert.equal(storedCharacter(JSON.stringify({ ...character, coat: "blue raincoat" })).coat, "blue raincoat");
});

test("a character is described with clothes, and one without them is refused", () => {
	assert.deepEqual(characterOf({ ...character, top: " plain  yellow t-shirt " }), character);
	assert.throws(() => characterOf({ ...character, bottom: " " }), /characterMissing/);
	assert.throws(() => characterOf({ ...character, top: "swimsuit" }), undressed);
	assert.throws(() => characterOf({ ...character, bottom: "swimming shorts" }), undressed);
	assert.throws(() => characterOf({ ...character, pyjamas: "no clothes" }), undressed);
	assert.throws(
		() => characterOf({ ...character, swimsuit: "orange bikini" }),
		/characterMissing/,
		"a colour, not a cut",
	);
	assert.match(characterPrompt(character, style, true), /The attached drawing shows this character/);
});

test("an adult is any family's, looks the same each time, and is no one a bath may show", () => {
	const drawn = (text: string) => picturePrompt({ ...recipe, character }, sceneOf("x", text, true), "action", false);
	assert.match(drawn("{Adult_2} waves."), /An adult \(un homme chauve à lunettes, pull marron, pantalon gris\) waves/);
	assert.match(drawn("{adult_9} waves."), /white hair/, "one who left the family is another of its adults");
	assert.doesNotMatch(drawn("The child jumps."), /The adult/);
	assert.throws(() => sceneOf("bain", "A tub with {adult_1} beside it.", false), undressed);
	assert.match(drawn("{sibling_2} waves."), /another child \(a baby with fair hair, white dungarees\) waves/);
	assert.match(drawn("{sibling_9} waves."), /another child \(with other hair and other clothes\)/);
	assert.throws(() => sceneOf("nager", "The child sits by the pool with {sibling}.", true), undressed);
	assert.throws(() => sceneOf("bain", "A tub with {sibling_1} beside it.", false), undressed);
	assert.deepEqual(relativesOf("sibling", []), []);
	assert.throws(() => relativesOf("sibling", [{ id: 1, name: "Bébé", description: "naked" }]), undressed);
	assert.throws(() => relativesOf("adult", []), /adultsMissing/);
	assert.throws(() => relativesOf("adult", [{ id: 1, name: "Mamie", description: " " }]), /adultsMissing/);
	assert.throws(() => relativesOf("adult", [{ id: 1, name: "Mamie", description: "in a bikini" }]), undressed);
});

test("a fix asks to keep everything but what was wrong", () => {
	const prompt = fixPrompt(recipe, sceneOf("sauter", "The child jumps.", true), "every letter is gone.", true);
	assert.match(prompt, /^Keep everything in the first picture identical, but: every letter is gone\./);
	assert.match(prompt, /second picture is only the reference/);
});
