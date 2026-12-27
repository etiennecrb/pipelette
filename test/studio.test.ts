// The studio through the app: a concept typed becomes pictures, a person decides, and nobody else does.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeCards, conceptOf } from "../src/bank/bank.ts";
import { pictureOf } from "../src/bank/pictures.ts";
import { readSettings } from "../src/bank/settings.ts";
import { batchesOf, candidatesOf } from "../src/generate/batches.ts";
import { pastPictures } from "../src/generate/history.ts";
import { currentRecipe, useStarterRecipe } from "../src/recipe/recipes.ts";
import { createApp } from "../src/server/app.tsx";
import type { Services } from "../src/server/services.ts";
import { ADULTS, BY, fakeServices, jpeg, SIBLINGS } from "./fixtures.ts";

const HTML = { accept: "text/html", "accept-language": "en" };
const WRITE = { "hx-request": "true", "accept-language": "en" };

/** The family as a form sends it. */
const family = {
	adultId: ADULTS.map(() => ""),
	adultName: ADULTS.map(({ name }) => name),
	adultLooks: ADULTS.map(({ description }) => description),
};

type Start = { recipe?: boolean; person?: string; adults?: typeof ADULTS };
function start({ recipe = true, person = BY, adults = ADULTS }: Start = {}) {
	const services: Services = fakeServices();
	if (recipe) {
		useStarterRecipe(services.db, BY, { adults, siblings: SIBLINGS });
	}
	const app = createApp(services, { identify: async () => person, owner: BY });
	const post = (path: string, fields: Record<string, string | string[] | Blob> = {}) => {
		const body = new FormData();
		for (const [name, value] of Object.entries(fields)) {
			for (const one of Array.isArray(value) ? value : [value]) {
				body.append(name, one);
			}
		}
		return app.request(path, { method: "POST", headers: WRITE, body });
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

test("the first start leads the owner to a character, then to its pictures, which they keep or not", async () => {
	const { get, post, db } = start({ recipe: false });
	const first = await get("/studio");
	assert.equal(first.response.headers.get("location"), "/studio/recipe");
	assert.match((await get("/studio/recipe")).text, /Use this character/);
	assert.equal((await post("/studio/recipe/starter")).status, 422, "not before the family has said who it is");
	assert.equal(currentRecipe(db), undefined);
	assert.equal((await post("/studio/recipe/starter", family)).headers.get("hx-redirect"), "/studio/starter");
	assert.deepEqual(currentRecipe(db)?.character.adults, ADULTS);
	assert.equal(activeCards(db).length, 0);
	await post("/studio/starter/pictures", { label: ["dormir", "mettre son manteau"] });
	assert.deepEqual(
		activeCards(db).map(({ label, source, approvedBy }) => [label, source, approvedBy]),
		[
			["dormir", "starter", BY],
			["mettre son manteau", "starter", BY],
		],
	);
});

test("a concept typed and one click give pictures, and one added to the bank is a card", async () => {
	const { make, get, post, db } = start();
	const { path, candidates } = await make("sauter dans les flaques");
	assert.ok(candidates.length >= 3);
	const page = (await get(path)).text;
	assert.match(page, /sauter dans les flaques/);
	assert.doesNotMatch(page, /hx-trigger="every/);
	const chosen = candidates[0]?.id;
	const added = await post(`/studio/candidates/${chosen}/approve`, { cropped: "1", size: "0.5", x: "1", y: "0" });
	const [card] = activeCards(db);
	assert.equal(added.headers.get("hx-redirect"), `/studio/cards/${card?.id}`);
	assert.deepEqual([card?.crop, card?.candidateId, card?.approvedBy], [{ x: 0.5, y: 0, size: 0.5 }, chosen, BY]);
	assert.match((await get(`/studio/cards/${card?.id}`)).text, /Version 1 of the character/);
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

test("another try, a fix and an edited scene each make a batch, and each picture opens its own scene", async () => {
	const { make, post, get, harness, db } = start();
	const { conceptId, path, candidates } = await make("boire");
	await post(`${path}/retry`);
	await post(`/studio/candidates/${candidates[0]?.id}/fix`, { defect: ["hands", "made up"] });
	const scene = "The child sits at a table, seen from the side, and holds a cup with both hands.";
	await post(`${path}/scene`, { scene, withCharacter: "1" });
	await harness.idle();
	const [edited, fixed, retried] = batchesOf(db, conceptId);
	assert.equal(fixed?.parentId, candidates[0]?.id);
	assert.match(fixed?.instruction ?? "", /hand/);
	assert.deepEqual([edited?.wanted, fixed?.wanted, retried?.wanted], [1, 1, 3]);
	const page = (await get(path)).text;
	assert.ok(page.includes(`data-scene="${scene}"`));
	assert.ok((page.match(/data-scene="/g) ?? []).length >= 8);
});

test("a page asks again only while a batch runs, and is told when nothing changed", async () => {
	const { make, app } = start();
	const { path } = await make("jouer");
	const fresh = await app.request(`${path}/batches?seen=x`, { headers: WRITE });
	const html = await fresh.text();
	assert.match(html, /id="batches"/);
	assert.match(html, /id="again"[^>]*hx-swap-oob/);
	assert.doesNotMatch(html, /every 2s/);
});

test("a child is never ordered in the bath, whoever writes the scene", async () => {
	const { post, db } = start();
	const refused = await post("/studio/upload/order", {
		label: "bain",
		scene: "The child sits in a bath full of foam.",
		withCharacter: "1",
	});
	assert.equal(refused.status, 422);
	assert.match(await refused.text(), /never drawn in the bath/);
	assert.equal(db.all("SELECT id FROM candidates").length, 0);
});

test("every picture drawn stays to be looked at, with what became of it and why", async () => {
	const { get, post, make, db, harness } = start();
	assert.match((await get("/studio/history")).text, /with what became of it/);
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
	assert.match(page.text, /Rejected: Hands or arms/);
	assert.match(page.text, /The child stands, seen from the front/, "the scene it was drawn from");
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
	assert.equal(added.status, 204, await added.text());
	assert.equal(db.all("SELECT id FROM photos").length, 0);
});

test("in French, all a person reads and changes is in French, and what they leave keeps the English it was tried in", async () => {
	const { app, db, harness } = start();
	const french = { "accept-language": "fr" };
	const read = async (path: string) => (await app.request(path, { headers: { ...HTML, ...french } })).text();
	const send = async (path: string, fields: Record<string, string>) => {
		const body = new URLSearchParams(fields);
		const response = await app.request(path, { method: "POST", headers: { ...WRITE, ...french }, body });
		await harness.idle();
		return response;
	};
	const recipePage = await read("/studio/recipe");
	assert.match(recipePage, /value="t-shirt jaune uni"/);
	assert.match(recipePage, /Illustration réaliste/);
	assert.doesNotMatch(recipePage, /plain yellow|picture book|two arms|anglais/);
	const before = currentRecipe(db)?.character ?? assert.fail();
	const fields = {
		...{
			description: "une fille de 4 ans aux cheveux bruns mi-longs, avec une frange",
			pronoun: "she",
			top: "pull rayé",
		},
		...{
			bottom: "pantalon bleu",
			shoes: "chaussures rouges",
			coat: "manteau vert à capuche, avec une fermeture éclair",
		},
		pyjamas: "pyjama violet uni, avec un haut à col rond et à manches longues, et un pantalon long assorti",
		...{
			hat: "bonnet de laine rose à pompon",
			gloves: "gants de laine roses",
			swimsuit: "orange",
			style: "Aquarelle.",
		},
		...{ adultId: "1", adultName: "Mamie", adultLooks: "une femme aux cheveux blancs" },
	};
	assert.ok((await send("/studio/recipe", fields)).status < 400);
	const after = currentRecipe(db)?.character;
	assert.deepEqual([after?.description, after?.coat, after?.top], [before.description, before.coat, "pull rayé"]);

	const path =
		(await send("/studio/upload/order", { label: "sauter dans les flaques" })).headers.get("hx-redirect") ?? "";
	const page = await read(path);
	const scenes = [...page.matchAll(/data-scene="([^"]*)"/g)].map(([, words = ""]) => words);
	assert.doesNotMatch(scenes.join(), /child|adult|\{top\}/i);
	const scene = scenes.find((words) => words.startsWith("L’enfant")) ?? "";
	assert.match(scene, /^L’enfant .* en \{haut\} et \{bas\}/);
	const drawn = () => pastPictures(db)[0]?.prompt ?? "";
	await send(`${path}/scene`, { scene, withCharacter: "1" });
	assert.match(drawn(), /Scene: The child stands/);
	await send(`${path}/scene`, { scene: "L’enfant saute avec mamie, en {haut}.", withCharacter: "1" });
	assert.match(drawn(), /Scene: L’enfant saute avec an adult \(une femme aux cheveux blancs\), en pull rayé\./);
	assert.doesNotMatch(await read("/studio/history"), /<p>[^<]*The child/);
	assert.match(await read("/studio/new/fields?label=boire"), /L’enfant boit de l’eau/);
	const bath = await send(`${path}/scene`, { scene: "L’enfant est dans son bain.", withCharacter: "1" });
	assert.equal(bath.status, 422);
});

test("a family's own picture becomes a card, and a file that is not one is refused by its content", async () => {
	const { post, db } = start();
	const fake = new Blob(["<svg onload=alert(1)>"], { type: "image/jpeg" });
	assert.equal((await post("/studio/upload/card", { label: "doudou", picture: fake })).status, 422);
	await post("/studio/upload/card", { label: "doudou", aliases: "ton doudou", picture: new Blob([jpeg()]) });
	const [card] = activeCards(db);
	assert.deepEqual([card?.label, card?.source, card?.aliases], ["doudou", "upload", ["doudou", "ton doudou"]]);
});

test("an abstract word gets a suggestion instead of pictures: sign it, bring a picture, or draw it all the same", async () => {
	const { make, get, post, db, harness } = start();
	const { path, conceptId, batch, candidates } = await make("Encore");
	assert.equal(candidates.length, 0);
	const { text } = await get(path);
	assert.match(text, /This is an abstract word.*French sign language/);
	assert.match(text, /href="\/studio\/upload\?label=Encore"/);
	assert.doesNotMatch(text, /Other ideas/);
	assert.match((await get("/studio/upload?label=encore")).text, /<option value="core" selected/);
	assert.match((await get("/studio/upload?label=ballon")).text, /<option value="object" selected/);
	const upload = (kind: string, kindShown: string) =>
		post("/studio/upload/card", { label: "encore", kind, kindShown, replace: "1", picture: new Blob([jpeg()]) });
	await upload("object", "object");
	assert.equal(
		conceptOf(db, conceptId)?.kind,
		"core",
		"nobody touched the choice of a page that did not know the word",
	);
	await upload("object", "core");
	assert.equal(conceptOf(db, conceptId)?.kind, "object", "the writer was wrong, and a person said so");
	await post(`/studio/batches/${batch.id}/continue`);
	await harness.idle();
	assert.equal(candidatesOf(db, batch.id).filter(({ replaced }) => !replaced).length, 3);
	const drawn = (await get(path)).text;
	assert.doesNotMatch(drawn, /This is an abstract word/);
	assert.match(drawn, /Other ideas/);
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

test("each picture has the adult a person chose, a family changes who it is, and none is drawn before it has said so", async () => {
	const { make, get, post, db } = start();
	const scene = { scene: "The child stands and holds the hand of {adult}.", withCharacter: "1" };
	assert.match((await get("/studio/new")).text, /Each in turn.*Mamie.*Tonton/s);
	const { path, conceptId, candidates } = await make("donner la main", { ...scene, adult: "2" });
	assert.match(candidates[0]?.prompt ?? "", /the hand of an adult \(un homme chauve/);
	assert.match((await get(path)).text, /data-adult="2"/);
	await post(`${path}/scene`, { ...scene, scene: "The child holds the hand of {adult_2}.", adult: "1" });
	const [again] = batchesOf(db, conceptId);
	assert.match(
		candidatesOf(db, again?.id ?? 0)[0]?.prompt ?? "",
		/the hand of an adult \(a woman with short white hair/,
	);

	const { character, style } = currentRecipe(db) ?? assert.fail();
	const { adults: _, siblings: __, ...rest } = character;
	const change = (adults: Record<string, string[]>) => post("/studio/recipe", { ...rest, style, ...adults });
	await change({ adultId: ["2", ""], adultName: ["Tonton", "Nounou"], adultLooks: ["bald, brown jumper", "red hair"] });
	assert.deepEqual(
		currentRecipe(db)?.character.adults.map(({ id, name }) => [id, name]),
		[
			[2, "Tonton"],
			[3, "Nounou"],
		],
		"a number is never another person's",
	);
	const put = (looks: string) =>
		post("/studio/recipe/places", { placeId: [""], placeName: ["Jardin"], placeLooks: [looks] });
	assert.equal((await put("")).status, 422);
	assert.ok((await put("un jardin avec un pommier")).status < 400);
	assert.match((await get("/studio/recipe")).text, /un jardin avec un pommier/);
	assert.deepEqual(currentRecipe(db)?.character.siblings, [], "a family may have no other child");
	assert.equal((await change({})).status, 422);
	assert.equal((await change({ ...family, siblingName: ["Bébé"], siblingLooks: [" "] })).status, 422);

	const upgraded = start({ adults: [] });
	assert.equal((await upgraded.get("/studio/new")).response.headers.get("location"), "/studio/recipe");
	assert.equal((await upgraded.post("/studio/upload/order", { label: "manger" })).status, 422);
});

test("an own character is chosen among proposals, becomes the reference, and its drawing is deleted", async () => {
	const { post, get, harness, db } = start({ recipe: false });
	const answer = await post("/studio/upload/character", {
		description: "a 5-year-old boy with short curly black hair",
		pronoun: "he",
		top: "green jumper",
		bottom: "grey trousers",
		shoes: "white trainers",
		pyjamas: "striped grey pyjamas",
		coat: "blue raincoat",
		hat: "blue cap",
		gloves: "blue gloves",
		...family,
		swimsuit: "red",
		style: "Watercolour, plain white background.",
		drawing: new Blob([jpeg()]),
	});
	const path = answer.headers.get("hx-redirect") ?? "";
	await harness.idle();
	assert.match((await get(path)).text, /Choose this one/);
	const chosen = db.get<{ id: number; pictureId: number }>(
		"SELECT id, picture_id AS pictureId FROM candidates ORDER BY id LIMIT 1",
	);
	await post(`${path}/choose`, { candidate: String(chosen?.id) });
	const recipe = currentRecipe(db);
	assert.deepEqual([recipe?.version, recipe?.referenceId, recipe?.character.pronoun], [1, chosen?.pictureId, "he"]);
	assert.equal(db.all("SELECT id FROM pictures WHERE origin = 'drawing'").length, 0);
	assert.ok(pictureOf(db, chosen?.pictureId ?? 0) !== undefined);
});

test("someone of the family who is not the owner makes pictures, and changes neither the settings nor the recipe", async () => {
	const { post, make, db } = start({ person: "other@example.org" });
	assert.ok((await make("dormir")).candidates.length >= 3);
	assert.equal((await post("/studio/settings", { appName: "Mine", dailyLimit: "100" })).status, 403);
	assert.equal((await post("/studio/recipe", { style: "Other" })).status, 403);
	assert.equal((await post("/studio/upload/character", {})).status, 403);
	assert.equal(readSettings(db).dailyLimit, 2);
});

test("the owner changes the settings, and a value that is not possible changes nothing", async () => {
	const { post, get, db } = start();
	const settings = { appName: "Images", spokenLanguage: "fr", quickButtons: "stop\nencore", dailyLimit: "1,5" };
	await post("/studio/settings", { ...settings, continuous: "1", interfaceLanguage: "fr" });
	const kept = readSettings(db);
	assert.deepEqual([kept.appName, kept.quickButtons, kept.dailyLimit], ["Images", ["stop", "encore"], 1.5]);
	assert.deepEqual([kept.listening, kept.showWord, kept.interfaceLanguage], ["continuous", false, "fr"]);
	assert.equal((await post("/studio/settings", { ...settings, dailyLimit: "a lot" })).status, 422);
	assert.equal(readSettings(db).dailyLimit, 1.5);
	assert.match((await get("/studio/settings")).text, /Réglages/);
});

test("what a model or a person wrote is text on the page, never markup", async () => {
	const { make, get } = start();
	const { path } = await make("<img src=x onerror=alert(1)>", {
		scene: "The child </textarea><script>alert(1)</script> stands, both arms down.",
		withCharacter: "1",
	});
	assert.doesNotMatch((await get(path)).text, /<img src=x|<script>alert/);
});
