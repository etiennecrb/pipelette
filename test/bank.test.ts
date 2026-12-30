// The bank: a person's cards, the words that lead to them, and what a picture must be to enter it.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	activeCards,
	addCard,
	archiveCard,
	cardOf,
	cardsTakenOut,
	changeAliases,
	changeCrop,
	closestCards,
	conceptOf,
	earlierCards,
	findConcept,
	keepConcept,
	renameCard,
	restoreCard,
	takeBackCard,
	takeName,
	takeOutCards,
} from "../src/bank/bank.ts";
import {
	keepPicture,
	modelPicture,
	type Origin,
	pictureOf,
	readPicture,
	withoutMetadata,
} from "../src/bank/pictures.ts";
import { NameTaken } from "../src/bank/refused.ts";
import { DEFAULT_SETTINGS } from "../src/bank/settings.ts";
import { Database } from "../src/db/database.ts";
import { starterConcepts, starterPicture } from "../src/recipe/recipes.ts";
import { BY, jpeg, png, refusal } from "./fixtures.ts";

/** Adds a card for `label`, from a picture uploaded. */
async function card(db: Database, label: string, aliases: string[] = [], replace = false): Promise<number> {
	const concept = keepConcept(db, { label, kind: "action", aliases }, "fr");
	const pictureId = keepPicture(db, "upload", await png());
	return addCard(db, { conceptId: concept.id, pictureId, source: "upload", by: BY, replace }, "fr");
}

test("a concept is the same however it is spelt, and keeps its label and its aliases once each", () => {
	const db = new Database(":memory:");
	const first = keepConcept(
		db,
		{ label: " Mettre  ses chaussures ", kind: "action", aliases: ["mets tes chaussures"] },
		"fr",
	);
	const same = keepConcept(db, { label: "mettre tes chaussures", kind: "object", aliases: [] }, "fr");
	assert.equal(same.id, first.id);
	assert.deepEqual(conceptOf(db, first.id), {
		id: first.id,
		label: "Mettre ses chaussures",
		kind: "action",
		aliases: ["Mettre ses chaussures", "mets tes chaussures"],
	});
	assert.throws(() => keepConcept(db, { label: " ?! ", kind: "action", aliases: [] }, "fr"), refusal("labelMissing"));
});

test("a concept that has a card keeps it until a person says to replace it, and the old card stays to go back to", async () => {
	const db = new Database(":memory:");
	const first = await card(db, "dormir", ["dors", "au lit"]);
	await assert.rejects(card(db, "dormir"), refusal("alreadyInBank"));
	const second = await card(db, "dormir", [], true);
	assert.deepEqual(
		activeCards(db).map(({ id, aliases }) => ({ id, aliases })),
		[{ id: second, aliases: ["au lit", "dormir", "dors"] }],
		"the new card answers to the same words",
	);
	assert.deepEqual(
		earlierCards(db, 1).map(({ id, archivedAt }) => ({ id, archivedAt })),
		[{ id: first, archivedAt: activeCards(db)[0]?.approvedAt }],
		"one went as the other came: it is how the bank knows it was replaced",
	);
	assert.throws(() => restoreCard(db, first, "fr"), refusal("alreadyInBank"));
	restoreCard(db, first, "fr", { replace: true });
	assert.deepEqual(
		activeCards(db).map(({ id }) => id),
		[first],
		"a person may go back to it at once",
	);
	archiveCard(db, first);
	restoreCard(db, second, "fr");
	assert.equal(activeCards(db)[0]?.id, second);
});

test("a card taken out is listed until its concept has one again, by its last picture", async () => {
	const db = new Database(":memory:");
	const first = await card(db, "vélo");
	const second = await card(db, "vélo", [], true);
	const train = await card(db, "train");
	const names = () => cardsTakenOut(db).map(({ id }) => id);
	assert.deepEqual(names(), [], "a card that was only replaced is not one that was taken out");
	archiveCard(db, second);
	archiveCard(db, train);
	assert.deepEqual(names(), [train, second]);
	restoreCard(db, first, "fr");
	assert.deepEqual(names(), [train]);
});

