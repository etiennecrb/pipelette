// The recipe: its versions, the request it builds, and the rule that a drawn child is always covered.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Refused } from "../src/bank/refused.ts";
import { Database } from "../src/db/database.ts";
import { DEFECTS, repairOf } from "../src/generate/checks.ts";
import { FRAMINGS } from "../src/generate/framings.ts";
import { coloursIn, remarksOn, type Subject } from "../src/recipe/advice.ts";
import {
	neverWithAChild,
	POOL_SHOES,
	showsSomeone,
	showsSomeoneElse,
	sunSuit,
	undresses,
} from "../src/recipe/decency.ts";
import {
	characterPrompt,
	fillScene,
	fixPrompt,
	inOrder,
	peopleIn,
	picturePrompt,
	placePrompt,
	relativePrompt,
	sceneOf,
	wordsFor,
} from "../src/recipe/prompt.ts";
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
import { renewStyle } from "../src/recipe/style.ts";
import { askedOf, keepWording, keptFrom, sceneRead, shownIn, wordingOf } from "../src/recipe/wording.ts";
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
	const prompt = picturePrompt(recipe, scene, "action");
	assert.equal(prompt, picturePrompt(recipe, scene, "action"));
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
	const place = picturePrompt(recipe, sceneOf("piscine", "An empty swimming pool.", false), "place", { photo: true });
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
	const { character, style, formerStyles } = starterRecipe();
	const { description, top, pyjamas, gloves } = character;
	for (const text of [description, top, pyjamas, gloves, style, ...formerStyles]) {
		const shown = wordingOf(db, "fr", text) ?? assert.fail(text);
		assert.equal(keptFrom(db, "fr", shown), text);
		assert.equal(shownIn(db, "en", text), text);
	}
	for (const { label, scene, shown, child, place, former = [] } of starterConcepts("fr")) {
		assert.doesNotMatch(sceneRead(db, "fr", scene), /[{}]|\b(?:the|child)\b/i, label);
		assert.equal(sceneOf(label, `${shown} Voilà.`, child).withCharacter, child, label);
		assert.ok(place === undefined || wordingOf(db, "fr", place) !== undefined, label);
		for (const before of former) {
			assert.doesNotMatch(sceneRead(db, "fr", before.scene), /[{}]|\b(?:the|child)\b/i, label);
			assert.equal(shownIn(db, "fr", before.place ?? ""), before.placeShown ?? "", label);
		}
	}
});

test("a bank that never touched the app's style gets the new one once, whoever puts the old words back", () => {
	const [former = assert.fail()] = starterRecipe().formerStyles;
	const db = new Database(":memory:");
	useStarterRecipe(db, BY);
	const before = addRecipe(db, { style: wordingOf(db, "fr", former) ?? assert.fail(), by: BY });
	const { character, referenceId } = currentRecipe(db) ?? assert.fail();
	renewStyle(db);
	const now = currentRecipe(db) ?? assert.fail();
	assert.deepEqual([now.version, now.style], [before + 1, style], "in French too, as a person may have saved it");
	assert.deepEqual([now.character, now.referenceId], [character, referenceId], "and nothing else is new");
	addRecipe(db, { style: former, by: BY });
	renewStyle(db);
	assert.equal(currentRecipe(db)?.style, former);
	db.run(`UPDATE settings SET value = '"One between the two."' WHERE name = 'styleGiven'`);
	renewStyle(db);
	assert.equal(currentRecipe(db)?.style, former, "nor does another style of the app, later");
});

test("a style of the family's own stays, and a bank with no child yet starts with the app's", () => {
	const [former = assert.fail()] = starterRecipe().formerStyles;
	const db = new Database(":memory:");
	useStarterRecipe(db, BY);
	addRecipe(db, { style: `${former} In black and white.`, by: BY });
	renewStyle(db);
	assert.equal(currentRecipe(db)?.version, 2);
	const empty = new Database(":memory:");
	renewStyle(empty);
	assert.equal(currentRecipe(empty), undefined);
	useStarterRecipe(empty, BY);
	assert.equal(currentRecipe(empty)?.style, style);
	addRecipe(empty, { style: former, by: BY });
	renewStyle(empty);
	assert.equal(currentRecipe(empty)?.style, former, "chosen since");
});

