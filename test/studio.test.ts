// The studio through the app: a concept typed becomes pictures, a person decides, and nobody else does.
import "./instance.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { activeCards, conceptOf } from "../src/bank/bank.ts";
import { pictureOf } from "../src/bank/pictures.ts";
import { readSettings } from "../src/bank/settings.ts";
import { appDir } from "../src/config.ts";
import { batchesOf, batchOf, candidatesOf } from "../src/generate/batches.ts";
import { pastPictures } from "../src/generate/history.ts";
import { places } from "../src/recipe/places.ts";
import { currentRecipe, starterConcepts, starterFamily, useStarterRecipe } from "../src/recipe/recipes.ts";
import { createApp } from "../src/server/app.tsx";
import type { Services } from "../src/server/services.ts";
import { ADULTS, BY, fakeServices, jpeg, SIBLINGS } from "./fixtures.ts";

const HTML = { accept: "text/html", "accept-language": "en" };
const WRITE = { "hx-request": "true", "accept-language": "en" };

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

type Start = { recipe?: boolean; person?: string; adults?: typeof ADULTS };
function start({ recipe = true, person = BY, adults = ADULTS }: Start = {}) {
	const services: Services = fakeServices();
	if (recipe) {
		useStarterRecipe(services.db, BY, { adults, siblings: SIBLINGS });
	}
	const app = createApp(services, { identify: async () => person, owner: BY });
	const post = (path: string, fields: Record<string, string | string[] | Blob> = {}, headers = {}) => {
		const body = new FormData();
		for (const [name, value] of Object.entries(fields)) {
			for (const one of Array.isArray(value) ? value : [value]) {
				body.append(name, one);
			}
		}
		return app.request(path, { method: "POST", headers: { ...WRITE, ...headers }, body });
	};
	const get = async (path: string) => {
		const response = await app.request(path, { headers: HTML });
		return { status: response.status, text: await response.text(), response };
	};
	/** Orders `label` and waits for its pictures. */
	const make = async (label: string, fields: Record<string, string | string[] | Blob> = {}) => {
		const response = await post("/studio/upload/order", { label, ...fields });
		const path = response.headers.get("hx-redirect") ?? "";
		await services.harness.idle();
		const conceptId = Number(path.split("/").at(-1));
		const [batch] = batchesOf(services.db, conceptId);
		assert.ok(batch !== undefined, await response.text());
		return { path, conceptId, batch, candidates: candidatesOf(services.db, batch.id) };
	};
	return { ...services, app, post, get, make };
}

