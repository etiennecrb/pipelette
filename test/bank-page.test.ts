// The bank's one page: what it shows and finds, a card beside the others, several at once, and one click back.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeCards, cardsTakenOut } from "../src/bank/bank.ts";
import { starterFamily } from "../src/recipe/recipes.ts";
import { jpeg } from "./fixtures.ts";
import { HTML, start, told } from "./studio.ts";

/** An app whose bank has `labels`, from the pictures that come with it. */
async function bankOf(...labels: string[]) {
	const app = start({ adults: starterFamily("en") });
	await app.post("/studio/starter", { label: labels });
	const idOf = (label: string) => activeCards(app.db).find((card) => card.label === label)?.id;
	const words = () => activeCards(app.db).map(({ label }) => label);
	return { ...app, idOf, words };
}

/** What an attribute of a page says. */
const read = (value = "") => value.replaceAll("&#39;", "'").replaceAll("&amp;", "&");
/** The words of the tiles of a page, in their order. */
const tilesOf = (html: string) => [...html.matchAll(/class="tile-word">([^<]+)</g)].map(([, word]) => word);
const countOf = (html: string, name: string) => new RegExp(`>${name} <span[^>]*>(\\d+)</span>`).exec(html)?.[1];

test("the bank has its cards, what waits for a person, and what it may still take, each with how much there is", async () => {
	const { get, make } = await bankOf("dormir", "bibliothèque", "boire");
	assert.equal(countOf((await get("/studio")).text, "To review"), undefined, "a part with nothing in it is left out");
	await make("jouer");
	const { text } = await get("/studio");
	assert.deepEqual(tilesOf(text), ["bibliothèque", "boire", "dormir"]);
	assert.equal(countOf(text, "Cards"), "3");
	assert.equal(countOf(text, "To review"), "1");
	assert.match(text, /To review <span class="count">/, "a person is asked for something there");
	assert.equal(countOf(text, "Places"), "1");
	assert.equal(countOf(text, "Removed"), undefined, "what there is none of is left out");
	assert.deepEqual(tilesOf((await get("/studio?show=place")).text), ["bibliothèque"]);
	assert.deepEqual(tilesOf((await get("/studio?show=nothing-such")).text), tilesOf(text));
	const waiting = (await get("/studio?show=waiting")).text;
	assert.deepEqual(tilesOf(waiting), ["jouer"]);
	assert.match(waiting, /data-waits="ready".*Choose.*class="tile-word">jouer/s);
	for (const part of [waiting, (await get("/studio?show=ready")).text]) {
		assert.equal(countOf(part, "Places"), undefined, "only the cards are filtered");
		assert.doesNotMatch(part, /Manage cards/);
	}
});

test("a bank with no card yet opens on the first to choose", async () => {
	const { get, make } = start();
	const none = (await get("/studio")).text;
	assert.match(none, /No cards yet.*View the suggestions/s);
	assert.doesNotMatch(none, /Manage cards/, "there is nothing to manage");
	const { text: sheets } = await get("/studio/print");
	assert.match(sheets, /No cards yet.*Add cards/s, "a small screen has printing in its menu all the same");
	assert.doesNotMatch(sheets, /Show the preview/);
	await make("jouer");
	const { text } = await get("/studio");
	assert.deepEqual(tilesOf(text), ["jouer"]);
	assert.match(text, /href="\/studio\?show=waiting" aria-current="page"/);
});

test("the suggestions are what is left to add, a picture or a word alone, and go once there are none", async () => {
	const labelsOf = (html: string) => [...html.matchAll(/name="label" value="([^"]+)"/g)].map(([, one]) => read(one));
	const { get } = start();
	const { text } = await get("/studio?show=ready");
	assert.match(text, /Ready pictures.*Free.*dormir.*to adapt to your family.*lire une histoire.*to create.*maison/s);
	assert.equal(countOf(text, "Suggestions"), String(labelsOf(text).length));
	assert.ok(!tilesOf(text).includes("maison"), "a word with no picture is no empty tile");
	assert.match((await get("/studio?q=maiso")).text, /hx-vals="[^"]*maison[^"]*".*Create “maison”/s);

	// Nothing draws here: what needs it is not offered.
	const still = start({ adults: starterFamily("en"), providers: { images: undefined } });
	const all = labelsOf((await still.get("/studio?show=ready")).text);
	assert.ok(all.includes("dormir") && !all.includes("maison"));
	await still.post("/studio/starter", { label: all });
	assert.doesNotMatch((await still.get("/studio")).text, /Suggestions/);
	assert.match((await still.get("/studio?show=ready")).text, /No suggestions/);
});

