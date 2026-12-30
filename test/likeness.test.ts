// Which cards still show the family and its places as they are, and what drawing one of them again keeps and changes.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeCard, addCard, keepConcept, renameCard, takeName } from "../src/bank/bank.ts";
import { keepPicture, pictureOf } from "../src/bank/pictures.ts";
import { Refused } from "../src/bank/refused.ts";
import type { Database } from "../src/db/database.ts";
import { approve, batchOf, candidatesOf, currentScene, keepScene, sceneById } from "../src/generate/batches.ts";
import { adultInsteadOf, originOf, outdatedCards, starterFits } from "../src/generate/likeness.ts";
import { changePlace, places } from "../src/recipe/places.ts";
import {
	addRecipe,
	currentRecipe,
	starterConcepts,
	starterFamily,
	starterPicture,
	starterRecipe,
} from "../src/recipe/recipes.ts";
import { renewStyle } from "../src/recipe/style.ts";
import {
	addStarter,
	BY,
	bench,
	change,
	checksBut,
	drawOne,
	images,
	jpeg,
	portrayed,
	refusal,
	reviewer,
	writer,
} from "./fixtures.ts";

const labels = (db: Database) => outdatedCards(db, "fr").map(({ label }) => label);

test("a card is out of date once the child, an adult who is in it, or its place has changed, and for nothing else", async () => {
	const forest = { name: "forêt", description: "a forest, with tall green trees" };
	const write = writer({ scene: "The child walks in {place} beside {adult}.", place: forest });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	await drawOne({ db, harness }, { label: "se promener", company: { adult: [1] } }, true);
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
	await drawOne({ db, harness }, { label: "lire à trois", company: { adult: [2, 1] } }, true);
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
	const { conceptId } = await drawOne({ db, harness }, { label: "se promener", company: { adult: [1] } }, true);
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
	const { conceptId: drink } = addStarter(db, "boire");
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

test("a card that came with the app and has the name of another is still what its own picture shows", async () => {
	const { db, harness } = bench({ images: images().provider });
	const shows = (conceptId: number) => {
		const card = activeCard(db, conceptId) ?? assert.fail();
		return { label: card.label, from: originOf(db, card, "fr")?.starter?.label };
	};
	const idOf = (conceptId: number) => activeCard(db, conceptId)?.id ?? 0;
	const { conceptId: cows } = addStarter(db, "regarder les vaches");
	renameCard(db, idOf(cows), "caresser le lapin", "fr");
	assert.deepEqual(shows(cows), { label: "caresser le lapin", from: "regarder les vaches" });
	renameCard(db, idOf(cows), "regarder les vaches", "fr");

	const { conceptId: rabbit } = addStarter(db, "caresser le lapin");
	const station = starterConcepts("fr").find(({ label }) => label === "la gare") ?? assert.fail();
	const [before = assert.fail()] = station.former ?? [];
	const { id: old } = keepConcept(db, station, "fr");
	keepScene(db, old, { text: before.scene, withCharacter: true }, "starter");
	const pictureId = keepPicture(db, "starter", jpeg());
	addCard(db, { conceptId: old, pictureId, source: "starter", by: BY, replace: false, recipeVersion: 1 }, "fr");
	for (const [conceptId, from, scene] of [
		[cows, "regarder les vaches", /cows/],
		[old, "la gare", /^A long white train stands along the platform/],
	] as const) {
		takeName(db, idOf(conceptId), "caresser le lapin", BY, "fr");
		assert.deepEqual(shows(rabbit), { label: "caresser le lapin", from });
		const again = harness.changeCard(rabbit, BY, "le ciel est gris");
		assert.match(sceneById(db, batchOf(db, again)?.sceneId ?? 0)?.text ?? "", scene);
		await harness.idle();
	}
});

test("a change that nobody kept is not what the word is drawn from next", async () => {
	const write = writer();
	write.provider.revise = async () => ({ value: { scene: "The child turns the glass over.", withCharacter: true } });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const { conceptId: drink } = addStarter(db, "boire");
	const turned = harness.changeCard(drink, BY, "le verre est à l’envers");
	await harness.settled(turned);
	assert.equal(batchOf(db, turned)?.revised, 1);
	assert.match(currentScene(db, drink)?.text ?? "", /drinks/);
});

test("a place with nobody in it is drawn again only when it changed", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider });
	const { conceptId: farm } = addStarter(db, "la ferme");
	assert.deepEqual(labels(db), []);
	assert.throws(() => harness.restage(farm, BY), refusal("nobodyToChange"));
	changePlace(db, undefined, { name: "ferme", description: "a small farm, with a blue barn" });
	assert.deepEqual(labels(db), ["la ferme"]);
	await harness.settled(harness.restage(farm, BY));
	assert.match(draw.asked[0]?.prompt ?? "", /The place is a small farm, with a blue barn, wherever/);
});

