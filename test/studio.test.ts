// The studio through the app: a concept typed becomes pictures, a person decides, and nobody else does.
import "./instance.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { activeCards, keepConcept } from "../src/bank/bank.ts";
import { pictureOf } from "../src/bank/pictures.ts";
import { readSettings } from "../src/bank/settings.ts";
import { appDir } from "../src/config.ts";
import { batchesOf, batchOf, candidatesOf, leaveAside } from "../src/generate/batches.ts";
import { pastPictures } from "../src/generate/history.ts";
import { originOf } from "../src/generate/likeness.ts";
import { places } from "../src/recipe/places.ts";
import { addRecipe, currentRecipe, starterConcepts, starterFamily, starterRecipe } from "../src/recipe/recipes.ts";
import { renewStyle } from "../src/recipe/style.ts";
import { wordingOf } from "../src/recipe/wording.ts";
import { ADULTS, BY, jpeg } from "./fixtures.ts";
import { HTML, start, told, WRITE } from "./studio.ts";

/** The family as the form of the first steps sends it. */
const family = {
	adultId: ADULTS.map(() => ""),
	adultName: ADULTS.map(({ name }) => name),
	adultLooks: ADULTS.map(({ description }) => description),
	checked: "1",
};
/** A child as their form sends it, with nothing to say about them. */
const boy = {
	description: "a 5-year-old boy with short curly black hair",
	pronoun: "he",
	top: "green jumper",
	bottom: "grey trousers",
	shoes: "white trainers",
	pyjamas: "striped grey pyjamas",
	coat: "blue raincoat",
	hat: "blue cap",
	gloves: "blue gloves",
	swimsuit: "red",
};

test("the studio opens after its first steps: the child, then the family, then the pictures, which may wait", async () => {
	const { get, post, db } = start({ recipe: false });
	const step = async () => (await get("/studio/start")).text;
	for (const path of ["/studio", "/studio/new", "/studio/family", "/studio/places"]) {
		assert.equal((await get(path)).response.headers.get("location"), "/studio/start", path);
	}
	const picture = new Blob([jpeg()]);
	assert.equal((await post("/studio/upload/order", { label: "manger", picture })).status, 422, "nor by a request");
	assert.match(await step(), /Choose a character/);
	assert.equal((await post("/studio/start/child")).headers.get("hx-redirect"), "/studio/start?step=family");
	assert.match(await step(), /<h1[^>]*>Family<\/h1>/);
	assert.equal((await get("/studio")).response.headers.get("location"), "/studio/start", "half done is not done");
	assert.equal((await post("/studio/start/family", { checked: "1" })).status, 422, "one adult at least");
	assert.equal((await post("/studio/start/family", family)).headers.get("hx-redirect"), "/studio/start?step=pictures");
	assert.deepEqual(currentRecipe(db)?.character.adults, ADULTS);
	assert.equal((await get("/studio")).status, 200, "the pictures may wait");
	assert.match((await get("/studio/start?step=done")).text, /Setup complete/);
	assert.equal((await get("/studio/start")).response.headers.get("location"), "/studio", "and it is over");
});

test("the daily limit reached among the first portraits is raised, and they go on", async () => {
	const { get, post, db, harness } = start({ recipe: false });
	await post("/studio/upload/child", { ...boy, new: "1", checked: "1" });
	await harness.idle();
	db.run("UPDATE batches SET state = 'paused', problem = 'limitReached'");
	assert.match((await get("/studio/drafts/1")).text, /href="\/studio\/settings"/);
	assert.equal((await get("/studio/settings")).status, 200);
	assert.ok((await post("/studio/batches/1/continue")).status < 400);
	await harness.idle();
	assert.equal(batchOf(db, 1)?.state, "done");
});

test("the menu of a small screen prints, and has the settings beside the family", async () => {
	const { get } = start();
	const only = (html: string, on: string) =>
		[...html.matchAll(new RegExp(`<a href="([^"]+)"[^>]* data-only="${on}"`, "g"))].map(([, href]) => href);
	for (const [path, here] of [
		["/studio/family", "Family"],
		["/studio/places", "Places"],
		["/studio/settings", "Settings"],
	] as const) {
		const { text } = await get(path);
		const [, menu = "", tabs = ""] =
			/<header class="menu">(.*?)<\/header>.*<nav class="segments"(.*?)<\/nav>/s.exec(text) ?? [];
		assert.deepEqual(only(menu, "small"), ["/studio/new", "/studio/print"]);
		assert.deepEqual(only(menu, "large"), ["/studio/settings"]);
		assert.deepEqual(only(tabs, "small"), ["/studio/settings"]);
		assert.match(tabs, new RegExp(`aria-current="page"[^>]*>${here}`));
	}
});