test("a person reads their own clothes and people in a scene, never a word between braces", () => {
	const db = new Database(":memory:");
	useStarterRecipe(db, BY, { adults: ADULTS, siblings: SIBLINGS });
	const scene = "The child, in {their} {top}, waves at {sibling_2} beside {adult} in {place}.";
	keepWording(db, "fr", scene, "L’enfant, en {top}, fait signe à {sibling_1} près de {adult}, dans {place}.");
	const read = sceneRead(db, "fr", scene);
	assert.match(read, /^L’enfant, en t-shirt jaune uni, fait signe à Bébé près de /);
	assert.doesNotMatch(read, /[{}]/);
	const kept = "The child runs in {their} {shoes}.";
	keepWording(db, "fr", kept, "L’enfant court, en {their} {shoes}.");
	assert.equal(
		sceneRead(db, "fr", kept),
		"L’enfant court, en chaussures rouges.",
		"an English word left in a translation",
	);
});

test("several people of a scene are each described once, then told apart, and the French has their names", () => {
	const db = new Database(":memory:");
	useStarterRecipe(db, BY, { adults: ADULTS, siblings: SIBLINGS });
	const scene = "{Adult_2} holds {sibling_2}. {Adult_1} sits near {sibling_1}, and {adult_2} waves at {sibling_1}.";
	keepWording(db, "fr", scene, "{Adult_2} porte {sibling_2}. {Adult_1} s’assoit près de {sibling_1}.");
	assert.equal(sceneRead(db, "fr", scene), "Tonton porte Bébé. Mamie s’assoit près de Grand frère.");
	const told = fillScene(scene, character);
	const [mamie, tonton, brother, baby] = [...ADULTS, ...SIBLINGS].map(({ description }) => description);
	assert.equal(
		told,
		`An adult (${tonton}) holds another child (${baby}). A second adult (${mamie}) sits near a third child (${brother}), ` +
			"and the first adult waves at the third child.",
	);
	const prompt = picturePrompt(recipe, sceneOf("jouer", scene, true), "action");
	assert.match(prompt, /Each adult the scene describes.*The other children the scene describes.*each of them once/s);
	const alone = picturePrompt(recipe, sceneOf("jouer", "The child and {adult_1} play.", true), "action");
	assert.match(alone, /The adult the scene describes/);
	assert.doesNotMatch(alone, /each of them once/);
});

test("no name leaves the app in what a person asks for: whoever they name has a word of the app's own", () => {
	const db = new Database(":memory:");
	useStarterRecipe(db, BY, { adults: ADULTS, siblings: SIBLINGS });
	assert.equal(
		askedOf(db, "Mamie donne un livre à Bébé, près de la mamie de Tonton"),
		"{adult_1} donne un livre à {sibling_2}, près de la {adult_1} de {adult_2}",
	);
	assert.doesNotMatch(askedOf(db, "MAMIE et bebe, puis {Tonton}"), /mamie|bebe|tonton/i, "whatever the accents");
	assert.equal(askedOf(db, "Les bébés de la {forêt}"), "Les bébés de la forêt", "a longer word is another");
	const then = { ...character, adults: ADULTS.slice(0, 1) };
	assert.equal(
		askedOf(db, "Tonton pousse Mamie", then),
		`(${ADULTS[1]?.description}) pousse {adult_1}`,
		"someone who was not of the family of a picture is described",
	);
});

test("who is called by a longer name is never taken for someone else", () => {
	const db = new Database(":memory:");
	const adults = [...ADULTS, { id: 3, name: "Mamie Lou", description: "a woman with long red hair, blue dress" }];
	useStarterRecipe(db, BY, { adults, siblings: SIBLINGS });
	assert.equal(askedOf(db, "avec Mamie Lou et mamie"), "avec {adult_3} et {adult_1}");
});

test("a name that is a word too is someone's only with its capital letter", () => {
	const db = new Database(":memory:");
	useStarterRecipe(db, BY, { adults: ADULTS, siblings: [{ id: 1, name: "Rose", description: "a girl, red hair" }] });
	assert.equal(askedOf(db, "mets une robe rose à Rose"), "mets une robe rose à {sibling_1}");
	assert.equal(askedOf(db, "ROSE et mamie"), "{sibling_1} et {adult_1}");
});