test("a card whose new pictures wait stays among the others, and is found once, with both to compare", async () => {
	const { get, post, make, db, harness, idOf } = await bankOf("boire");
	const { path } = await make("jouer");
	const [first] = await db.all<{ id: number }>("SELECT id FROM candidates WHERE state = 'ready' ORDER BY id");
	await post(`/studio/candidates/${first?.id}/approve`);
	assert.match((await get("/studio")).text, /class="tag" data-tone="good">New</);
	await post(`${path}/retry`);
	await harness.idle();
	assert.deepEqual(tilesOf((await get("/studio")).text), ["jouer", "boire"]);
	const compare = /data-waits="ready".*data-count="2".*Compare.*class="tile-word">jouer/s;
	assert.match((await get("/studio?show=waiting")).text, compare);
	await post(`/studio/cards/${idOf("jouer")}/words`, { alias: ["les cubes"] });
	const found = (await get("/studio?q=cubes")).text;
	assert.deepEqual(tilesOf(found), ["jouer"], "by any word of the card");
	assert.match(found, compare);
	db.run("UPDATE batches SET state = 'running'");
	const busy = (await get("/studio?show=waiting")).text;
	assert.deepEqual([tilesOf(busy), countOf(busy, "To review")], [["jouer"], "1"]);
	assert.match(busy, /data-waits="drawing"/);
	assert.doesNotMatch(busy, /class="count">1/, "there is nothing to choose yet");
});

test("a search looks in everything, whatever the filter is, and leads to a new card when nothing is there", async () => {
	const { app, get, post, idOf } = await bankOf("dormir", "boire", "manger");
	await post(`/studio/cards/${idOf("boire")}/words`, { alias: ["boisson fraîche"] });
	await post(`/studio/cards/${idOf("manger")}/archive`);
	const found = async (query: string) => tilesOf((await get(`/studio?show=place&q=${encodeURIComponent(query)}`)).text);
	assert.deepEqual(await found("DORMIR"), ["dormir"]);
	assert.deepEqual(await found("fraiche bois"), ["boire"], "by its other words, without the accents, in any order");
	assert.deepEqual(await found("manger"), ["donner à manger aux poules", "manger"], "one that was taken out, once");
	assert.match((await get("/studio?q=manger")).text, /Removed.*Restore/s);
	assert.match((await get("/studio?q=lire")).text, /Suggestion.*lire une histoire/s);
	const nothing = (await get("/studio?q=trottinette")).text;
	assert.match(nothing, /No results for “trottinette”.*href="\/studio\/new\?label=trottinette"/s);
	// What one types there changes the cards alone: the dialogs of the page are not drawn for it.
	const typed = await app.request("/studio?q=dormir", { headers: { ...HTML, "hx-target": "cards" } });
	const part = await typed.text();
	assert.deepEqual(tilesOf(part), ["dormir"]);
	assert.match(nothing, /<dialog/);
	assert.doesNotMatch(part, /<dialog/);
});

test("the page asks again only while something is drawn, and is answered only when that changed", async () => {
	const { get, make, db } = await bankOf("boire");
	assert.doesNotMatch((await get("/studio")).text, /every 2s/);
	await make("jouer");
	for (const [path, there, brought] of [
		["/studio?show=waiting", ["jouer"], ["jouer"]],
		// Its other parts say how much there is to choose, and keep the cards they have.
		["/studio", ["boire"], []],
	] as const) {
		db.run("UPDATE batches SET state = 'running'");
		const { text } = await get(path);
		assert.deepEqual(tilesOf(text), there);
		const asks = read(/hx-get="([^"]*seen=[^"]*)" hx-trigger="every 2s"/.exec(text)?.[1]);
		assert.notEqual(asks, "", path);
		const same = await get(asks);
		assert.ok(same.status === 204 && same.text === "", "the page stays as it is");
		db.run("UPDATE batches SET state = 'done'");
		const drawn = await get(asks);
		assert.deepEqual([drawn.status, tilesOf(drawn.text)], [200, brought]);
		assert.match(drawn.text, /To review <span class="count">1</);
		assert.doesNotMatch(drawn.text, /every 2s/, "nothing is drawn any more");
	}
});

