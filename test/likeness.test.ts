// Which cards still show the family and its places as they are, and what drawing one of them again keeps and changes.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeCard, addCard, keepConcept, renameCard } from "../src/bank/bank.ts";
import { keepPicture, pictureOf } from "../src/bank/pictures.ts";
import { Refused } from "../src/bank/refused.ts";
import type { Database } from "../src/db/database.ts";
import {
	approve,
	batchOf,
	candidatesOf,
	chooseProposal,
	currentScene,
	draftBatches,
	keepScene,
} from "../src/generate/batches.ts";
import { adultInsteadOf, originOf, outdatedCards, starterFits } from "../src/generate/likeness.ts";
import { changePlace, places } from "../src/recipe/places.ts";
import {
	addRecipe,
	type Character,
	currentRecipe,
	starterConcepts,
	starterFamily,
	starterPicture,
	starterRecipe,
} from "../src/recipe/recipes.ts";
import { renewStyle } from "../src/recipe/style.ts";
import { BY, bench, checksBut, images, jpeg, reviewer, writer } from "./fixtures.ts";

const change = (db: Database, character: Partial<Character>) => {
	const recipe = currentRecipe(db);
	assert.ok(recipe);
	addRecipe(db, { ...recipe, character: { ...recipe.character, ...character }, by: BY });
};
const labels = (db: Database) => outdatedCards(db, "fr").map(({ label }) => label);

/** Puts a picture that comes with the app in the bank, and gives its concept. */
function addStarter(db: Database, label: string): number {
	const starter = starterConcepts("fr").find((one) => one.label === label);
	assert.ok(starter?.picture);
	const { id: conceptId } = keepConcept(db, starter, "fr");
	const pictureId = keepPicture(db, "starter", starterPicture(starter.picture));
	addCard(db, { conceptId, pictureId, source: "starter", by: BY, replace: false, recipeVersion: 1 }, "fr");
	return conceptId;
}

test("a card is out of date once the child, an adult who is in it, or its place has changed, and for nothing else", async () => {
	const forest = { name: "forêt", description: "a forest, with tall green trees" };
	const write = writer({ scene: "The child walks in {place} beside {adult}.", place: forest });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const id = harness.order({ label: "se promener", by: BY, wanted: 1, company: { adult: [1] } });
	await harness.settled(id);
	approve(db, candidatesOf(db, id)[0]?.id ?? 0, { by: BY, replace: false }, "fr");
	assert.deepEqual(labels(db), []);
	const { adults, siblings } = currentRecipe(db)?.character ?? { adults: [], siblings: [] };

	change(db, {
		siblings: [],
		adults: adults.map((one) => (one.id === 2 ? { ...one, description: "a tall man, red hair" } : one)),
	});
	assert.deepEqual(labels(db), [], "nobody of theirs is in it");
	change(db, {
		adults: adults.map((one) => (one.id === 1 ? { ...one, description: "a woman with a blue dress" } : one)),
	});
	assert.deepEqual(labels(db), ["se promener"]);
	change(db, { adults, siblings });
	assert.deepEqual(labels(db), []);
	change(db, { hat: "green hat" });
	assert.deepEqual(labels(db), [], "nor is a hat");
	change(db, { top: "red jumper" });
	assert.deepEqual(labels(db), ["se promener"]);
	change(db, { top: "plain yellow t-shirt" });

	const [place] = places(db);
	assert.ok(place);
	changePlace(db, place.id, { name: "forêt", description: "a pine forest, with a red bridge" });
	assert.deepEqual(labels(db), ["se promener"], "a place that changed is another place");
});

test("a picture of several people is out of date once any of them has changed, or left", async () => {
	const write = writer({ scene: "The child sits between {adult_1} and {adult_2}." });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const id = harness.order({ label: "lire à trois", by: BY, wanted: 1, company: { adult: [2, 1] } });
	await harness.settled(id);
	approve(db, candidatesOf(db, id)[0]?.id ?? 0, { by: BY, replace: false }, "fr");
	assert.deepEqual(labels(db), []);
	const { adults } = currentRecipe(db)?.character ?? { adults: [] };
	for (const { id: changed } of adults) {
		change(db, { adults: adults.map((one) => (one.id === changed ? { ...one, description: "red hair" } : one)) });
		assert.deepEqual(labels(db), ["lire à trois"]);
	}
	const [first] = adults;
	change(db, { adults: adults.slice(0, 1) });
	assert.deepEqual(labels(db), [], "nobody else can take their place");
	change(db, { adults: [first ?? assert.fail(), { id: 9, name: "Papi", description: "a man with a white beard" }] });
	assert.deepEqual(labels(db), ["lire à trois"]);
});