test("a card just added is taken back as if nobody had added it, with the picture brought for it", async () => {
	const db = new Database(":memory:");
	const first = await card(db, "vélo", ["bicyclette"]);
	const second = await card(db, "vélo", [], true);
	const { pictureId } = takeBackCard(db, second, "fr");
	assert.equal(cardOf(db, second), undefined);
	assert.equal(pictureOf(db, pictureId), undefined, "nothing of the family's stays behind");
	restoreCard(db, first, "fr");
	assert.deepEqual(activeCards(db)[0]?.aliases, ["bicyclette", "vélo"]);
	const later = Date.now() + 2 * 60 * 60 * 1000;
	assert.throws(
		() => takeBackCard(db, first, "fr", later),
		refusal("gone"),
		"a card that has been there a while stays",
	);
});

test("the words last given to a concept are those its next card answers to", async () => {
	const db = new Database(":memory:");
	const first = await card(db, "dormir", ["dors"]);
	const { id: conceptId } = keepConcept(db, { label: "dormir", kind: "action", aliases: [] }, "fr");
	const pictureId = keepPicture(db, "upload", await png());
	const added = { conceptId, pictureId, source: "upload" as const, by: BY, replace: true };
	changeAliases(db, first, ["au lit"], "fr");
	const second = addCard(db, added, "fr");
	assert.deepEqual(cardOf(db, second)?.aliases, ["au lit", "dormir"]);
	changeAliases(db, second, ["dodo"], "fr");
	const third = addCard(db, added, "fr");
	assert.deepEqual(cardOf(db, third)?.aliases, ["dodo", "dormir"]);
	archiveCard(db, third);
	restoreCard(db, first, "fr");
	assert.deepEqual(cardOf(db, first)?.aliases, ["dodo", "dormir"], "it is a picture one goes back to, not its words");
	assert.deepEqual(conceptOf(db, conceptId)?.aliases.toSorted(), ["dodo", "dormir"]);
});

test("a card has its own name even when another had it among its words, and leaves the others where they are", async () => {
	const db = new Database(":memory:");
	const train = await card(db, "prendre le train", ["le train", "la gare"]);
	const station = await card(db, "la gare", ["prendre le train", "le quai"]);
	assert.deepEqual(cardOf(db, station)?.aliases, ["la gare", "le quai"], "nobody is asked anything");
	assert.deepEqual(cardOf(db, train)?.aliases, ["le train", "prendre le train"]);
	const again = await card(db, "prendre le train", [], true);
	assert.deepEqual(cardOf(db, again)?.aliases, ["le train", "prendre le train"], "nor does its next picture take it");
	archiveCard(db, station);
	const other = await card(db, "le quai", ["la gare"]);
	restoreCard(db, station, "fr");
	assert.deepEqual(cardOf(db, station)?.aliases, ["la gare"], "a card put back finds what is still its own");
	assert.deepEqual(cardOf(db, other)?.aliases, ["le quai"]);
});

test("a card that goes gives its name back to the one that had it among its words", async () => {
	const db = new Database(":memory:");
	const watch = await card(db, "regarder la télé", ["télé", "le dessin animé"]);
	const words = (id = watch) => cardOf(db, id)?.aliases;
	const [had, left] = [words(), ["le dessin animé", "regarder la télé"]];
	takeBackCard(db, await card(db, "la télé"), "fr");
	assert.deepEqual(words(), had, "as if nobody had added it");
	const tv = await card(db, "la télé");
	assert.deepEqual(words(), left);
	takeOutCards(db, [tv], "fr");
	assert.deepEqual(words(), had);
	restoreCard(db, tv, "fr");
	assert.deepEqual([words(), words(tv)], [left, ["la télé"]]);
	takeOutCards(db, [tv], "fr");
	const film = await card(db, "regarder un film");
	changeAliases(db, film, ["télé"], "fr", { mine: true });
	assert.deepEqual([words(), words(film)], [left, ["regarder un film", "télé"]]);
	takeBackCard(db, await card(db, "la télé"), "fr");
	assert.deepEqual([words(), words(film)], [left, ["regarder un film", "télé"]], "a person had moved it");
});