test("the page is another one once the only card is taken back, and is drawn again", async () => {
	const { app, get, post, idOf } = await bankOf("dormir");
	const cards = () => app.request("/studio", { headers: { ...HTML, "hx-target": "cards" } });
	assert.deepEqual(tilesOf(await (await cards()).text()), ["dormir"]);
	await post("/studio/undo", { added: String(idOf("dormir")) });
	assert.equal((await cards()).headers.get("hx-refresh"), "true");
	assert.match((await get("/studio")).text, /No cards yet/);
});

test("a card opens beside the bank, by itself or with the whole page round it", async () => {
	const { app, get, idOf } = await bankOf("dormir", "boire");
	const path = `/studio/cards/${idOf("dormir")}`;
	const whole = (await get(path)).text;
	assert.deepEqual(tilesOf(whole), ["boire", "dormir"]);
	assert.match(whole, /<aside id="panel"[^>]*><header class="panel-head">.*name="label" value="dormir"/s);
	const alone = await (await app.request(path, { headers: { "hx-request": "true", "hx-target": "panel" } })).text();
	assert.match(alone, /^<header class="panel-head">/);
	assert.doesNotMatch(alone, /<html|tile-word/);
	assert.equal((await get("/studio/cards/999")).status, 404);
});

test("one click takes back what was just done to a card", async () => {
	const { post, db, idOf, words } = await bankOf("dormir", "boire");
	const id = idOf("dormir");
	const out = told(await post(`/studio/cards/${id}/archive`));
	assert.deepEqual(out.tell, { text: "Card “dormir” removed", undo: { removed: [id] } });
	assert.deepEqual(out.card, { was: id, now: null });
	assert.deepEqual(words(), ["boire"]);
	assert.deepEqual(
		cardsTakenOut(db).map(({ label }) => label),
		["dormir"],
	);
	await post("/studio/undo", { removed: [String(id)] });
	assert.deepEqual(words(), ["boire", "dormir"]);

	await post(`/studio/cards/${id}/archive`);
	const back = told(await post(`/studio/cards/${id}/restore`));
	assert.equal(back.tell?.text, "Card “dormir” restored");
	await post("/studio/undo", { restored: [String(id)] });
	assert.deepEqual(words(), ["boire"]);

	const added = told(await post("/studio/starter", { label: "manger" }));
	assert.deepEqual(added.tell, { text: "Card “manger” added", undo: { added: [idOf("manger")], restored: [] } });
	await post("/studio/undo", { added: [String(idOf("manger"))] });
	assert.deepEqual(words(), ["boire"], "as if it had never been added");
});

test("an earlier picture takes the place of today's, and one click puts today's back", async () => {
	const { post, idOf, get } = await bankOf("boire");
	const before = idOf("boire");
	const picture = new Blob([jpeg()]);
	await post("/studio/upload/card", { label: "boire", picture, replace: String(before) });
	const after = idOf("boire");
	assert.notEqual(after, before);
	assert.match((await get("/studio")).text, /class="tag" data-tone="good">Replaced</);
	const answer = told(await post(`/studio/cards/${before}/restore`));
	assert.deepEqual(answer.tell, {
		text: "Picture restored",
		undo: { restored: [before], removed: [after] },
	});
	assert.deepEqual(answer.card, { was: after, now: before });
	assert.equal(idOf("boire"), before);
	const undone = told(await post("/studio/undo", { restored: [String(before)], removed: [String(after)] }));
	assert.deepEqual(undone.card, { was: before, now: after });
	assert.equal(idOf("boire"), after);
});

test("a picture chosen among several is chosen again there, once it is taken back", async () => {
	const { post, make, words, idOf } = await bankOf("boire");
	const { path, candidates } = await make("jouer");
	await post(`/studio/candidates/${candidates.find(({ replaced }) => !replaced)?.id}/approve`);
	assert.deepEqual(words(), ["boire", "jouer"]);
	const undone = await post("/studio/undo", { added: [String(idOf("jouer"))] });
	assert.equal(undone.headers.get("hx-redirect"), path);
	assert.deepEqual(words(), ["boire"]);
});

/** The ids of the cards that are ticked on a page, those of them that are in sight. */
const ticksOf = (html: string) => [...html.matchAll(/name="card" value="(\d+)" checked/g)].map(([, id]) => Number(id));