test("a ready picture drawn again keeps a mother for a mother and a father for a father, whatever they look like", () => {
	const { db } = bench();
	const adults = [
		{ id: 4, name: "Papa", description: "un homme chauve, pull violet, jean bleu, chaussures jaunes" },
		{ id: 7, name: "Maman", description: "une femme blonde, pull orange, jean bleu, chaussures blanches" },
	];
	change(db, { adults });
	const { character } = currentRecipe(db) ?? assert.fail();
	const shown = (id: number) => starterConcepts("fr").find(({ adult }) => adult === id) ?? assert.fail();
	const [mother, father] = starterFamily("fr").map(({ id }) => adultInsteadOf(db, character, shown(id)));
	assert.deepEqual([mother, father], [7, 4]);
	const alone = { ...character, adults: [{ id: 1, name: "Mamie", description: "une dame aux cheveux blancs" }] };
	assert.equal(adultInsteadOf(db, alone, shown(2)), undefined, "whoever there is, then");
});

test("a card is drawn again with the family and the place of today, from its own picture, and stays until someone chooses", async () => {
	const draw = images();
	const forest = { name: "forêt", description: "a forest, with tall green trees" };
	const write = writer({ scene: "The child walks in {place} beside {adult}.", place: forest });
	const look = reviewer([checksBut(), checksBut("character_is_main_subject")]);
	const { db, harness } = bench({ images: draw.provider, writer: write.provider, reviewer: look.provider });
	const first = harness.order({ label: "se promener", by: BY, wanted: 1, company: { adult: [1] } });
	await harness.settled(first);
	approve(db, candidatesOf(db, first)[0]?.id ?? 0, { by: BY, replace: false }, "fr");
	const conceptId = batchOf(db, first)?.conceptId ?? 0;
	const card = activeCard(db, conceptId);
	change(db, { adults: [{ id: 1, name: "Mamie", description: "a woman with a blue dress" }] });
	changePlace(db, places(db)[0]?.id, { name: "forêt", description: "a pine forest, with a red bridge" });

	const again = harness.restage(conceptId, BY);
	await harness.settled(again);
	const asked = draw.asked.at(-1);
	assert.deepEqual(
		asked?.pictures.map(({ data }) => data),
		[pictureOf(db, card?.pictureId ?? 0)?.data, starterPicture("putting-on-shoes.jpg"), starterPicture("farm.jpg")],
		"the picture of the card, the child's portrait, and the style",
	);
	assert.match(
		asked?.prompt ?? "",
		/child of the second picture.*The composition is still the one of the first picture/s,
	);
	assert.match(asked?.prompt ?? "", /The first picture already shows the scene below/);
	assert.match(asked?.prompt ?? "", /The place is the one the scene describes/);
	assert.match(
		asked?.prompt ?? "",
		/walks in a pine forest, with a red bridge beside an adult \(a woman with a blue dress\)/,
	);
	assert.equal(write.asked.length, 1, "nobody writes another scene");
	assert.equal(draw.asked.length, 2, "nor is it drawn otherwise for a remark of the reviewer");
	assert.equal(activeCard(db, conceptId)?.id, card?.id, "the child still sees the card they know");
	const [fresh] = candidatesOf(db, again);
	approve(db, fresh?.id ?? 0, { by: BY, replace: true }, "fr");
	assert.deepEqual(labels(db), []);
});

test("a picture drawn again and not chosen yet is not asked for once more when only the style is new", async () => {
	const { db, harness } = bench({ images: images().provider });
	addRecipe(db, { style: starterRecipe().formerStyles[0] ?? assert.fail(), by: BY });
	const drink = addStarter(db, "boire");
	change(db, { top: "red jumper" });
	assert.deepEqual(labels(db), ["boire"]);
	await harness.settled(harness.restage(drink, BY));
	assert.deepEqual(labels(db), []);
	renewStyle(db);
	assert.equal(currentRecipe(db)?.style, starterRecipe().style);
	assert.deepEqual(labels(db), [], "it shows the family of today");
	change(db, { top: "blue jumper" });
	assert.deepEqual(labels(db), ["boire"]);
});