test("one word leads to one card: a person who gives it to another moves it, unless it is the name of the first", async () => {
	const db = new Database(":memory:");
	const sleep = await card(db, "dormir", ["au lit", "dors"]);
	const other = await card(db, "lire", ["lis"]);
	assert.deepEqual(changeAliases(db, other, ["lis", "Au  LIT"], "fr"), [], "words found are only those that are free");
	assert.deepEqual(cardOf(db, other)?.aliases, ["lire", "lis"]);
	assert.deepEqual(changeAliases(db, other, ["lis", "Au  LIT"], "fr", { mine: true }), [
		{ word: "Au LIT", label: "dormir" },
	]);
	assert.deepEqual(cardOf(db, other)?.aliases, ["Au LIT", "lire", "lis"]);
	assert.deepEqual(cardOf(db, sleep)?.aliases, ["dormir", "dors"]);
	assert.throws(() => changeAliases(db, other, ["Dormir"], "fr", { mine: true }), refusal("alreadyInBank"));
	assert.deepEqual(cardOf(db, other)?.aliases, ["Au LIT", "lire", "lis"], "nothing changed");
	changeAliases(db, other, ["lis un livre"], "fr", { mine: true });
	assert.deepEqual(cardOf(db, other)?.aliases, ["lire", "lis un livre"], "its own label stays");
});

test("a card given another word answers to it and to what was said before", async () => {
	const db = new Database(":memory:");
	const id = await card(db, "vélo", ["bicyclette"]);
	const read = await card(db, "lire", ["lis"]);
	const conceptId = cardOf(db, id)?.conceptId ?? assert.fail();
	renameCard(db, id, " Trottinette ", "fr");
	const renamed = cardOf(db, id);
	assert.equal(renamed?.label, "Trottinette");
	assert.deepEqual(renamed?.aliases, ["Trottinette", "bicyclette", "vélo"]);
	assert.equal(findConcept(db, "la trottinette", "fr")?.id, conceptId);
	assert.equal(findConcept(db, "vélo", "fr"), undefined, "one may make a card of that name again");
	assert.throws(() => renameCard(db, id, "Lire", "fr"), refusal("alreadyInBank"));
	assert.throws(() => renameCard(db, id, " ? ", "fr"), refusal("labelMissing"));
	assert.equal(cardOf(db, id)?.label, "Trottinette", "nothing changed");
	renameCard(db, id, "lis", "fr");
	assert.deepEqual(cardOf(db, id)?.aliases, ["Trottinette", "bicyclette", "lis", "vélo"]);
	assert.deepEqual(cardOf(db, read)?.aliases, ["lire"], "a name is the word of one card, and leaves any other");
	archiveCard(db, id);
	assert.throws(() => renameCard(db, id, "patinette", "fr"), refusal("gone"));
});

test("a card given the name of another takes its place once a person says so, and both come back", async () => {
	const db = new Database(":memory:");
	const station = await card(db, "la gare", ["le quai"]);
	const train = await card(db, "prendre le train", ["le train"]);
	const { pictureId } = cardOf(db, station) ?? assert.fail();
	assert.throws(() => renameCard(db, station, "Prendre le train", "fr"), NameTaken);
	assert.throws(() => takeName(db, station, "le train", BY, "fr"), refusal("gone"), "it is no name");
	const { added, removed } = takeName(db, station, "Prendre le train", BY, "fr");
	assert.deepEqual(removed, [station, train]);
	const [left, ...others] = activeCards(db);
	assert.deepEqual(others, [], "one card is left of the two");
	assert.deepEqual([left?.id, left?.label, left?.pictureId], [added, "prendre le train", pictureId]);
	assert.deepEqual(left?.aliases, ["la gare", "le quai", "le train", "prendre le train"], "a habit goes on working");
	takeBackCard(db, added, "fr");
	for (const id of removed) {
		restoreCard(db, id, "fr");
	}
	assert.deepEqual(
		activeCards(db).map(({ id, aliases }) => ({ id, aliases })),
		[
			{ id: station, aliases: ["la gare", "le quai"] },
			{ id: train, aliases: ["le train", "prendre le train"] },
		],
		"each has its own words again",
	);
	const words = (id: number) => conceptOf(db, cardOf(db, id)?.conceptId ?? 0)?.aliases.toSorted();
	assert.deepEqual(
		[words(station), words(train)],
		[
			["la gare", "le quai"],
			["le train", "prendre le train"],
		],
	);
});