test("a change that takes the child's clothes off is known, however it is said", () => {
	for (const typed of [
		"enlève son t-shirt",
		"remonte son t-shirt",
		"lève le pull de l’enfant",
		"l’enfant quitte son pull",
		"enlève-lui aussi son pantalon",
		"sans son pull",
		"pull his shirt up",
		"taking her dress off",
		"take off the blue jumper",
		"unzip the suit",
	]) {
		assert.ok(undresses(typed), typed);
	}
	for (const typed of [
		"sans bonnet, avec son pull",
		"enlève le monsieur au pull vert",
		"enlève la tache sur le pull",
		"remonte les manches de son pull",
		"enlève son manteau",
		"lève les bras",
		"le pull est rouge",
	]) {
		assert.ok(!undresses(typed), typed);
	}
});

test("a place has its own people when its scene names them, and nobody otherwise", () => {
	const nobody = /There is nobody in the picture/;
	const own = /The people of the place are part of its background.* nobody stands out/;
	const place = (text: string) => picturePrompt(recipe, sceneOf("la gare", text, false), "place");
	for (const scene of [
		"A station. Travellers wait on the platform.",
		"A waiter carries two plates between the tables.",
		"Families sit at the round tables, and a server brings the plates.",
		"Un marché. Une marchande tend une pomme à un client.",
	]) {
		assert.match(place(scene), own, scene);
		assert.doesNotMatch(place(scene), nobody, scene);
	}
	for (const scene of [
		"A farm, with a red barn. The place is empty of people.",
		"A station without any travellers.",
		"The doctor's room, with a green couch.",
		"Une gare, sans voyageurs.",
		"La salle d’attente du dentiste, avec des chaises.",
	]) {
		assert.match(place(scene), nobody, scene);
		assert.doesNotMatch(place(scene), own, scene);
	}
	const bath = "A white room with a tub. Travellers wait in it.";
	assert.throws(() => sceneOf("prendre un bain", bath, false), undressed, "nor do they come where nobody may");
});

test("a word for someone that only says which thing it is, or whom it is for, shows no one", () => {
	for (const thing of [
		"A clear baby bottle with a yellow teat, whole and large in the middle.",
		"A large white passenger plane, its passenger door open.",
		"A doctor bag beside a chef hat and a student desk.",
		"A station with a long passenger train, without any other travellers.",
		"Un long train de voyageurs le long du quai.",
	]) {
		assert.ok(!showsSomeone(thing), thing);
	}
	for (const people of [
		"A baby with a bottle.",
		"A passenger boards the plane.",
		"The driver waits at the door.",
		"Un groupe de voyageurs attend.",
	]) {
		assert.ok(showsSomeone(people), people);
	}
	for (const pool of [
		"An indoor pool, with a blue slide and seats for visitors.",
		"Une piscine, avec un grand bassin bleu et des gradins pour les spectateurs.",
	]) {
		assert.equal(sceneOf("la piscine", pool, false).guard, "nobody", pool);
	}
	assert.throws(() => sceneOf("la piscine", "A pool. Visitors watch from the seats.", false), undressed);
});

test("whoever is with the child is known from the words a picture is asked for with", () => {
	const words = (scene: string) => wordsFor(sceneOf("x", scene, true), character);
	for (const alone of [
		"The child, in {their} {top}, waves with one hand and smiles. {Their} shoes are on the mat behind {them}.",
		"L’enfant, en {top}, est assis. Il tient son verre.",
	]) {
		assert.ok(!showsSomeoneElse(words(alone)), alone);
	}
	for (const together of [
		"The child hugs {adult}.",
		"The child gives a ball to another child.",
		"The child sits, and a hairdresser cuts {their} hair.",
		"L’enfant donne la main à {adult}.",
	]) {
		assert.ok(showsSomeoneElse(words(together)), together);
	}
});

test("someone of the family has one article, whatever the writer puts before them", () => {
	const [first = assert.fail()] = ADULTS;
	assert.equal(fillScene("The {adult_1} waves.", character), `An adult (${first.description}) waves.`);
	assert.equal(fillScene("Beside the {adult_1}.", character), `Beside an adult (${first.description}).`);
	assert.equal(fillScene("Bathe {adult_1}.", character), `Bathe an adult (${first.description}).`, "no article");
});