test("a card from before an update is changed from the scene its picture was drawn from", async () => {
	const write = writer();
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const station = starterConcepts("fr").find(({ label }) => label === "la gare") ?? assert.fail();
	const [before = assert.fail()] = station.former ?? [];
	const { id: conceptId } = keepConcept(db, station, "fr");
	keepScene(db, conceptId, { text: before.scene, withCharacter: true }, "starter");
	const add = (pictureId: number, replace: boolean) =>
		addCard(db, { conceptId, pictureId, source: "starter", by: BY, replace, recipeVersion: 1 }, "fr");
	add(keepPicture(db, "starter", jpeg()), false);
	await harness.settled(harness.changeCard(conceptId, BY, "la valise est rouge"));
	assert.match(write.revised.at(-1)?.scene ?? "", /^A long white train stands along the platform/);
	add(keepPicture(db, "starter", starterPicture(station.picture ?? "")), true);
	await harness.settled(harness.changeCard(conceptId, BY, "la valise est rouge"));
	assert.match(
		write.revised.at(-1)?.scene ?? "",
		/^The platform of a lively railway station/,
		"and today's from its own",
	);
});

test("a change that nobody kept is not what the word is drawn from next", async () => {
	const write = writer();
	write.provider.revise = async () => ({ value: { scene: "The child turns the glass over.", withCharacter: true } });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const drink = addStarter(db, "boire");
	const turned = harness.changeCard(drink, BY, "le verre est à l’envers");
	await harness.settled(turned);
	assert.equal(batchOf(db, turned)?.revised, 1);
	assert.match(currentScene(db, drink)?.text ?? "", /drinks/);
});

test("a place with nobody in it is drawn again only when it changed", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider });
	const farm = addStarter(db, "la ferme");
	assert.deepEqual(labels(db), []);
	assert.throws(
		() => harness.restage(farm, BY),
		(error) => error instanceof Refused && error.text === "nobodyToChange",
	);
	changePlace(db, undefined, { name: "ferme", description: "a small farm, with a blue barn" });
	assert.deepEqual(labels(db), ["la ferme"]);
	await harness.settled(harness.restage(farm, BY));
	assert.match(draw.asked[0]?.prompt ?? "", /The place is a small farm, with a blue barn, wherever/);
});

test("a ready picture fits the family it shows, and is drawn again for any other", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider });
	const shown = starterConcepts("fr").filter(({ picture }) => picture !== undefined);
	const fits = () => shown.filter((concept) => starterFits(db, concept, "fr")).length;
	const withAdult = shown.filter(({ adult }) => adult !== undefined).length;
	assert.ok(withAdult > 5);
	assert.equal(fits(), shown.length - withAdult, "the adults of this family are others");
	change(db, { adults: starterFamily("fr") });
	assert.equal(fits(), shown.length);
	change(db, { description: "a 6-year-old boy with red curls", pronoun: "he" });
	assert.equal(fits(), shown.filter(({ child }) => !child).length);

	const bread = shown.find(({ label }) => label === "acheter du pain");
	assert.ok(bread);
	const batch = harness.restage(keepConcept(db, bread, "fr").id, BY);
	await harness.settled(batch);
	assert.match(draw.asked[0]?.prompt ?? "", /6-year-old boy with red curls/);
	assert.equal(draw.asked[0]?.pictures.length, 3);
});

test("a card's picture is changed on one thing, and a picture the family uploaded is never sent", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider });
	const drink = addStarter(db, "boire");
	await harness.settled(harness.changeCard(drink, BY, "le verre est vert"));
	assert.match(
		draw.asked[0]?.prompt ?? "",
		/^Keep everything in the first picture identical, but: change this, .*le verre est vert/,
	);
	assert.throws(() => harness.changeCard(drink, BY, "l’enfant est en maillot de bain"), Refused);

	change(db, { adults: starterFamily("fr") });
	const story = starterConcepts("fr").find(({ label }) => label === "lire une histoire") ?? assert.fail();
	await harness.settled(harness.changeCard(keepConcept(db, story, "fr").id, BY, "le canapé est rouge"));
	assert.match(draw.asked[1]?.prompt ?? "", /an adult \(a man with short brown hair/, "the adult who is in it");

	const own = keepConcept(db, { label: "doudou", kind: "object", aliases: [] }, "fr");
	addCard(
		db,
		{ conceptId: own.id, pictureId: keepPicture(db, "upload", jpeg()), source: "upload", by: BY, replace: false },
		"fr",
	);
	assert.throws(() => harness.changeCard(own.id, BY, "plus grand"), Refused);
	assert.throws(() => harness.restage(own.id, BY), Refused);
	assert.equal(draw.asked.length, 2);
});