test("a ready picture is offered until a card has its name, with its article or without it", async () => {
	const { get, post, db, harness } = start({ adults: starterFamily("en") });
	const isOffered = async () => (await get("/studio?show=ready")).text.includes('value="la gare"');
	const { id } = keepConcept(db, { label: "gare", kind: "place", aliases: [] }, "fr");
	assert.ok(await isOffered(), "a word that was only tried is no card");
	await harness.settled(harness.restage(id, BY));
	assert.equal(await isOffered(), false, "its pictures wait");
	leaveAside(db, id);
	assert.ok((await post("/studio/starter", { label: "la gare" })).ok);
	const [card = assert.fail()] = activeCards(db);
	assert.deepEqual([card.label, card.source, originOf(db, card, "fr")?.starter?.label], ["gare", "starter", "la gare"]);
	assert.equal(await isOffered(), false);
});

test("the ready pictures are cards at once for the family they show, and are drawn again for any other", async () => {
	const { get, post, db, harness } = start({ adults: starterFamily("en") });
	assert.match((await get("/studio?show=ready")).text, /Select all.*se laver les mains.*lire une histoire/s);
	const taken = await post("/studio/starter", { label: ["dormir", "lire une histoire"] });
	assert.equal(taken.headers.get("hx-redirect"), null, "one goes on adding others");
	assert.equal(told(taken).tell?.text, "2 cards added");
	assert.deepEqual(
		activeCards(db).map(({ label, source, approvedBy }) => [label, source, approvedBy]),
		[
			["dormir", "starter", BY],
			["lire une histoire", "starter", BY],
		],
	);
	assert.equal((await post("/studio/starter", { label: ["no such picture"] })).status, 422);

	const other = start();
	const page = (await other.get("/studio?show=ready")).text;
	assert.match(page, /dormir.*lire une histoire/s);
	const answer = await other.post("/studio/starter", { label: ["dormir", "lire une histoire", "maison"] });
	assert.equal(told(answer).tell?.text, "Card “dormir” added · Creating 2 cards…");
	assert.equal(answer.headers.get("hx-redirect"), "/studio?show=waiting", "one follows what is drawn");
	await other.harness.idle();
	assert.deepEqual(
		activeCards(other.db).map(({ label }) => label),
		["dormir"],
		"nothing drawn is a card before a person says so",
	);
	const waiting = (await other.get("/studio?show=waiting")).text;
	assert.match(waiting, /lire une histoire/);
	assert.match(waiting, /maison/);
	await harness.idle();
	assert.ok(starterConcepts("fr").length > 40);
});

test("no page folds anything away, or keeps it for whoever hovers a mark", () => {
	const files = readdirSync(join(appDir, "src"), { recursive: true, encoding: "utf8" });
	const pages = files.filter((file) => file.endsWith(".tsx"));
	assert.ok(pages.includes(join("ui", "studio", "review.tsx")));
	for (const file of pages) {
		assert.doesNotMatch(readFileSync(join(appDir, "src", file), "utf8"), /<details|data-tooltip/, file);
	}
});

test("what opens over a page has a title and one way back, but for what asks to confirm", async () => {
	const { get, make, post, db } = start();
	const { path, candidates } = await make("se brosser les dents");
	// The last one becomes what was drawn again in place of the first, which one can still look at.
	db.run("UPDATE candidates SET place = 1, round = 9 WHERE id = :id", { id: candidates.at(-1)?.id ?? 0 });
	const pages = [await get(path)];
	await post(`/studio/candidates/${candidates[0]?.id}/approve`);
	const [card] = activeCards(db);
	for (const path of ["/studio", `/studio/cards/${card?.id}`, "/studio/family/adults/2"]) {
		pages.push(await get(path));
	}
	const found = { opened: new Set<string>(), asked: new Set<string>() };
	for (const dialog of pages.flatMap(({ text }) => text.match(/<dialog.*?<\/dialog>/gs) ?? [])) {
		const [head = "", id = ""] = dialog.match(/^<dialog id="([^"]+)".*?>/) ?? [];
		assert.match(head, new RegExp(` aria-labelledby="${id}-title"`));
		assert.match(dialog, new RegExp(`<h2 id="${id}-title"`));
		const asks = head.includes(' role="alertdialog"');
		// A phone gives the others the whole screen, with this arrow before the title.
		const back = dialog.match(/<button class="dialog-back"[^>]* aria-label="Back"/g) ?? [];
		assert.equal(back.length, asks ? 0 : 1, id);
		found[asks ? "asked" : "opened"].add(id.replace(/-\d+$/, ""));
	}
	const opened = ["add", "crop", "edit", "first", "import", "import-crop", "whole", "wish"];
	assert.deepEqual(found, { opened: new Set(opened), asked: new Set(["remove"]) });
});