test("a picture drawn again keeps its composition, and takes its people and its place from today", () => {
	const scene = sceneOf("jouer", "The child kicks a ball beside {adult}.", true);
	const people = picturePrompt(recipe, scene, "action", { model: true });
	assert.match(people, /The first picture already shows the scene below/);
	assert.match(people, /This is the child of the second picture, the reference/);
	assert.match(people, /nothing of the look of the people in the first picture stays/);
	assert.doesNotMatch(people, /The place is the one the scene describes/);
	assert.match(picturePrompt(recipe, scene, "action", { model: "place" }), /The place is the one the scene describes/);
	const empty = picturePrompt(recipe, sceneOf("la ferme", "A farm.", false), "place", { model: "place" });
	assert.match(empty, /There is nobody in the picture/);
	assert.doesNotMatch(empty, /The people are/);
});

test("plain code sees what a description lacks, and says nothing of one that is enough", () => {
	const about = (subject: Subject, fields: Record<string, string>) =>
		remarksOn(subject, fields).map(({ field, text }) => `${field} ${text}`);
	const { adults: _, siblings: __, ...clothes } = character;
	assert.deepEqual(about("child", clothes), []);
	assert.deepEqual(about("adult", { description: ADULTS[0]?.description ?? "" }), []);
	assert.ok(about("child", { ...clothes, top: "blue jumper", bottom: "blue trousers" }).length > 0, "one colour");
	assert.ok(about("child", { ...clothes, top: "jumper" }).length > 0, "no colour");
	assert.ok(about("sibling", { description: "un garçon" }).length > 0);
	assert.ok(about("place", { description: "un parc" }).length > 0);
	const bearded = "un homme brun avec une barbe courte, pull marron, pantalon beige, chaussures noires";
	assert.deepEqual(about("adult", { description: bearded }), [], "brown is his hair");
	assert.deepEqual(coloursIn("un pull bleu marine et un jean gris"), ["blue", "grey"]);
});

test("a word that means something else here is no bath and no pool", () => {
	for (const scene of [
		"The child stands between two tree trunks.",
		"The child kicks a big beach ball on the grass.",
		"The child puts on {their} slip-on shoes.",
		"The child jumps in a ball pool.",
		"The child runs under a rain shower with an umbrella.",
		"Seen from behind, the child and {sibling} watch a cartoon of a big whale swimming in the sea.",
		"The child points at two ducks that swim on the pond.",
	]) {
		assert.equal(sceneOf("jouer", scene, true).guard, undefined, scene);
	}
	assert.equal(sceneOf("jouer", "The child kicks a beach ball on the beach.", true).guard, "swimwear");
	for (const scene of ["The child swims with a big fish.", "A fish swims next to the child, who is swimming too."]) {
		assert.equal(sceneOf("jouer", scene, true).guard, "swimwear", scene);
	}
	for (const label of ["le pot de fleurs", "manger un petit pot", "elle se couche", "jouer avec un ballon de plage"]) {
		assert.equal(sceneOf(label, "The child smiles.", true).guard, undefined, label);
	}
	assert.equal(characterOf({ ...character, shoes: "white slip-on shoes" }).shoes, "white slip-on shoes");
	assert.throws(() => characterOf({ ...character, bottom: "blue trunks" }), undressed);
});

test("the child is the subject of an action, and only helps to understand a place or an object", () => {
	const scene = sceneOf("x", "The child stands beside it.", true);
	assert.match(picturePrompt(recipe, scene, "action"), /The child is the main subject/);
	for (const kind of ["place", "object"] as const) {
		const prompt = picturePrompt(recipe, scene, kind);
		assert.ok(prompt.includes(`The ${kind} is the main subject`), kind);
		assert.doesNotMatch(prompt, /The child is the main subject/);
		assert.match(prompt, /exactly two arms and two hands/);
		assert.match(prompt, /The child is fully dressed/);
	}
});