test("cards are printed from a page of their own, with their names or without", async () => {
	const { get, idOf } = await bankOf("dormir", "boire", "manger", "piscine");
	const way = /href="\/studio\/print\?show=action">.*Print.*Manage cards.*Add cards.*id="parts"/s;
	assert.match((await get("/studio?show=action")).text, way, "beside the button that adds, for the cards in sight");
	const page = (await get("/studio/print?show=action")).text;
	assert.deepEqual(tilesOf(page), ["boire", "dormir", "manger"]);
	assert.match(page, /Cards to print.*Cancel.*Select all.*Show the preview/s);
	assert.doesNotMatch(page, /Update the pictures|Remove from the library/, "nothing changes a card there");

	const sheet = (await get(`/studio/print/sheet?card=${idOf("dormir")}&card=${idOf("manger")}`)).text;
	assert.equal(sheet.match(/class="paper-card"/g)?.length, 2);
	assert.match(sheet, /2 cards to print.*type="checkbox" checked[^>]*>Show the names.*>manger<.*Change the selection/s);
	const nothing = (await get("/studio/print/sheet")).response;
	assert.equal(nothing.headers.get("location"), "/studio/print", "one chooses first");
});

test("a card stays ticked while one looks at others, and when one comes back from the sheets", async () => {
	const { get, post, idOf } = await bankOf("dormir", "boire", "piscine", "plage");
	const [asleep, pool] = [idOf("dormir"), idOf("piscine")];
	for (const [path, count] of [
		["/studio/print?", "2 cards to print"],
		["/studio?select=1&", "2 cards selected"],
	]) {
		const places = (await get(`${path}card=${asleep}&card=${pool}&show=place`)).text;
		assert.deepEqual(tilesOf(places), ["piscine", "plage"]);
		assert.deepEqual(ticksOf(places), [pool]);
		assert.match(places, new RegExp(`type="hidden" name="card" value="${asleep}"`), "the other goes along");
		assert.match(places, new RegExp(`>${count}<`));
		assert.match(places, /type="submit" name="show" value="action"/, "a filter sends what is ticked");
	}
	const sheet = (await get(`/studio/print/sheet?card=${asleep}&card=${pool}`)).text;
	const back = /href="([^"]+)">Change the selection/.exec(sheet)?.[1];
	assert.deepEqual(ticksOf((await get(read(back))).text), [asleep, pool]);
	await post(`/studio/cards/${asleep}/archive`, {});
	const left = (await get(read(back))).text;
	assert.match(left, />1 card to print</, "it has left the library since");
	assert.doesNotMatch(left, new RegExp(`name="card" value="${asleep}"`));
});

test("several cards are taken out or drawn again at once", async () => {
	const { get, post, idOf, words, harness } = await bankOf("dormir", "boire", "manger", "piscine");
	const way = /href="\/studio\?select=1&amp;show=action">.*Manage cards.*Add cards.*id="parts"/s;
	assert.match((await get("/studio?show=action")).text, way, "beside the button that adds, for the cards in sight");
	const page = (await get("/studio?select=1&show=action")).text;
	assert.deepEqual(tilesOf(page), ["boire", "dormir", "manger"]);
	assert.match(page, /Select cards.*Done.*Select all.*Update the pictures.*Remove from the library/s);
	const ids = [String(idOf("dormir")), String(idOf("manger"))];
	const out = await post("/studio/cards/archive", { card: ids });
	assert.equal(out.headers.get("hx-redirect"), "/studio");
	assert.equal(told(out).tell?.text, "2 cards removed");
	assert.deepEqual(words(), ["boire", "piscine"]);
	assert.equal((await post("/studio/cards/archive", {})).status, 422);
	await post("/studio/undo", { removed: ids });
	assert.deepEqual(words(), ["boire", "dormir", "manger", "piscine"]);

	// Nobody of the family is at the swimming pool: that one stays as it is, and it is said.
	const drawn = await post("/studio/cards/redraw", { card: [...ids, String(idOf("piscine"))] });
	assert.equal(told(drawn).tell?.text, "Updating 2 cards… · 1 card unchanged");
	assert.equal(drawn.headers.get("hx-redirect"), "/studio?show=waiting");
	await harness.idle();
});

test("the pages the bank took the place of lead to it", async () => {
	const { get } = await bankOf("boire");
	const places = {
		"/studio/review": "/studio?show=waiting",
		"/studio/starter": "/studio?show=ready",
		"/studio/family/pictures": "/studio?show=outdated",
	};
	for (const [before, now] of Object.entries(places)) {
		assert.equal((await get(before)).response.headers.get("location"), now, before);
	}
});