test("a child is never ordered in the bath, whoever describes the picture", async () => {
	const { post, db } = start();
	for (const [label, wish] of [
		["bain", "The child sits in a bath full of foam."],
		["jouer", "l’enfant est tout nu dans son bain"],
	] as const) {
		const list = { text: wish, read: wish, said: wish, label, scene: wish };
		assert.match(await (await post("/studio/new/read", list)).text(), /cannot be drawn in the bath/);
		assert.equal((await post("/studio/new", list)).status, 422);
	}
	assert.equal(db.all("SELECT id FROM candidates").length, 0);
});

test("every picture drawn stays to be looked at, with what became of it and why", async () => {
	const { get, post, make, db, harness } = start();
	assert.match((await get("/studio/history")).text, /No pictures/);
	const { conceptId, candidates } = await make("sauter");
	const [kept, rejected] = candidates.filter(({ replaced }) => !replaced);
	assert.ok(kept && rejected);
	// A person could reject one, for a reason, and what they said stays.
	db.run(
		`UPDATE candidates SET decision = 'rejected', reason = 'hands', decided_by = :by, decided_at = '2026-01-01'
		 WHERE id = :id`,
		{ id: rejected.id, by: BY },
	);
	const outcomes = () => new Map(pastPictures(db).map(({ id, outcome }) => [id, outcome]));
	assert.equal(outcomes().get(kept.id), "waiting");
	await post(`/studio/candidates/${kept.id}/approve`);
	assert.deepEqual([outcomes().get(kept.id), outcomes().get(rejected.id)], ["kept", "rejected"]);
	assert.equal(outcomes().size, candidates.length, "those that nobody chose too");
	for (const { id, replaced } of candidates.filter(({ id }) => id !== kept.id && id !== rejected.id)) {
		assert.equal(outcomes().get(id), replaced ? "aside" : "passed");
	}
	const page = await get("/studio/history?outcome=rejected&defect=hands");
	assert.equal(page.text.match(/data-outcome="/g)?.length, 1);
	assert.match(page.text, /Rejected: hands or arms/);
	const own = await get(`/studio/history/${rejected.id}`);
	assert.match(own.text, /Rejected: hands or arms/);
	assert.match(own.text, /The child stands, seen from the front/, "the scene it was drawn from");
	assert.match(own.text, /Created with .*Full prompt.*Style: /s);
	assert.equal((await get("/studio/history/9999")).status, 404);
	assert.match((await get("/studio/history?outcome=kept&defect=hands")).text, /No pictures/);

	// A new try has its own to choose from, and what was settled stays so.
	await post(`/studio/concepts/${conceptId}/retry`);
	await harness.idle();
	assert.equal(outcomes().get(kept.id), "kept");
	assert.ok([...outcomes().values()].includes("waiting"));
});

test("in French, all a person reads is in French, and what they leave keeps the English it was tried in", async () => {
	const { app, db, harness, make } = start();
	const french = { "accept-language": "fr" };
	const read = async (path: string) => (await app.request(path, { headers: { ...HTML, ...french } })).text();
	const send = async (path: string, fields: Record<string, string>) => {
		const body = new URLSearchParams(fields);
		const response = await app.request(path, { method: "POST", headers: { ...WRITE, ...french }, body });
		await harness.idle();
		return response;
	};
	const childPage = await read("/studio/family/child");
	assert.match(childPage, />t-shirt jaune uni</);
	const settingsPage = await read("/studio/settings");
	assert.match(settingsPage, /Illustration classique/);
	assert.doesNotMatch(childPage + settingsPage, /plain yellow|picture book|two arms|anglais/);
	const before = currentRecipe(db)?.character ?? assert.fail();
	const fields = {
		description: "une fille de 4 ans aux cheveux bruns mi-longs, avec une frange",
		pronoun: "she",
		top: "pull rayé rouge",
		bottom: "pantalon bleu",
		shoes: "chaussures rouges",
		coat: "manteau vert à capuche, avec une fermeture éclair",
		pyjamas: "pyjama violet uni, avec un haut à col rond et à manches longues, et un pantalon long assorti",
		hat: "bonnet de laine rose à pompon",
		gloves: "gants de laine roses",
		swimsuit: "orange",
	};
	const asks = await send("/studio/upload/child", { ...fields, checked: "1" });
	assert.match(
		await asks.text(),
		/Le portrait ne correspond peut-être plus à la description/,
		"the portrait shows the clothes of before",
	);
	assert.deepEqual(currentRecipe(db)?.character, before);
	assert.ok((await send("/studio/upload/child", { ...fields, checked: "1", portrait: "same" })).status < 400);
	const after = currentRecipe(db)?.character;
	assert.deepEqual([after?.description, after?.coat, after?.top], [before.description, before.coat, "pull rayé rouge"]);

	const { path } = await make("sauter dans les flaques");
	const page = await read(path);
	assert.doesNotMatch(page.slice(page.indexOf("<body")), /[{}]/, "no word of the app’s own in what a person reads");
	// The fakes flag a picture at random, so only the page of every picture always has the first scene.
	const history = await read(`/studio/history/${pastPictures(db).at(-1)?.id}`);
	assert.match(history, /L’enfant est debout, vu de face, en pull rayé rouge et pantalon bleu/);
	assert.doesNotMatch(history, /<p>[^<]*The child/);
	const drawn = () => pastPictures(db)[0]?.prompt ?? "";
	await send(`${path}/imagine`, { wish: "L’enfant saute avec mamie." });
	assert.match(drawn(), /an adult \(a woman with short white hair/i);
	assert.doesNotMatch(drawn(), /mamie/i, "a name is never sent");
});

test("a card's words are a few keywords, and no two cards share one", async () => {
	const { post, get, db } = start();
	const picture = new Blob([jpeg()]);
	await post("/studio/upload/card", { label: "voiture", picture });
	const id = activeCards(db)[0]?.id ?? assert.fail();
	const words = { alias: ["voiture", "auto"] };
	assert.equal(told(await post(`/studio/cards/${id}/words`, words)).tell?.text, "Saved");
	const page = (await get(`/studio/cards/${id}`)).text;
	assert.match(page, /name="alias" value="auto"/);
	await post("/studio/upload/card", { label: "camion", picture });
	const other = activeCards(db).find(({ label }) => label === "camion")?.id;
	const refused = await post(`/studio/cards/${other}/words`, words);
	assert.equal(refused.status, 422, "it is the name of the first");
	assert.match(await refused.text(), /“voiture” already exists/);
	const moved = told(await post(`/studio/cards/${other}/words`, { alias: ["auto"] }));
	assert.equal(moved.tell?.text, "“auto” no longer shows “voiture”", "a word is where one last put it");
	assert.deepEqual(
		activeCards(db).map(({ label, aliases }) => [label, aliases]),
		[
			["camion", ["auto", "camion"]],
			["voiture", ["voiture"]],
		],
	);
});

test("a card loses only the words someone takes away, even from a page that does not show them all yet", async () => {
	const { post, db } = start();
	await post("/studio/upload/card", { label: "voiture", picture: new Blob([jpeg()]) });
	const id = activeCards(db)[0]?.id ?? assert.fail();
	const words = () => activeCards(db)[0]?.aliases.toSorted();
	await post(`/studio/cards/${id}/words`, { alias: ["auto"] });
	await post(`/studio/cards/${id}/name`, { label: "bagnole" });
	// The page was drawn before the card had that name, and knows nothing of the word it was then given.
	await post(`/studio/cards/${id}/words`, { alias: ["auto", "caisse"] });
	assert.deepEqual(words(), ["auto", "bagnole", "caisse", "voiture"]);
	await post(`/studio/cards/${id}/words`, { alias: ["caisse"], aliasGone: ["Auto"] });
	assert.deepEqual(words(), ["bagnole", "caisse", "voiture"]);
	// Taken away, then added again.
	await post(`/studio/cards/${id}/words`, { alias: ["voiture", "caisse"], aliasGone: ["voiture"] });
	assert.deepEqual(words(), ["bagnole", "caisse", "voiture"]);
});

test("an open card is shown to the child as large as the screen, and one that was taken out is not", async () => {
	const { get, post, db } = start({ adults: starterFamily("en") });
	await post("/studio/starter", { label: ["dormir"] });
	const [card] = activeCards(db);
	const page = async () => (await get(`/studio/cards/${card?.id}`)).text;
	const whole = async () => (await page()).match(/<dialog id="whole".*?<\/dialog>/s)?.[0];
	assert.match((await whole()) ?? "", new RegExp(`/studio/pictures/${card?.pictureId}".*<figcaption>dormir<`, "s"));
	const opens = (await page()).match(/<(\w+)[^>]* data-open="whole".*?<\/\1>/gs) ?? [];
	assert.equal(opens.length, 1, "its picture is the button");
	assert.match(opens[0] ?? "", new RegExp(`aria-label="Show full screen".*/studio/pictures/${card?.pictureId}"`, "s"));
	// The word is under it only when the live display has it too.
	await post("/studio/settings", { appName: "Pipelette", dailyLimit: "2", spokenLanguage: "fr" });
	assert.equal(readSettings(db).showWord, false);
	assert.doesNotMatch((await whole()) ?? "", /figcaption/);
	await post(`/studio/cards/${card?.id}/archive`);
	assert.equal(await whole(), undefined);
});

test("a card is given another word on its page, and a ready picture that has one is not offered again", async () => {
	const { get, post, db } = start({ adults: starterFamily("en") });
	await post("/studio/starter", { label: ["dormir", "manger"] });
	const id = activeCards(db).find(({ label }) => label === "dormir")?.id;
	assert.deepEqual(told(await post(`/studio/cards/${id}/name`, { label: "faire dodo" })).card, { was: id, now: id });
	assert.match((await get(`/studio/cards/${id}`)).text, /name="label" value="faire dodo"/);
	assert.doesNotMatch((await get("/studio?show=ready")).text, /value="dormir"/);
	assert.match((await get("/studio/upload/known?label=Faire%20dodo")).text, /Replaces the picture of “faire dodo”/);
	assert.equal((await get("/studio/upload/known?label=dormir")).text, "", "it would be a card of its own");
});

test("a card given the name of another asks before it takes its place, and one click brings both back", async () => {
	const { post, undo, db } = start({ adults: starterFamily("en") });
	await post("/studio/starter", { label: ["dormir", "manger"] });
	const cards = () => activeCards(db).map(({ id, label, pictureId }) => ({ id, label, pictureId }));
	const [sleep, eat] = cards();
	const taken = await post(`/studio/cards/${sleep?.id}/name`, { label: "Manger" });
	assert.equal(taken.status, 409, "the page then offers to ask again, with `replace`");
	assert.match(await taken.text(), /“manger” already exists/);
	assert.deepEqual(cards(), [sleep, eat]);
	const replaced = told(await post(`/studio/cards/${sleep?.id}/name`, { label: "Manger", replace: "1" }));
	assert.equal(replaced.tell?.text, "Picture of “manger” replaced");
	const [left, ...others] = cards();
	assert.deepEqual([left?.label, left?.pictureId, others], ["manger", sleep?.pictureId, []]);
	assert.deepEqual(replaced.card, { was: sleep?.id, now: left?.id });
	const back = told(await undo(replaced));
	assert.deepEqual(back.card, { was: left?.id, now: sleep?.id }, "one is on the card one was on");
	assert.deepEqual(cards(), [sleep, eat]);
});

test("a long list fetches a picture only as one comes to it, and a cropped one stays cropped there", async () => {
	const { get, post, db } = start({ adults: starterFamily("en") });
	await post("/studio/starter", { label: ["dormir", "manger"] });
	const [first, second] = activeCards(db);
	const outside = await post(`/studio/cards/${first?.id}/crop`, { x: "1", y: "0", size: "0.5" });
	assert.equal(outside.status, 422, "a crop stays inside the picture");
	await post(`/studio/cards/${first?.id}/crop`, { x: "0.1", y: "0.2", size: "0.5" });
	const { text } = await get("/studio");
	assert.match(text, new RegExp(`<img[^>]*src="/studio/pictures/${second?.pictureId}"[^>]*loading="lazy"`));
	assert.match(text, new RegExp(`viewBox="102.4 204.8 512 512"[^>]*>.*href="/studio/pictures/${first?.pictureId}"`));
});

test("a pictogram from when the studio took them stays a card, with its credit where it is shown and printed", async () => {
	const { get, post, db } = start();
	await post("/studio/upload/card", { label: "non", picture: new Blob([jpeg()]) });
	const id = activeCards(db)[0]?.id ?? assert.fail();
	const credit = "Pictograms: Sergio Palao, ARASAAC, Government of Aragon, CC BY-NC-SA";
	db.run("UPDATE cards SET source = 'arasaac', credit = :credit WHERE id = :id", { id, credit });
	for (const path of ["/studio", `/studio/print/sheet?card=${id}`]) {
		assert.match((await get(path)).text, /Sergio Palao, ARASAAC/);
	}
	assert.match((await get(`/studio/cards/${id}`)).text, /ARASAAC pictogram/);
});

test("each picture has the adult a person chose, or the one their words name", async () => {
	const { make, get } = start();
	const wish = "The child stands and holds the hand of {adult}.";
	const chosen = await make("donner la main", { wish, company: { adult: [2] } });
	assert.match((await get(chosen.path)).text, /People.*Mamie.*Tonton.*Place.*Automatic/s);
	assert.match(chosen.candidates[0]?.prompt ?? "", /an adult \(un homme chauve/i);
	const named = await make("faire un câlin", { wish: "The child hugs Mamie." });
	assert.match(named.candidates[0]?.prompt ?? "", /an adult \(a woman with short white hair/i);
});

test("each person of the family has a page of their own, and a number is never another person's", async () => {
	const { get, post, db } = start();
	assert.match((await get("/studio/family")).text, /Mamie.*Tonton.*Grand frère.*Bébé/s);
	const nurse = { name: "Nounou", description: "a woman with red hair, blue dress, white tights, black shoes" };
	assert.ok((await post("/studio/family/adults/new", { ...nurse, checked: "1" })).status < 400);
	await post("/studio/family/adults/3/remove");
	await post("/studio/family/adults/new", { ...nurse, name: "Nanou", checked: "1" });
	await post("/studio/family/adults/2", { name: "Tonton", description: "bald, brown jumper", checked: "1" });
	assert.deepEqual(
		currentRecipe(db)?.character.adults.map(({ id, name }) => [id, name]),
		[
			[1, "Mamie"],
			[2, "Tonton"],
			[4, "Nanou"],
		],
	);
	assert.equal(currentRecipe(db)?.character.siblings.length, 2, "and nobody else changed");
	for (const id of [1, 2]) {
		await post(`/studio/family/adults/${id}/remove`);
	}
	assert.equal((await post("/studio/family/adults/4/remove")).status, 422, "one adult stays");
	assert.equal((await post("/studio/family/siblings/new", { name: "Bébé", description: " " })).status, 422);
	assert.equal((await get("/studio/family/adults/99")).status, 404);
});

test("a description is looked at once before it is used, and the person has the last word", async () => {
	const { post, db } = start();
	const vague = { name: "Nounou", description: "une femme" };
	const said = await post("/studio/family/adults/new", vague);
	assert.match(
		await said.text(),
		/name="checked" value="1".*length and shape of the hair.*type="submit">Ignore and continue</s,
	);
	assert.equal(currentRecipe(db)?.character.adults.length, 2, "nothing is saved yet");
	await post("/studio/family/adults/new", { ...vague, checked: "1" });
	assert.equal(currentRecipe(db)?.character.adults.length, 3);

	const same = await post("/studio/upload/child", { ...boy, top: "blue jumper", bottom: "blue trousers", new: "1" });
	assert.match(await same.text(), /Same colour as “blue jumper”/);
	assert.equal(db.all("SELECT id FROM batches").length, 0);

	const red = { ...boy, top: "blue jumper", bottom: "blue trousers" };
	const portrait = await (await post("/studio/upload/child", { ...red, checked: "1" })).text();
	assert.match(portrait, /name="checked" value="1".*value="keep"/s, "what was read is not said again");
	await post("/studio/upload/child", { ...red, checked: "1", portrait: "keep" });
	assert.equal(currentRecipe(db)?.character.top, "blue jumper");
});

test("nobody is told apart from who they were before", async () => {
	const { post, harness } = start();
	const told: (readonly string[])[] = [];
	const { assistant = assert.fail() } = harness;
	const { advise } = assistant;
	assistant.advise = (draft, language) => {
		told.push(draft.others);
		return advise.call(assistant, draft, language);
	};
	const uncle = {
		name: "Tonton",
		description: "un homme chauve à lunettes, pull marron, pantalon gris, bottes noires",
	};
	await post("/studio/family/adults/2", uncle);
	await post("/studio/advice/adult?who=2", uncle);
	await post("/studio/advice/sibling?who=2", uncle);
	const has = (one: readonly string[], text: string) => one.some((look) => look.includes(text));
	assert.deepEqual(
		told.map((others) => ["short white hair", "chauve", "fair hair"].map((text) => has(others, text))),
		[
			[true, false, true],
			[true, false, true],
			[true, true, false],
		],
	);
});

test("the assistant fills in a description for the person to read, and saves nothing", async () => {
	const { post, db } = start();
	const before = currentRecipe(db)?.version;
	const answer = await post("/studio/advice/child", { note: "a boy of 5 who loves red", pronoun: "they" });
	assert.match(await answer.text(), /data-apply.*data-field="top" data-value="[^"]+"/s);
	assert.equal(currentRecipe(db)?.version, before);
	assert.equal((await post("/studio/advice/anything", {})).status, 404);
});

test("the cards that show someone who changed are offered to be drawn again, and each stays until a person chooses", async () => {
	const { make, post, get, db, harness } = start();
	const { conceptId, candidates } = await make("faire un câlin", { wish: "The child hugs Mamie." });
	await post(`/studio/candidates/${candidates.find(({ replaced }) => !replaced)?.id}/approve`);
	const [card] = activeCards(db);
	assert.doesNotMatch((await get("/studio/family")).text, /card to update/);
	const looks = "a woman with long grey hair, blue dress, black tights, black shoes";
	await post("/studio/family/adults/1", { name: "Mamie", description: looks, checked: "1" });
	assert.match((await get("/studio/family")).text, /1 card to update/);
	assert.match((await get("/studio")).text, /To update <span>1<\/span>/);
	assert.match((await get(`/studio/cards/${card?.id}`)).text, /The family or a place has changed/);
	const answer = await post("/studio/cards/redraw", { card: [String(card?.id)] });
	assert.match(told(answer).tell?.text ?? "", /^Updating “faire un câlin”…$/);
	await harness.idle();
	const [again] = batchesOf(db, conceptId);
	assert.match(candidatesOf(db, again?.id ?? 0)[0]?.prompt ?? "", /long grey hair/);
	assert.equal(activeCards(db)[0]?.id, card?.id);
	assert.doesNotMatch((await get("/studio/family")).text, /card to update/, "it is not asked for twice");
	assert.equal((await post("/studio/cards/redraw", {})).status, 422);
});

test("a place is described once for every picture there", async () => {
	const { post, get, db } = start();
	assert.equal((await post("/studio/places/new", { name: "Jardin", description: "" })).status, 422);
	const kept = await post("/studio/places/new", {
		name: "Jardin",
		description: "un jardin avec un pommier",
		checked: "1",
	});
	assert.deepEqual([kept.headers.get("hx-redirect"), told(kept).tell?.text], ["/studio/places", "Saved"]);
	assert.match((await get("/studio/places")).text, /un jardin avec un pommier/);
	const id = places(db)[0]?.id;
	await post(`/studio/places/${id}`, { name: "Jardin", description: "un jardin avec un cerisier", checked: "1" });
	assert.deepEqual(
		places(db).map(({ description }) => description),
		["un jardin avec un cerisier"],
	);
	await post(`/studio/places/${id}/remove`);
	assert.equal(places(db).length, 0);
});

test("a child of one's own is chosen among portraits, keeps the family, and the drawing is deleted", async () => {
	const { post, get, harness, db } = start();
	const drawing = new Blob([jpeg()]);
	const answer = await post("/studio/upload/child", { ...boy, new: "1", checked: "1", drawing });
	const path = answer.headers.get("hx-redirect") ?? "";
	assert.match(path, /^\/studio\/drafts\/\d+$/);
	await harness.idle();
	assert.match((await get(path)).text, /Choose a portrait/);
	assert.equal(currentRecipe(db)?.character.pronoun, "she", "nothing changes before one is chosen");
	const chosen = db.get<{ id: number; pictureId: number }>(
		"SELECT id, picture_id AS pictureId FROM candidates ORDER BY id LIMIT 1",
	);
	await post(`${path}/choose`, { candidate: String(chosen?.id) });
	const recipe = currentRecipe(db);
	assert.deepEqual([recipe?.referenceId, recipe?.character.pronoun], [chosen?.pictureId, "he"]);
	assert.deepEqual(recipe?.character.adults, ADULTS);
	assert.equal(db.all("SELECT id FROM pictures WHERE origin = 'drawing'").length, 0);
	assert.ok(pictureOf(db, chosen?.pictureId ?? 0) !== undefined);

	await post("/studio/settings", { dailyLimit: "2", appName: "Pipelette", style: "Watercolour." });
	await post("/studio/family/child/versions/1");
	assert.equal(currentRecipe(db)?.character.pronoun, "she", "the child of before may come back");
	assert.equal(currentRecipe(db)?.style, "Watercolour.", "and the style is not theirs");
	await post(`${path}/choose`, { candidate: String(chosen?.id) });
	await post("/studio/start/child");
	assert.deepEqual([currentRecipe(db)?.character.pronoun, currentRecipe(db)?.style], ["she", "Watercolour."]);
	await post(`${path}/again`);
	await harness.idle();
	assert.match(pastPictures(db)[0]?.prompt ?? "", /Watercolour/, "nor of a portrait asked for before it changed");
});

test("someone of the family who is not the owner makes pictures, and changes neither the settings nor the family", async () => {
	const { post, make, db } = start({ person: "other@example.org" });
	assert.ok((await make("dormir")).candidates.length >= 3);
	assert.equal((await post("/studio/settings", { appName: "Mine", dailyLimit: "100" })).status, 403);
	for (const path of ["upload/child", "family/adults/1", "family/adults/1/remove", "places/new", "advice/child"]) {
		assert.equal((await post(`/studio/${path}`, {})).status, 403, path);
	}
	assert.equal(readSettings(db).dailyLimit, 2);
});

test("the owner changes the settings, and a value that is not possible changes nothing", async () => {
	const { post, get, db } = start();
	const settings = { appName: "Images", spokenLanguage: "fr", quickButtons: ["stop", "encore"], dailyLimit: "1,5" };
	const saved = await post("/studio/settings", { ...settings, continuous: "1", interfaceLanguage: "fr" });
	assert.equal(told(saved).tell?.text, "Enregistré", "in the language one just chose");
	const kept = readSettings(db);
	assert.deepEqual([kept.appName, kept.quickButtons, kept.dailyLimit], ["Images", ["stop", "encore"], 1.5]);
	assert.deepEqual([kept.listening, kept.showWord, kept.interfaceLanguage], ["continuous", false, "fr"]);
	assert.equal((await post("/studio/settings", { ...settings, dailyLimit: "a lot" })).status, 422);
	assert.equal(readSettings(db).dailyLimit, 1.5);
	assert.match((await get("/studio/settings")).text, /Réglages/);

	// The style is the recipe's: another one makes a version, and the same one, or none, does not.
	const version = () => currentRecipe(db)?.version;
	assert.equal(version(), 1);
	await post("/studio/settings", { ...settings, style: "Watercolour, plain white background." });
	await post("/studio/settings", { ...settings, style: "Watercolour, plain white background." });
	assert.deepEqual([version(), currentRecipe(db)?.style], [2, "Watercolour, plain white background."]);
	assert.equal((await post("/studio/settings", { ...settings, appName: "Lost", style: " " })).status, 422);
	assert.equal(readSettings(db).appName, "Images", "nothing is half saved");
});

test("what the day has cost is a ring in the menu, and in full where its limit is set", async () => {
	const { get, spending } = start();
	const ring = async () => (await get("/studio")).text.match(/<a id="gauge".*?<\/a>/s)?.[0] ?? "";
	assert.match(await ring(), /href="\/studio\/settings#spending".*<span class="sr-only">Today: \$0.00 of \$2.00</s);
	assert.match(await ring(), /stroke-dasharray="0 1"/);
	spending.reserve("picture", "test-brush", 0.5);
	assert.match(await ring(), /stroke-dasharray="0.25 1"/);
	assert.doesNotMatch(await ring(), /data-full/);
	assert.match((await get("/studio/settings")).text, /id="spending".*Today: \$0.50 of \$2.00/s);
	spending.reserve("picture", "test-brush", 1.4);
	assert.match(await ring(), /data-full/, "there is hardly any left");
});

test("a settings page opened before the app's style changed never puts the old one back, and its owner may", async () => {
	const { post, get, db } = start();
	const { style, formerStyles } = starterRecipe();
	const [former = assert.fail()] = formerStyles;
	addRecipe(db, { style: former, by: BY });
	const formOf = (html: string) => ({
		...{ appName: "Pipelette", dailyLimit: "2" },
		styleShown: /name="styleShown" value="([^"]*)"/.exec(html)?.[1]?.replaceAll("&#39;", "'") ?? assert.fail(),
	});
	const stale = formOf((await get("/studio/settings")).text);
	assert.equal(stale.styleShown, former);
	renewStyle(db);
	const now = () => currentRecipe(db)?.style;
	const { styleShown: _, ...older } = stale;
	const french = wordingOf(db, "fr", former) ?? assert.fail();
	for (const form of [
		{ ...stale, style: former },
		{ ...older, style: former },
		{ ...older, style: french },
	]) {
		assert.equal((await post("/studio/settings", form)).status, 204);
		assert.equal(now(), style, "nobody wrote it");
	}
	await post("/studio/settings", { ...older, style: "Ink alone." });
	assert.equal(now(), "Ink alone.", "what someone writes in an older page is kept");
	await post("/studio/settings", { ...stale, style: `${former} In blue.` });
	assert.equal(now(), `${former} In blue.`, "and in a stale one");

	const fresh = formOf((await get("/studio/settings")).text);
	await post("/studio/settings", { ...fresh, style: former });
	assert.equal(now(), former, "the owner put the old words back");
	renewStyle(db);
	assert.equal(now(), former);
	assert.equal((await post("/studio/settings", { ...fresh, style: " " })).status, 422);
});

test("what a model or a person wrote is text on the page, never markup", async () => {
	const { make, get } = start();
	const { path } = await make("<img src=x onerror=alert(1)>", {
		wish: "The child </textarea><script>alert(1)</script> stands, both arms down.",
	});
	assert.doesNotMatch((await get(path)).text, /<img src=x|<script>alert/);
});