test("a word that was tried and never became a card is free for another one", async () => {
	const db = new Database(":memory:");
	const tried = keepConcept(db, { label: "train", kind: "object", aliases: [] }, "fr");
	const id = await card(db, "le tchou-tchou");
	renameCard(db, id, "train", "fr");
	assert.equal(findConcept(db, "train", "fr")?.id, cardOf(db, id)?.conceptId);
	assert.equal(conceptOf(db, tried.id)?.label, "train", "what was drawn for it keeps its word");
	renameCard(db, id, "Train", "fr");
	assert.equal(cardOf(db, id)?.label, "Train", "and a capital letter is no other word");
});

test("a crop is numbers inside the picture, and the picture's bytes stay", async () => {
	const db = new Database(":memory:");
	const id = await card(db, "dormir");
	const before = pictureOf(db, 1);
	changeCrop(db, id, { x: 0.1, y: 0.2, size: 0.5 });
	assert.deepEqual(cardOf(db, id)?.crop, { x: 0.1, y: 0.2, size: 0.5 });
	assert.deepEqual(pictureOf(db, 1), before);
	for (const crop of [
		{ x: 0.6, y: 0, size: 0.5 },
		{ x: -0.1, y: 0, size: 0.5 },
		{ x: 0, y: 0, size: 0.1 },
		{ x: Number.NaN, y: 0, size: 0.5 },
	]) {
		assert.throws(() => changeCrop(db, id, crop), refusal("cropOutside"));
	}
	changeCrop(db, id, undefined);
	assert.equal(cardOf(db, id)?.crop, undefined);
});

test("the closest cards are those that share words with a concept", async () => {
	const db = new Database(":memory:");
	await card(db, "se laver les mains");
	await card(db, "dormir", ["repose-toi"]);
	await card(db, "jouer dans la neige");
	await card(db, "prendre le bain");
	await card(db, "prendre le goûter", ["c'est l'heure du goûter"]);
	await card(db, "attendre le train");
	const closest = (label: string, aliases: string[] = []) =>
		closestCards(db, keepConcept(db, { label, kind: "action", aliases }, "fr"), "fr").map((one) => one.label);
	assert.deepEqual(closest("se laver les dents"), ["se laver les mains"]);
	assert.deepEqual(closest("sauter dans les flaques"), [], "a word that says nothing is not one of them");
	assert.deepEqual(closest("mouche-toi"), []);
	const station = closest("la gare", ["prendre le train", "tu prends le train", "c'est l'heure du train"]);
	assert.deepEqual(station, ["attendre le train"], "nor is a verb that says nothing without what follows it");
});

test("a picture is what its bytes say, and anything else is refused", async () => {
	const small = readPicture(await png());
	assert.deepEqual([small?.type, small?.width, small?.height], ["image/png", 256, 256]);
	const photo = readPicture(jpeg());
	assert.deepEqual([photo?.type, photo?.width, photo?.height], ["image/jpeg", 1024, 1024]);
	const text = (value: string) => new Uint8Array(Buffer.from(value, "latin1"));
	const db = new Database(":memory:");
	for (const bytes of [
		text(""),
		text("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>"),
		text("GIF89a"),
		text("\x89PNG\r\n\x1a\n"),
		text("\xff\xd8\xff\xe0"),
		jpeg().slice(0, 100),
	]) {
		assert.equal(readPicture(bytes), undefined);
		assert.throws(() => keepPicture(db, "upload", bytes), refusal("notAPicture"));
	}
	const huge = await png();
	new DataView(huge.buffer).setUint32(16, 100_000);
	assert.equal(readPicture(huge), undefined, "a picture too wide to open");
});