test("what a ready picture shows is still known once its card has another word, unless no child is drawn for it", async () => {
	const { db, harness } = bench({ images: images().provider });
	const drink = addStarter(db, "boire");
	const id = activeCard(db, drink)?.id ?? assert.fail();
	renameCard(db, id, "un verre d’eau", "fr");
	const origin = () => originOf(db, activeCard(db, drink) ?? assert.fail(), "fr");
	assert.equal(origin()?.starter?.label, "boire");
	await harness.settled(harness.changeCard(drink, BY, "le verre est vert"));
	renameCard(db, id, "prendre son bain", "fr");
	assert.equal(origin(), undefined);
	assert.deepEqual(labels(db), [], "and the bank still opens");
	assert.throws(() => harness.restage(drink, BY), Refused);
});

test("a picture changed, then drawn again, keeps what was changed in it", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider });
	const drink = addStarter(db, "boire");
	const keep = async (batch: number) => {
		await harness.settled(batch);
		approve(db, candidatesOf(db, batch)[0]?.id ?? 0, { by: BY, replace: true }, "fr");
	};
	await keep(harness.changeCard(drink, BY, "le verre est vert"));
	assert.deepEqual(labels(db), []);
	change(db, { top: "red jumper" });
	assert.deepEqual(labels(db), ["boire"], "the child in it is the one of before");
	await keep(harness.restage(drink, BY));
	const again = draw.asked.at(-1)?.prompt ?? "";
	assert.match(again, /^Draw one illustration.*red jumper.*Changed since, as the family asked: le verre est vert/s);
	assert.deepEqual(labels(db), []);
	await harness.settled(harness.changeCard(drink, BY, "le mur est bleu"));
	assert.match(draw.asked.at(-1)?.prompt ?? "", /le mur est bleu.*le verre est vert/s);
});

test("a picture whose scene was written again for a change is drawn again from that scene, with whom it brought in", async () => {
	const [draw, write] = [images(), writer()];
	write.provider.revise = async () => ({
		value: { scene: "The child drinks from a green glass beside {adult_2}.", withCharacter: true },
	});
	const { db, harness } = bench({ images: draw.provider, writer: write.provider });
	const drink = addStarter(db, "boire");
	const changed = harness.changeCard(drink, BY, "le verre est vert, avec Tonton");
	await harness.settled(changed);
	approve(db, candidatesOf(db, changed)[0]?.id ?? 0, { by: BY, replace: true }, "fr");
	assert.deepEqual(labels(db), [], "the one who came in is of the family of today");
	const adults = currentRecipe(db)?.character.adults ?? [];
	change(db, {
		adults: adults.map((one) => (one.id === 2 ? { ...one, description: "a tall man, red hair" } : one)),
	});
	assert.deepEqual(labels(db), ["boire"], "until they look otherwise");
	await harness.settled(harness.restage(drink, BY));
	const again = draw.asked.at(-1)?.prompt ?? "";
	assert.match(again, /^Draw one illustration.*from a green glass beside an adult \(a tall man, red hair\)/s);
	assert.doesNotMatch(again, /Changed since/);
});

test("a card with a child who left is out of date only while another may take their place", async () => {
	const { db, harness } = bench({ images: images().provider });
	const scene = { text: "The child plays with {sibling_1}.", withCharacter: true };
	const id = harness.order({ label: "jouer", by: BY, scene });
	await harness.settled(id);
	approve(db, candidatesOf(db, id)[0]?.id ?? 0, { by: BY, replace: false }, "fr");
	const siblings = currentRecipe(db)?.character.siblings ?? [];
	change(db, { siblings: siblings.slice(1) });
	assert.deepEqual(labels(db), ["jouer"]);
	change(db, { siblings: [] });
	assert.deepEqual(labels(db), [], "nobody would be drawn there who is of the family");
});