test("the studio opens after its first steps: the child, then the family, then the pictures, which may wait", async () => {
	const { get, post, db } = start({ recipe: false });
	const step = async () => (await get("/studio/start")).text;
	for (const path of ["/studio", "/studio/new", "/studio/family", "/studio/places"]) {
		assert.equal((await get(path)).response.headers.get("location"), "/studio/start", path);
	}
	assert.equal((await post("/studio/upload/order", { label: "manger" })).status, 422, "nor by a request");
	assert.match(await step(), /Who is the child in the pictures\?/);
	assert.equal((await post("/studio/start/child")).headers.get("hx-redirect"), "/studio/start?step=family");
	assert.match(await step(), /Who is around the child\?/);
	assert.equal((await get("/studio")).response.headers.get("location"), "/studio/start", "half done is not done");
	assert.equal((await post("/studio/start/family", { checked: "1" })).status, 422, "one adult at least");
	assert.equal((await post("/studio/start/family", family)).headers.get("hx-redirect"), "/studio/start?step=pictures");
	assert.deepEqual(currentRecipe(db)?.character.adults, ADULTS);
	assert.equal((await get("/studio")).status, 200, "the pictures may wait");
	assert.match((await get("/studio/start?step=done")).text, /It is ready/);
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

test("the ready pictures are cards at once for the family they show, and are drawn again for any other", async () => {
	const { get, post, db, harness } = start({ adults: starterFamily("en") });
	assert.match((await get("/studio/starter")).text, /Ready now.*se laver les mains.*lire une histoire/s);
	await post("/studio/starter", { label: ["dormir", "lire une histoire"] });
	assert.deepEqual(
		activeCards(db).map(({ label, source, approvedBy }) => [label, source, approvedBy]),
		[
			["dormir", "starter", BY],
			["lire une histoire", "starter", BY],
		],
	);
	assert.equal((await post("/studio/starter", { label: ["no such picture"] })).status, 422);

	const other = start();
	const page = (await other.get("/studio/starter")).text;
	assert.match(page, /Ready now.*dormir.*To draw again with your family.*lire une histoire/s);
	const answer = await other.post("/studio/starter", { label: ["dormir", "lire une histoire", "maison"] });
	assert.equal(answer.headers.get("hx-redirect"), "/studio/review");
	await other.harness.idle();
	assert.deepEqual(
		activeCards(other.db).map(({ label }) => label),
		["dormir"],
		"nothing drawn is a card before a person says so",
	);
	const waiting = (await other.get("/studio/review")).text;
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

test("a concept typed and one click give pictures, and one added to the bank is a card", async () => {
	const { make, get, post, db } = start();
	const { path, candidates } = await make("sauter dans les flaques");
	assert.ok(candidates.length >= 3);
	const page = (await get(path)).text;
	assert.match(page, /sauter dans les flaques/);
	assert.doesNotMatch(page, /every 1500ms/);
	const chosen = candidates.find(({ replaced }) => !replaced)?.id;
	const outside = await post(`/studio/candidates/${chosen}/approve`, { size: "0.5", x: "1", y: "0" });
	assert.equal(outside.status, 422, "a crop stays inside the picture");
	const added = await post(`/studio/candidates/${chosen}/approve`, { size: "0.5", x: "0.5", y: "0" });
	const [card] = activeCards(db);
	assert.equal(added.headers.get("hx-redirect"), `${path}?added=1`);
	assert.deepEqual([card?.crop, card?.candidateId, card?.approvedBy], [{ x: 0.5, y: 0, size: 0.5 }, chosen, BY]);
	assert.match((await get(`${path}?added=1`)).text, new RegExp(`is in the bank.*/studio/cards/${card?.id}`, "s"));
	assert.match((await get(`/studio/cards/${card?.id}`)).text, /Change the picture/);
});

test("a picture is added from the list of those that wait, which then shows what is left", async () => {
	const { make, post, get, db } = start();
	const { candidates } = await make("manger", { wish: "The child eats an apple at the table." });
	assert.match((await get("/studio/review")).text, /manger/);
	const last = candidates.find(({ replaced }) => !replaced);
	const answer = await post(`/studio/candidates/${last?.id}/approve`, { list: "1" });
	assert.equal(answer.headers.get("hx-retarget"), "#waiting");
	assert.doesNotMatch(await answer.text(), /manger/);
	assert.equal(activeCards(db).length, 1);
});

test("a second picture for a concept that has a card is refused until the person says to replace it", async () => {
	const { make, post, db } = start();
	const { candidates } = await make("manger");
	await post(`/studio/candidates/${candidates[0]?.id}/approve`);
	const refused = await post(`/studio/candidates/${candidates[1]?.id}/approve`);
	assert.equal(refused.status, 422);
	assert.match(await refused.text(), /already has a picture/);
	await post(`/studio/candidates/${candidates[1]?.id}/approve`, { replace: "1" });
	assert.deepEqual(
		activeCards(db).map(({ candidateId }) => candidateId),
		[candidates[1]?.id],
	);
});

test("other ideas, a picture described, and a detail changed each make a batch, in the words of who asked", async () => {
	const { make, post, get, harness, db } = start();
	const { conceptId, path, candidates } = await make("boire");
	await post(`${path}/retry`);
	const wish = "The child sits at a table, seen from the side, and holds a cup with both hands.";
	await post(`${path}/imagine`, { wish });
	await post(`/studio/candidates/${candidates[0]?.id}/fix`, { defect: ["hands", "made up"], asked: "the cup is blue" });
	await harness.idle();
	const [edited, wished, retried] = batchesOf(db, conceptId);
	assert.equal(edited?.parentId, candidates[0]?.id);
	assert.match(candidatesOf(db, edited?.id ?? 0)[0]?.prompt ?? "", /"the cup is blue".*hand/s);
	assert.deepEqual([edited?.wanted, wished?.wanted, retried?.wanted], [1, 1, 3]);
	const page = (await get(path)).text;
	assert.match(page, /Changed: “the cup is blue”/);
	assert.ok(page.includes(wish));
	assert.equal((await post(`${path}/imagine`, { wish: " " })).status, 422);
	assert.equal((await post(`/studio/candidates/${candidates[0]?.id}/fix`, { asked: " " })).status, 422);
});

test("the first drawing of an idea can be added until one of its drawings is in the bank", async () => {
	const { make, post, get, db } = start();
	const { path, candidates } = await make("sauter");
	const [first, second] = candidates.filter(({ replaced }) => !replaced);
	assert.ok(first && second);
	// The second becomes what was drawn again in place of the first.
	db.run("UPDATE candidates SET place = :place, round = :round WHERE id = :id", {
		id: second.id,
		place: first.place,
		round: first.round + 1,
	});
	const offers = async () => (await get(path)).text.includes(`/studio/candidates/${first.id}/approve`);
	assert.ok(await offers());
	const answer = await (await post(`/studio/candidates/${second.id}/reject`)).text();
	assert.ok(answer.includes(`/studio/candidates/${first.id}/approve`), "it may be the one they prefer");
	await post(`/studio/candidates/${second.id}/reconsider`);
	await post(`/studio/candidates/${second.id}/approve`);
	assert.ok(!(await offers()));
});

test("a word already settled still shows what it could be taken for, since its other ideas can be chosen", async () => {
	const { make, post, get } = start();
	const settle = async (label: string) => {
		const { path, candidates } = await make(label);
		await post(`/studio/candidates/${candidates.find(({ replaced }) => !replaced)?.id}/approve`);
		return (await get(path)).text;
	};
	assert.doesNotMatch(await settle("se laver les dents"), /Not to be mistaken for/);
	const page = await settle("se laver les mains");
	assert.match(page, /You decide\..*Not to be mistaken for.*se laver les dents/s);
});

test("what is asked for shows where it was asked, at once, with a place for each picture to come", async () => {
	const { make, post } = start();
	const { path } = await make("boire");
	const answer = await post(`${path}/retry`, {}, { "hx-target": "batches" });
	const html = await answer.text();
	assert.match(html, /^<div id="batches"/);
	assert.equal(html.match(/class="awaited" data-step="(?:writing|drawing)"/g)?.length, 3);
	assert.match(html, /every 1500ms/, "and the page asks again");
});

test("a picture rejected by mistake is taken back", async () => {
	const { make, post, db } = start();
	const { candidates } = await make("boire");
	const id = candidates.find(({ replaced }) => !replaced)?.id ?? 0;
	const decision = () => db.get<{ decision: string | null }>("SELECT decision FROM candidates WHERE id = :id", { id });
	assert.match(await (await post(`/studio/candidates/${id}/reject`)).text(), /reconsider/);
	assert.equal(decision()?.decision, "rejected");
	await post(`/studio/candidates/${id}/reject`, { reason: "hands" });
	await post(`/studio/candidates/${id}/reconsider`);
	assert.equal(decision()?.decision, null);
});

test("a page asks again only while a batch runs, and is told only what changed", async () => {
	const { make, get, db } = start();
	const { path, batch } = await make("jouer");
	const page = (await get(path)).text;
	assert.doesNotMatch(page, /every 1500ms/);
	const all = await get(`${path}/changes?seen=&last=0`);
	assert.match(all.text, /id="batches"[^>]*hx-swap-oob/);
	const slots = [...page.matchAll(/id="(slot-\d+-\d+)"/g)].map(([, id]) => id);
	assert.equal(slots.length, 3);
	const seen = [`head-${batch.id}.x`, ...slots.map((id) => `${id}.x`)].join();
	const changed = await get(`${path}/changes?seen=${seen}&last=${batch.id}`);
	assert.equal(changed.text.match(/id="slot-/g)?.length, 3);
	assert.equal(db.all("SELECT id FROM batches").length, 1);
});

test("a child is never ordered in the bath, whoever describes the picture", async () => {
	const { post, db } = start();
	for (const [label, wish] of [
		["bain", "The child sits in a bath full of foam."],
		["jouer", "l’enfant est tout nu dans son bain"],
	] as const) {
		const refused = await post("/studio/upload/order", { label, wish });
		assert.equal(refused.status, 422);
		assert.match(await refused.text(), /never drawn in the bath/);
	}
	assert.equal(db.all("SELECT id FROM candidates").length, 0);
});

test("every picture drawn stays to be looked at, with what became of it and why", async () => {
	const { get, post, make, db, harness } = start();
	assert.match((await get("/studio/history")).text, /Every picture you have drawn shows here/);
	const { conceptId, candidates } = await make("sauter");
	const [kept, rejected] = candidates.filter(({ replaced }) => !replaced);
	assert.ok(kept && rejected);
	await post(`/studio/candidates/${rejected.id}/reject`, { reason: "hands" });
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
	assert.match(own.text, /Drawn by .*The whole request.*Style: /s);
	assert.equal((await get("/studio/history/9999")).status, 404);
	assert.match((await get("/studio/history?outcome=kept&defect=hands")).text, /No picture matches/);

	// A new try has its own to choose from, and what was settled stays so.
	await post(`/studio/concepts/${conceptId}/retry`);
	await harness.idle();
	assert.equal(outcomes().get(kept.id), "kept");
	assert.ok([...outcomes().values()].includes("waiting"));
});

test("a photo goes with the order, and is deleted once a picture is added", async () => {
	const { make, post, get, db } = start();
	const photo = new Blob([jpeg()], { type: "image/jpeg" });
	const { path, candidates } = await make("notre piscine", { photo });
	assert.equal(db.all("SELECT id FROM photos").length, 1);
	assert.match((await get(path)).text, /Delete the photo now/);
	const added = await post(`/studio/candidates/${candidates[0]?.id}/approve`);
	assert.ok(added.status < 400, await added.text());
	assert.equal(db.all("SELECT id FROM photos").length, 0);
});

test("in French, all a person reads is in French, and what they leave keeps the English it was tried in", async () => {
	const { app, db, harness } = start();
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
	assert.match(settingsPage, /Illustration réaliste/);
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
	assert.match(await asks.text(), /Faut-il redessiner le portrait/, "the portrait shows the clothes of before");
	assert.deepEqual(currentRecipe(db)?.character, before);
	assert.ok((await send("/studio/upload/child", { ...fields, checked: "1", portrait: "same" })).status < 400);
	const after = currentRecipe(db)?.character;
	assert.deepEqual([after?.description, after?.coat, after?.top], [before.description, before.coat, "pull rayé rouge"]);

	const path =
		(await send("/studio/upload/order", { label: "sauter dans les flaques" })).headers.get("hx-redirect") ?? "";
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

test("a family's own picture becomes a card, and a file that is not one is refused by its content", async () => {
	const { post, get, db, harness } = start();
	const { assistant = assert.fail() } = harness;
	assistant.words = async () => ({ value: { kind: "object", aliases: ["doudou", "la peluche"] }, cost: 0 });
	const fake = new Blob(["<svg onload=alert(1)>"], { type: "image/jpeg" });
	assert.equal((await post("/studio/upload/card", { label: "doudou", picture: fake })).status, 422);
	const picture = new Blob([jpeg()]);
	await post("/studio/upload/card", { label: "doudou", picture });
	const [card] = activeCards(db);
	assert.deepEqual([card?.label, card?.source], ["doudou", "upload"]);
	assert.deepEqual(card?.aliases, ["doudou", "la peluche"], "it answers to the other words found for it");
	assert.match((await get("/studio/new/known?label=doudou&replace=1")).text, /already has a card/);
	assert.equal((await post("/studio/upload/card", { label: "doudou", picture })).status, 422);
	assert.ok((await post("/studio/upload/card", { label: "doudou", picture, replace: "1" })).status < 400);
	assert.equal(activeCards(db).length, 1);
});

test("a card's words are a few keywords, with those it never shows for, and no two cards share one", async () => {
	const { post, get, db } = start();
	const picture = new Blob([jpeg()]);
	await post("/studio/upload/card", { label: "voiture", picture });
	const id = activeCards(db)[0]?.id ?? assert.fail();
	const words = { alias: ["voiture", "auto"], avoid: ["voiture de police"], kind: "object" };
	const answer = await post(`/studio/cards/${id}/words`, words);
	assert.equal(answer.headers.get("hx-refresh"), "true", "the page then says the new words");
	const page = (await get(`/studio/cards/${id}`)).text;
	assert.match(page, /name="alias" value="auto"/);
	assert.match(page, /name="avoid" value="voiture de police"/);
	await post("/studio/upload/card", { label: "camion", picture });
	const other = activeCards(db).find(({ label }) => label === "camion")?.id;
	assert.equal((await post(`/studio/cards/${other}/words`, { ...words, avoid: [] })).status, 422);
});

test("a card is given another word on its page, and a ready picture that has one is not offered again", async () => {
	const { get, post, db } = start({ adults: starterFamily("en") });
	await post("/studio/starter", { label: ["dormir", "manger"] });
	const id = activeCards(db).find(({ label }) => label === "dormir")?.id;
	assert.equal((await post(`/studio/cards/${id}/name`, { label: "faire dodo" })).headers.get("hx-refresh"), "true");
	assert.match((await get(`/studio/cards/${id}`)).text, /name="label" value="faire dodo"/);
	assert.doesNotMatch((await get("/studio/starter")).text, /value="dormir"/);
	assert.match((await get("/studio/new/known?label=dormir")).text, /“faire dodo” already has a card/);
	const taken = await post(`/studio/cards/${id}/name`, { label: "manger" });
	assert.equal(taken.status, 422);
	assert.match(await taken.text(), /“manger” already has a picture/);
});

test("a long list fetches a picture only as one comes to it, and a cropped one stays cropped there", async () => {
	const { get, post, db } = start({ adults: starterFamily("en") });
	await post("/studio/starter", { label: ["dormir", "manger"] });
	const [first, second] = activeCards(db);
	await post(`/studio/cards/${first?.id}/crop`, { x: "0.1", y: "0.2", size: "0.5" });
	const { text } = await get("/studio");
	assert.match(text, new RegExp(`<img[^>]*src="/studio/pictures/${second?.pictureId}"[^>]*loading="lazy"`));
	assert.match(text, new RegExp(`viewBox="102.4 204.8 512 512"[^>]*>.*href="/studio/pictures/${first?.pictureId}"`));
});

test("an abstract word gets a suggestion instead of pictures: sign it, bring a picture, or draw it all the same", async () => {
	const { make, get, post, db, harness } = start();
	const { path, conceptId, batch, candidates } = await make("Encore");
	assert.equal(candidates.length, 0);
	const { text } = await get(path);
	assert.match(text, /This is an abstract word.*French sign language/);
	assert.match(text, /href="\/studio\/upload\?label=Encore"/);
	assert.doesNotMatch(text, /Draw 3 new pictures/);
	assert.doesNotMatch((await get("/studio/review")).text, /Encore/, "it waits for nobody");
	await post("/studio/upload/card", { label: "encore", picture: new Blob([jpeg()]) });
	assert.equal(conceptOf(db, conceptId)?.kind, "core", "a picture of theirs stays the card of an abstract word");
	await post(`/studio/batches/${batch.id}/continue`);
	await harness.idle();
	assert.equal(candidatesOf(db, batch.id).filter(({ replaced }) => !replaced).length, 3);
	const drawn = (await get(path)).text;
	assert.doesNotMatch(drawn, /This is an abstract word/);
	assert.match(drawn, /Draw 3 new pictures/);
});

test("a pictogram from when the studio took them stays a card, with its credit where it is shown and printed", async () => {
	const { get, post, db } = start();
	await post("/studio/upload/card", { label: "non", picture: new Blob([jpeg()]) });
	const id = activeCards(db)[0]?.id ?? assert.fail();
	const credit = "Pictograms: Sergio Palao, ARASAAC, Government of Aragon, CC BY-NC-SA";
	db.run("UPDATE cards SET source = 'arasaac', credit = :credit WHERE id = :id", { id, credit });
	for (const path of ["/studio", `/studio/print/sheet?card=${id}&word=1`]) {
		assert.match((await get(path)).text, /Sergio Palao, ARASAAC/);
	}
	assert.match((await get(`/studio/cards/${id}`)).text, /A pictogram from ARASAAC/);
});

test("each picture has the adult a person chose, or the one their words name", async () => {
	const { make, get } = start();
	assert.match((await get("/studio/new")).text, /Automatic.*Mamie.*Tonton/s);
	const wish = "The child stands and holds the hand of {adult}.";
	const chosen = await make("donner la main", { wish, adult: "2" });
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
	assert.match(await said.text(), /Describe the hair.*name="checked" value="1"/s);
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
	assert.doesNotMatch((await get("/studio/family")).text, /as they were before/);
	const looks = "a woman with long grey hair, blue dress, black tights, black shoes";
	await post("/studio/family/adults/1", { name: "Mamie", description: looks, checked: "1" });
	assert.match((await get("/studio/family")).text, /One card shows your family or a place as they were before/);
	assert.match((await get("/studio")).text, /\/studio\/family\/pictures/);
	assert.match((await get(`/studio/cards/${card?.id}`)).text, /Someone or a place has changed since this picture/);
	await post("/studio/family/pictures", { concept: [String(conceptId)] });
	await harness.idle();
	const [again] = batchesOf(db, conceptId);
	assert.match(candidatesOf(db, again?.id ?? 0)[0]?.prompt ?? "", /long grey hair/);
	assert.equal(activeCards(db)[0]?.id, card?.id);
	assert.doesNotMatch((await get("/studio/family")).text, /as they were before/, "it is not asked for twice");
	assert.equal((await post("/studio/family/pictures", {})).status, 422);
});

test("a place is described once for every picture there", async () => {
	const { post, get, db } = start();
	assert.equal((await post("/studio/places/new", { name: "Jardin", description: "" })).status, 422);
	await post("/studio/places/new", { name: "Jardin", description: "un jardin avec un pommier", checked: "1" });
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
	assert.match((await get(path)).text, /Choose the portrait/);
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
	await post("/studio/settings", { ...settings, continuous: "1", interfaceLanguage: "fr" });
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

test("what a model or a person wrote is text on the page, never markup", async () => {
	const { make, get } = start();
	const { path } = await make("<img src=x onerror=alert(1)>", {
		wish: "The child </textarea><script>alert(1)</script> stands, both arms down.",
	});
	assert.doesNotMatch((await get(path)).text, /<img src=x|<script>alert/);
});