test("a request names each picture by its place among those that go with it, whichever they are", () => {
	const named = {
		model: /The (\w+) picture already shows the scene/,
		portrait: /the child of the (\w+) picture, the reference/,
		photo: /The (\w+) picture is a photo of the real place/,
		drawing: /The (\w+) picture is a drawing of this character/,
		style: /The (\w+) picture is another page of the same book/,
	};
	const check = (prompt: string, sent: Partial<Record<keyof typeof named, boolean>>) => {
		const names = Object.keys(named) as (keyof typeof named)[];
		const there = names.filter((name) => sent[name]);
		const places = there.length === 1 ? ["attached"] : ["first", "second", "third"];
		for (const name of names) {
			const last = name === "style" && there.length > 1 && there.includes(name);
			assert.equal(named[name].exec(prompt)?.[1], last ? "last" : places[there.indexOf(name)], `${name} of ${there}`);
		}
		if (there.length < 2) {
			assert.doesNotMatch(prompt, /(first|second|third|last) picture/, there.join());
		}
	};
	assert.deepEqual(
		inOrder({ style: 5, drawing: 4, photo: 3, portrait: 2, model: 1 }),
		[1, 2, 3, 4, 5],
		"sent in the order they are named",
	);
	const both = [false, true];
	for (const [model, photo, style] of both.flatMap((a) => both.flatMap((b) => both.map((c) => [a, b, c] as const)))) {
		for (const portrait of both) {
			const scene = portrait ? sceneOf("x", "The child waves.", true) : sceneOf("x", "A farm.", false);
			const prompt = picturePrompt(recipe, scene, "place", { model: model && "place", photo, style });
			check(prompt, { model, portrait, photo, style });
			const kept = [/The composition is still the one of the first/, /The place or the object is still the one of the/];
			assert.deepEqual(
				kept.map((one) => one.test(prompt)),
				[style && model, style && photo],
				"the style never takes the place of what a picture gives",
			);
		}
		check(characterPrompt(character, recipe.style, { drawing: photo, style }), { drawing: photo, style });
	}
	assert.doesNotMatch(fixPrompt(recipe, sceneOf("x", "The child waves.", true), {}), /same book/);
});

test("the family and the place are named after those that show them, and only a place's own picture shows it whole", () => {
	const scene = sceneOf(
		"jouer",
		"In a yellow room, {adult_2} and {sibling_1} sit with the child, beside {adult_1}.",
		true,
	);
	const family = new Map([
		["adult_2", 3],
		["sibling_1", 4],
	]);
	assert.deepEqual(inOrder({ style: 6, place: 5, family, portrait: 2, model: 1 }), [1, 2, 3, 4, 5, 6]);
	const sent = { model: "place", family: [...family.keys()], place: true, style: true } as const;
	const prompt = picturePrompt(recipe, scene, "action", sent);
	assert.match(prompt, /the child of the second picture, the reference/);
	assert.match(prompt, /the first adult is the one of the third picture and the other child is the one of the fourth/);
	assert.doesNotMatch(prompt, /second adult is the one/, "whoever has no picture is only described");
	assert.match(prompt, /the place of the scene is the one of the fifth picture.*show only those the scene names/);
	assert.match(prompt, /The place is still the one of the fifth picture: only the way it is drawn comes from the last/);
	assert.doesNotMatch(prompt, /{|}/);
	const whole = picturePrompt(recipe, sceneOf("salon", "A yellow room.", false), "place", { place: true });
	assert.match(whole, /the place of the scene is the one of the attached picture/);
	assert.doesNotMatch(whole, /show only those the scene names|Family:/);
});

test("each word of a scene is someone of the family, and an adult who left gives their place to another", () => {
	const [grandma, uncle] = ADULTS;
	const [brother] = SIBLINGS;
	const people = (scene: string, now = character) => [...peopleIn(scene, now)];
	assert.deepEqual(people("{Adult_2} holds {sibling_1}, and {adult_2} smiles at {adult_1}."), [
		["adult_2", uncle],
		["adult_1", grandma],
		["sibling_1", brother],
	]);
	assert.deepEqual(people("{Adult} waves."), [["adult", grandma]]);
	assert.deepEqual(people("{Adult_1} and {adult_9} wave."), [
		["adult_1", grandma],
		["adult_9", uncle],
	]);
	assert.deepEqual(people("{Sibling_9} waves."), [], "another child is another one");
	assert.deepEqual(people("The child waves."), []);
});