test("a WebP picture, which some models draw, is kept and sent again as what it is, in each of its three forms", () => {
	const db = new Database(":memory:");
	// 20 by 12 pixels: with loss, without loss, and with a header of its own.
	for (const base64 of [
		"UklGRj4AAABXRUJQVlA4IDIAAAAQAwCdASoUAAwAPxFysFAsJqSisAgBgCIJQBUkUAAQNgAA/sTv5r4gQH9tmD6DzbSwAA==",
		"UklGRh4AAABXRUJQVlA4TBEAAAAvE8ACAAdQqCIXpf+BiOh/AAA=",
		"UklGRmIAAABXRUJQVlA4WAoAAAAIAAAAEwAACwAAVlA4IDIAAAAQAwCdASoUAAwAPxFysFAsJqSisAgBgCIJQBUkUAAQNgAA/sTv5r4gQH9tmD6DzbSwAEVYSUYKAAAATU0AKgAAAAgAAA==",
	]) {
		const data = new Uint8Array(Buffer.from(base64, "base64"));
		const { width, height } = readPicture(data) ?? {};
		assert.deepEqual([width, height], [20, 12]);
		assert.deepEqual(modelPicture(db, keepPicture(db, "generated", data)), { type: "image/webp", data });
	}
});

test("a family's own picture and an ARASAAC pictogram are never one a model may be sent", async () => {
	const db = new Database(":memory:");
	const keep = async (origin: Origin) => keepPicture(db, origin, await png());
	for (const origin of ["upload", "arasaac"] as const) {
		const id = await keep(origin);
		assert.throws(() => modelPicture(db, id), /not one a model may be sent/);
	}
	for (const origin of ["generated", "starter", "drawing"] as const) {
		assert.equal(modelPicture(db, await keep(origin)).type, "image/png");
	}
});

test("a photo loses what the camera wrote in it, such as where it was taken, and stays a picture", () => {
	const photo = jpeg();
	const exif = Buffer.from("\xff\xe1\x00\x13Exif\0\0GPS 48.85 N", "latin1");
	const tagged = new Uint8Array(Buffer.concat([photo.subarray(0, 2), exif, photo.subarray(2)]));
	assert.ok(Buffer.from(tagged).includes("GPS"));
	const clean = withoutMetadata(tagged);
	assert.ok(!Buffer.from(clean).includes("GPS"));
	assert.equal(readPicture(clean)?.width, 1024);
	assert.throws(() => withoutMetadata(new Uint8Array([1, 2, 3])), refusal("notAPicture"));
});

test("the starter's concepts make a bank by themselves: no two share a word, and each picture they name is there", () => {
	const db = new Database(":memory:");
	const concepts = starterConcepts("fr");
	assert.ok(concepts.length >= 25);
	for (const { label, kind, aliases, picture, crop, at } of concepts) {
		assert.ok(at === undefined || concepts.some((one) => one.label === at && one.place !== undefined), label);
		const { id } = keepConcept(db, { label, kind, aliases }, "fr");
		const pictureId = keepPicture(db, "starter", starterPicture(picture ?? "sleeping.jpg"));
		addCard(
			db,
			{ conceptId: id, pictureId, source: "starter", by: BY, replace: false, ...(crop ? { crop } : {}) },
			"fr",
		);
	}
	assert.equal(activeCards(db).length, concepts.length);
	assert.equal(concepts.filter(({ picture }) => picture !== undefined).length, 44);
	assert.throws(() => starterPicture("../../package.json"), /not one of the starter's/);
});

test("each favourite a new family starts with is one of the starter's ideas, and something one can see", () => {
	const concepts = starterConcepts(DEFAULT_SETTINGS.spokenLanguage);
	for (const word of DEFAULT_SETTINGS.quickButtons) {
		const concept = concepts.find(({ label, aliases }) => [label, ...aliases].includes(word));
		assert.ok(concept !== undefined && concept.kind !== "core", word);
	}
});