test("a card that comes with the app happens in the family's own bakery, once it describes one", async () => {
	const draw = images();
	const on = bench({ images: draw.provider, writer: writer().provider });
	const { db, harness } = on;
	change(db, { adults: starterFamily("fr") });
	const { conceptId: ready } = addStarter(db, "acheter du pain");
	const drawn = await drawOne(on, { label: "choisir un gâteau" }, true);
	assert.doesNotMatch(drawn.prompt ?? "", /The place is/, "its scene says all of the app's bakery");
	assert.deepEqual(labels(db), []);

	const bakery = { name: "La boulangerie", description: "a small bakery, with a blue counter" };
	const id = changePlace(db, undefined, bakery);
	assert.deepEqual(labels(db).toSorted(), ["acheter du pain", "choisir un gâteau"], "both show the app's");
	const own = /The place is a small bakery, with a blue counter, wherever the words before differ/;
	for (const conceptId of [ready, drawn.conceptId]) {
		const again = harness.restage(conceptId, BY);
		await harness.settled(again);
		assert.match(draw.asked.at(-1)?.prompt ?? "", own);
		approve(db, candidatesOf(db, again)[0]?.id ?? 0, { by: BY, replace: true }, "fr");
	}
	assert.deepEqual(labels(db), []);
	const { prompt } = await drawOne(on, { label: "dire merci à la boulangère" });
	assert.match(prompt ?? "", /leans over the wooden counter and smiles back.*The place is a small bakery/s);

	const picture = await portrayed(on, "place", id);
	const thanks = await drawOne(on, { label: "dire merci à la boulangère" });
	assert.deepEqual(thanks.sent, { ...thanks.sent, place: picture });
	const elsewhere = await drawOne(on, { label: "dire merci à la boulangère", company: { place: "parc" } });
	assert.match(elsewhere.prompt ?? "", /a playground in a park/);
	assert.equal(elsewhere.sent.place, undefined, "a person said where");
});

test("other pictures of a card that comes with the app happen where its own does", async () => {
	const { db, harness } = bench({ images: images().provider, writer: writer().provider });
	const { conceptId } = addStarter(db, "caresser le lapin");
	assert.equal(harness.companyOf(conceptId).place, "la ferme");
	const id = harness.retry(conceptId, BY);
	await harness.settled(id);
	const prompts = candidatesOf(db, id).map(({ prompt }) => prompt ?? "");
	assert.equal(prompts.length, 3);
	assert.equal(prompts.filter((prompt) => /strokes the back of a small light grey rabbit/.test(prompt)).length, 1);
	assert.ok(prompts.every((prompt) => /The place is a farm, with a large red wooden barn/.test(prompt)));
	assert.deepEqual(
		places(db).map(({ name }) => name),
		["la ferme"],
		"it is one of the family's from then on",
	);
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
	const { conceptId: drink } = addStarter(db, "boire");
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
	const { conceptId: drink } = addStarter(db, "boire");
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
	const { conceptId: drink } = addStarter(db, "boire");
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
	const { conceptId: drink } = addStarter(db, "boire");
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
	await drawOne({ db, harness }, { label: "jouer", scene }, true);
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
	const on = { db, harness };
	const card = (label: string) => drawOne(on, { label, company: { adult: [1] } }, true);
	await card("courir");
	const place = places(db)[0]?.id ?? 0;
	await portrayed(on, "adult", 1);
	await portrayed(on, "place", place);
	assert.deepEqual(labels(db), [], "a first picture shows the same words");
	const { conceptId: chase } = await card("attraper");
	await portrayed(on, "adult", 2);
	await portrayed(on, "sibling", 1);
	assert.deepEqual(labels(db), [], "they are not in it");
	await portrayed(on, "adult", 1);
	assert.deepEqual(labels(db), ["attraper"]);

	const again = harness.restage(chase, BY);
	await harness.settled(again);
	assert.deepEqual(labels(db), [], "the new one waits");
	approve(db, candidatesOf(db, again)[0]?.id ?? 0, { by: BY, replace: true }, "fr");
	assert.deepEqual(labels(db), []);
	await portrayed(on, "place", place);
	assert.deepEqual(labels(db), ["attraper"], "and another place is another place");
});

test("a picture that waits is out of date too once its place has changed, and not for someone who is not in it", async () => {
	const park = { name: "parc", description: "a park, with a red slide" };
	const write = writer({ scene: "The child runs in {place} after {adult}.", place: park });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const { conceptId } = await drawOne({ db, harness }, { label: "courir", company: { adult: [1] } }, true);
	const { id = 0 } = places(db)[0] ?? {};
	const again = async () => {
		const batch = harness.restage(conceptId, BY);
		assert.deepEqual(labels(db), [], "it is being drawn");
		await harness.settled(batch);
		return labels(db);
	};
	changePlace(db, id, { name: "parc", description: "a park, with a blue slide" });
	assert.deepEqual(labels(db), ["courir"]);
	assert.deepEqual(await again(), []);
	changePlace(db, id, { name: "parc", description: "a park, with a green slide" });
	assert.deepEqual(labels(db), ["courir"], "the one that waits has the blue slide");
	await portrayed({ db, harness }, "place", id);
	assert.deepEqual(await again(), []);
	await portrayed({ db, harness }, "place", id);
	assert.deepEqual(labels(db), ["courir"], "it was drawn from another picture of the place");
	assert.deepEqual(await again(), []);
	const { adults } = currentRecipe(db)?.character ?? assert.fail();
	change(db, { adults: adults.map((one) => (one.id === 2 ? { ...one, description: "red hair" } : one)) });
	assert.deepEqual(labels(db), []);
});

test("a picture that waits is not asked for once more when someone in it gets a first picture meanwhile", async () => {
	const write = writer({ scene: "The child runs after {adult}." });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const { conceptId } = await drawOne({ db, harness }, { label: "courir", company: { adult: [1] } }, true);
	const { adults } = currentRecipe(db)?.character ?? assert.fail();
	const [grandma = assert.fail(), ...others] = adults;
	const changed = { ...grandma, description: "a woman with a blue dress" };
	change(db, { adults: [changed, ...others] });
	assert.deepEqual(labels(db), ["courir"]);
	await harness.settled(harness.restage(conceptId, BY));
	assert.deepEqual(labels(db), []);
	const pictureId = keepPicture(db, "generated", jpeg());
	change(db, { adults: [{ ...changed, pictureId }, ...others] });
	assert.deepEqual(labels(db), [], "drawn from the same words");
	change(db, { adults: [{ ...changed, description: "red hair", pictureId }, ...others] });
	assert.deepEqual(labels(db), ["courir"]);
});