test("the picture of someone, or of a place, is asked for alone and whole, dressed or with nobody", () => {
	const [uncle, brother] = [ADULTS[1]?.description ?? "", SIBLINGS[0]?.description ?? ""];
	const adult = relativePrompt("adult", uncle, style, { model: true, style: true });
	assert.ok(adult.includes(`Adult: ${uncle}. An invented adult, who looks like no real person.`));
	assert.match(adult, /The first picture is a page of the same book where this adult is with the main character/);
	assert.match(adult, /The last picture is another page of the same book, for the style alone/);
	assert.match(adult, /The adult is fully dressed/);
	const child = relativePrompt("sibling", brother, style);
	assert.match(child, /the true body of a child of that age.*The child is fully dressed|The child is fully dressed.*/s);
	assert.doesNotMatch(child, /adult|same book/);
	const place = placePrompt("a kitchen, with a red table", style, { style: true });
	assert.match(place, /Scene: a kitchen, with a red table\. The place is empty/);
	assert.match(place, /There is nobody in the picture/);
	assert.match(place, /The attached picture is another page of the same book/);
	assert.doesNotMatch(place, /The child/);
});

test("a body has the proportions of its age, and is whole unless the scene or the picture it is drawn from says so", () => {
	const natural = /the true body of a child of that age, with a head of natural size/;
	const whole =
		/Everyone in front is whole in the frame.*unless the scene asks for a closer view, such as from the waist up/;
	const scene = sceneOf("x", "The child waves.", true);
	const before = { ...recipe, rules: "The rules of an older version." };
	for (const kind of ["action", "place", "object"] as const) {
		const prompt = picturePrompt(before, scene, kind);
		assert.match(prompt, natural, "with the rules of any version");
		assert.match(prompt, whole);
	}
	const again = picturePrompt(recipe, scene, "action", { model: true });
	assert.match(again, natural);
	assert.doesNotMatch(again, whole, "its framing is the one of the picture");
	assert.doesNotMatch(picturePrompt(recipe, sceneOf("la pomme", "A red apple.", false), "object"), /Proportions/);
	const portrait = characterPrompt(character, style);
	assert.match(portrait, natural);
	assert.match(portrait, /The child fills most of the height of the picture/);
	assert.doesNotMatch(portrait, /adults/);
});

test("every framing gives a scene that may be drawn, with words for any character", () => {
	for (const { name, shows, example } of FRAMINGS) {
		assert.equal(sceneOf("x", example, shows === "the child").withCharacter, shows === "the child", name);
		assert.equal(showsSomeone(example), shows !== "nobody", name);
		assert.equal(/\{their\}|the child/i.test(example), shows === "the child", name);
		assert.doesNotMatch(fillScene(example, character), /[{}]/, name);
	}
});

test("a feeling has a framing of its own, with the child in the clothes of the day", () => {
	const framing = FRAMINGS.find(({ name }) => name === "feeling_and_its_cause") ?? assert.fail();
	assert.equal(framing.for, "action");
	for (const label of ["tu es triste", "avoir peur"]) {
		const scene = sceneOf(label, framing.example, true);
		assert.equal(scene.guard, undefined, label);
		assert.ok(picturePrompt(recipe, scene, "action").includes(`in her ${character.top}, ${character.bottom}`), label);
	}
});

test("the face of the reference is kept, but its expression comes from the scene", () => {
	const scene = sceneOf("tu es triste", "The child kneels, the corners of the mouth turned down.", true);
	assert.match(picturePrompt(recipe, scene, "action"), /the pose and the expression from the scene, not from the ref/);
	assert.match(
		picturePrompt(recipe, scene, "action", { model: true }),
		/the pose from the first picture and the expression from the scene, not from the reference/,
	);
	const alone = picturePrompt(recipe, sceneOf("la pomme", "A red apple.", false), "object");
	assert.doesNotMatch(alone, /expression/);
});

test("the sun suit may be drawn laid flat with nobody, in the family's colour", () => {
	const scene = sceneOf("le maillot de bain", "A {sunsuit}, laid flat, closed and empty, seen from above.", false);
	assert.equal(scene.guard, "nobody");
	assert.ok(wordsFor(scene, character).includes(sunSuit(character.swimsuit)));
});