test("a card is out of date once another picture of who is in it, or of where, is chosen than the one it was drawn from", async () => {
	const park = { name: "parc", description: "a park, with a red slide" };
	const write = writer({ scene: "The child runs in {place} after {adult}.", place: park });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const card = async (label: string) => {
		const id = harness.order({ label, by: BY, wanted: 1, company: { adult: [1] } });
		await harness.settled(id);
		approve(db, candidatesOf(db, id)[0]?.id ?? 0, { by: BY, replace: false }, "fr");
		return batchOf(db, id)?.conceptId ?? 0;
	};
	/** Has pictures of someone or of the place proposed, and chooses one. */
	const portray = async (subject: "adult" | "sibling" | "place", id: number) => {
		const draftId = harness.portray(subject, id, BY);
		await harness.idle();
		const [batch] = draftBatches(db, draftId);
		chooseProposal(db, draftId, candidatesOf(db, batch?.id ?? 0)[0]?.id ?? 0, BY);
	};
	await card("courir");
	const place = places(db)[0]?.id ?? 0;
	await portray("adult", 1);
	await portray("place", place);
	assert.deepEqual(labels(db), [], "a first picture shows the same words");
	const chase = await card("attraper");
	await portray("adult", 2);
	await portray("sibling", 1);
	assert.deepEqual(labels(db), [], "they are not in it");
	await portray("adult", 1);
	assert.deepEqual(labels(db), ["attraper"]);

	const again = harness.restage(chase, BY);
	await harness.settled(again);
	assert.deepEqual(labels(db), [], "the new one waits");
	approve(db, candidatesOf(db, again)[0]?.id ?? 0, { by: BY, replace: true }, "fr");
	assert.deepEqual(labels(db), []);
	await portray("place", place);
	assert.deepEqual(labels(db), ["attraper"], "and another place is another place");
});

test("a picture that waits is out of date too once its place has changed, and not for someone who is not in it", async () => {
	const park = { name: "parc", description: "a park, with a red slide" };
	const write = writer({ scene: "The child runs in {place} after {adult}.", place: park });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const first = harness.order({ label: "courir", by: BY, wanted: 1, company: { adult: [1] } });
	await harness.settled(first);
	approve(db, candidatesOf(db, first)[0]?.id ?? 0, { by: BY, replace: false }, "fr");
	const [conceptId, id] = [batchOf(db, first)?.conceptId ?? 0, places(db)[0]?.id ?? 0];
	const again = async () => {
		const batch = harness.restage(conceptId, BY);
		assert.deepEqual(labels(db), [], "it is being drawn");
		await harness.settled(batch);
		return labels(db);
	};
	/** Has pictures of the place proposed, and chooses one. */
	const portray = async () => {
		const draftId = harness.portray("place", id, BY);
		await harness.idle();
		const [batch] = draftBatches(db, draftId);
		chooseProposal(db, draftId, candidatesOf(db, batch?.id ?? 0)[0]?.id ?? 0, BY);
	};
	changePlace(db, id, { name: "parc", description: "a park, with a blue slide" });
	assert.deepEqual(labels(db), ["courir"]);
	assert.deepEqual(await again(), []);
	changePlace(db, id, { name: "parc", description: "a park, with a green slide" });
	assert.deepEqual(labels(db), ["courir"], "the one that waits has the blue slide");
	await portray();
	assert.deepEqual(await again(), []);
	await portray();
	assert.deepEqual(labels(db), ["courir"], "it was drawn from another picture of the place");
	assert.deepEqual(await again(), []);
	const { adults } = currentRecipe(db)?.character ?? assert.fail();
	change(db, { adults: adults.map((one) => (one.id === 2 ? { ...one, description: "red hair" } : one)) });
	assert.deepEqual(labels(db), []);
});

test("a picture that waits is not asked for once more when someone in it gets a first picture meanwhile", async () => {
	const write = writer({ scene: "The child runs after {adult}." });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const id = harness.order({ label: "courir", by: BY, wanted: 1, company: { adult: [1] } });
	await harness.settled(id);
	approve(db, candidatesOf(db, id)[0]?.id ?? 0, { by: BY, replace: false }, "fr");
	const { adults } = currentRecipe(db)?.character ?? assert.fail();
	const [grandma = assert.fail(), ...others] = adults;
	const changed = { ...grandma, description: "a woman with a blue dress" };
	change(db, { adults: [changed, ...others] });
	assert.deepEqual(labels(db), ["courir"]);
	await harness.settled(harness.restage(batchOf(db, id)?.conceptId ?? 0, BY));
	assert.deepEqual(labels(db), []);
	const pictureId = keepPicture(db, "generated", jpeg());
	change(db, { adults: [{ ...changed, pictureId }, ...others] });
	assert.deepEqual(labels(db), [], "drawn from the same words");
	change(db, { adults: [{ ...changed, description: "red hair", pictureId }, ...others] });
	assert.deepEqual(labels(db), ["courir"]);
});