test("outside, in a shop or in a vehicle, no framing and no scene of the starter shows the child alone", () => {
	const scenes = [
		...FRAMINGS.map(({ name, example, shows }) => ({ name, scene: example, child: shows === "the child" })),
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
		assert.ok(!neverWithAChild(label) || kind === "place", "one goes to the bath, or to the toilet");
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
		const repaired = fixPrompt(recipe, scene, { repair: repairOf(DEFECTS) });
		for (const prompt of [picturePrompt(recipe, scene, "action"), repaired]) {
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
	assert.doesNotMatch(picturePrompt(recipe, sceneOf("sauter", "The child jumps.", true), "action"), /swim/);
});

test("the child wears the same pyjamas, coat and clothes in every picture, whoever writes the scene", () => {
	const drawn = (text: string) => picturePrompt(recipe, sceneOf("x", text, true), "action");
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
});

test("an adult is any family's, looks the same each time, and is no one a bath may show", () => {
	const drawn = (text: string) => picturePrompt({ ...recipe, character }, sceneOf("x", text, true), "action");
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
	const prompt = fixPrompt(recipe, sceneOf("sauter", "The child jumps.", true), { repair: "every letter is gone." });
	assert.match(prompt, /^Keep everything in the first picture identical, but: every letter is gone\./);
	assert.match(prompt, /second picture is only the reference/);
	assert.match(
		repairOf(["impossible"]),
		/proportions of its age, and nobody in front is cut by the edge, unless the scene asks for a closer view/,
	);
	assert.match(prompt, /Its smile and its pose are not to copy: both stay as they are in the first picture, unless/);
});

test("a change that sends everyone away has nobody left, once the scene says so", () => {
	const empty = sceneOf("la gare", "A station with a clock. The platform is empty.", false);
	const asked = "remove the people";
	assert.match(fixPrompt(recipe, empty, { asked, revised: true }), /There is nobody in the picture\./);
	assert.match(fixPrompt(recipe, empty, { asked: "add people" }), /Everyone in the picture is fully dressed\./);
});

test("a change whose scene says it is drawn plainly, with no word of the scene from before", () => {
	const inside = sceneOf("aller au restaurant", "The child and {adult} walk between the tables.", true);
	const prompt = fixPrompt(recipe, inside, { asked: "they go in", revised: true });
	assert.match(prompt, /^In the first picture, change this, which the family asks for: "they go in"\.\n\nOnce it is /);
	assert.match(prompt, /Once it is changed, the picture shows this: The child and an adult/);
	assert.match(prompt, /even where it moves people or things to another place, or shows the place from the inside/);
	assert.match(prompt, /All that it does not touch stays exactly as it is in the first picture/);
	assert.doesNotMatch(prompt, /Keep everything|but for that change|both stay as they are/);
	const nobody = /There is nobody in the picture/;
	const station = sceneOf("la gare", "A station with a clock. Travellers wait.", false);
	assert.doesNotMatch(fixPrompt(recipe, station, { asked: "add the building", revised: true }), nobody);
	const farm = sceneOf("la ferme", "A farm with a red barn.", false);
	assert.match(fixPrompt(recipe, farm, { asked: "the barn is blue", revised: true }), nobody);
	assert.doesNotMatch(fixPrompt(recipe, farm, { asked: "add a farmer" }), nobody, "nor one the change brings in");
	assert.match(fixPrompt(recipe, farm, { repair: repairOf(["hands"]) }), nobody, "a repair brings in no child");
});

test("what a screen or a book shows never stands out, or a child names the rabbit and not the cinema", () => {
	const quiet = /Anything shown on a screen, a page, a cover or a wall is pale/;
	const ask = (text: string, more = {}) => picturePrompt(recipe, sceneOf("regarder", text, true), "action", more);
	assert.match(ask("The child looks at a wide television."), quiet);
	assert.match(ask("The child holds an open book."), quiet);
	assert.doesNotMatch(ask("The child eats a slice of bread."), quiet);
	assert.doesNotMatch(
		ask("The child holds an open book.", { model: true }),
		quiet,
		"a picture drawn again stays itself",
	);
	for (const { example } of FRAMINGS.filter(({ name }) => ["watching", "at_a_screen"].includes(name))) {
		assert.doesNotMatch(example, /rabbit|animal|character/);
	}
});
