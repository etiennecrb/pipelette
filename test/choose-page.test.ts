// The page where a person chooses among new pictures: what it shows, where each click leads, and what a click takes back.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeCards, conceptOf } from "../src/bank/bank.ts";
import { batchesOf, candidatesOf } from "../src/generate/batches.ts";
import { jpeg } from "./fixtures.ts";
import { start, told } from "./studio.ts";

/** What a click on the page sends besides what it is for: one goes on from there. */
const ONWARD = { onward: "1" };
/** Where an answer leads. */
const led = (answer: Response) => answer.headers.get("hx-redirect");

type App = ReturnType<typeof start>;
/** The pictures one can choose from, the first of each idea left out when it was drawn again. */
const choicesOf = async ({ make }: App, label: string) => {
	const { path, candidates } = await make(label);
	return { path, choices: candidates.filter(({ replaced }) => !replaced).map(({ id }) => id) };
};

test("a word typed gives pictures side by side, and one click makes one of them its card", async () => {
	const app = start();
	const { path, choices } = await choicesOf(app, "sauter dans les flaques");
	assert.equal(choices.length, 3);
	const { text } = await app.get(path);
	assert.match(text, /<h1>sauter dans les flaques<\/h1>/);
	assert.equal(text.match(/class="idea"/g)?.length, 3);
	assert.equal(text.match(/class="idea-keep".*?Choose this picture/gs)?.length, 3);
	assert.match(text, /class="menu".*<a class="back-to" href="\/studio\?show=waiting">.*?To review<\/a>/s);
	assert.doesNotMatch(text, /every 1500ms|aria-label="Next card"/, "nothing to wait for, nor any other to go to");
	assert.match(
		text,
		/<button[^>]*data-danger[^>]*>Discard the card</,
		"it stands out from what asks for other pictures",
	);
	const kept = await app.post(`/studio/candidates/${choices[1]}/approve`, ONWARD);
	const [card] = activeCards(app.db);
	assert.deepEqual([led(kept), card?.candidateId, card?.approvedBy], ["/studio", choices[1], "parent@example.org"]);
	const { tell } = told(kept);
	assert.deepEqual(tell, { text: "Card “sauter dans les flaques” added", undo: { added: [card?.id] } });
	const after = await app.get(path);
	assert.equal(after.response.headers.get("location"), `/studio/cards/${card?.id}`, "its card is what is left of it");
	assert.equal(led(await app.post("/studio/undo", { added: String(card?.id) })), path, "and it is chosen again there");
	assert.equal(
		(await app.get(path)).text.match(/Choose this picture/g)?.length,
		text.match(/Choose this picture/g)?.length,
	);
});

test("each decision leads to the word that waits after it, in the order of the bank, and at last to the bank", async () => {
	const app = start();
	const [walk, eat, play] = [
		await choicesOf(app, "marcher"),
		await choicesOf(app, "manger"),
		await choicesOf(app, "jouer"),
	];
	const { text } = await app.get(eat.path);
	const [, before, after] = /href="([^"]+)" aria-label="Previous card".*?>2 of 3<.*?href="([^"]+)"/s.exec(text) ?? [];
	assert.deepEqual([before, after], [play.path, walk.path], "one may go to any of them without deciding");
	const keep = async (id?: number) => led(await app.post(`/studio/candidates/${id}/approve`, ONWARD));
	assert.equal(await keep(eat.choices[0]), walk.path, "the latest come first, as in the bank");
	const dropped = await app.post(`${walk.path}/drop`);
	assert.equal(led(dropped), play.path);
	const { tell } = told(dropped);
	assert.equal(tell?.text, "Card “marcher” discarded");
	assert.equal(await keep(play.choices[0]), "/studio");
	const [id] = tell?.undo?.dropped ?? [];
	assert.equal(led(await app.post("/studio/undo", { dropped: String(id) })), walk.path);
	assert.match((await app.get("/studio?show=waiting")).text, /class="tile-word">marcher/);
});

test("the picture a child knows is there to compare, and is replaced or kept in one click", async () => {
	const app = start();
	const { path, choices } = await choicesOf(app, "manger");
	await app.post(`/studio/candidates/${choices[0]}/approve`, ONWARD);
	await app.post(`${path}/retry`);
	await app.harness.idle();
	const { text } = await app.get(path);
	assert.match(text, /Current picture.*Keep the current picture.*New picture.*Replace with this picture/s);
	assert.doesNotMatch(text, /data-danger/, "the card stays, whatever one does");
	const latest = batchesOf(app.db, Number(path.split("/").at(-1)))[0]?.id ?? 0;
	const fresh = candidatesOf(app.db, latest).find(({ replaced }) => !replaced)?.id;
	const refused = await app.post(`/studio/candidates/${fresh}/approve`, ONWARD);
	assert.equal(refused.status, 409, "never without a word about it");
	assert.match(await refused.text(), /already exists/);

	const stays = told(await app.post(`${path}/drop`));
	assert.equal(stays.tell?.text, "Current picture kept");
	assert.equal(activeCards(app.db)[0]?.candidateId, choices[0]);
	await app.undo(stays);
	const replaced = told(await app.post(`/studio/candidates/${fresh}/approve`, { ...ONWARD, replace: "1" }));
	assert.equal(replaced.tell?.text, "Picture of “manger” replaced");
	assert.deepEqual(
		activeCards(app.db).map(({ candidateId }) => candidateId),
		[fresh],
	);
	await app.undo(replaced);
	assert.equal(activeCards(app.db)[0]?.candidateId, choices[0], "one click puts back the one it had");
});

test("what is asked for there leads on as well, since it takes a while, and shows what was asked once it is there", async () => {
	const app = start();
	const { path, choices } = await choicesOf(app, "boire");
	const other = await choicesOf(app, "manger");
	const { images = assert.fail() } = app.harness;
	const { promise: ready, resolve: draws } = Promise.withResolvers<void>();
	const draw = images.draw.bind(images);
	images.draw = (asked) => ready.then(() => draw(asked));
	const retried = await app.post(`${path}/retry`, ONWARD);
	assert.equal(led(retried), other.path);
	assert.equal(told(retried).tell?.text, "Creating “boire”…");
	assert.equal(
		led(await app.post(`${other.path}/drop`)),
		"/studio",
		"one that is being drawn is not one to choose yet",
	);
	const wish = "The child sits at a table, seen from the side, and holds a cup with both hands.";
	const whereItShows = "/studio?show=waiting";
	assert.equal(led(await app.post(`${path}/imagine`, { ...ONWARD, wish })), whereItShows);
	const fields = { defect: ["hands", "made up"], asked: "the cup is blue" };
	assert.equal(led(await app.post(`/studio/candidates/${choices[0]}/fix`, fields)), whereItShows, "so from a card");
	draws();
	await app.harness.idle();
	const [edited, wished, again] = batchesOf(app.db, Number(path.split("/").at(-1)));
	assert.equal(edited?.parentId, choices[0]);
	assert.match(candidatesOf(app.db, edited?.id ?? 0)[0]?.prompt ?? "", /"the cup is blue".*hand/s);
	assert.deepEqual([edited?.wanted, wished?.wanted, again?.wanted], [1, 1, 3]);
	const { text } = await app.get(path);
	assert.match(
		text,
		/New picture.*Change: “the cup is blue”.*Previous picture.*Description: “The child sits at a table/s,
	);
	const nothing = await app.post(`${path}/imagine`, { wish: " ", place: "" });
	assert.equal(nothing.status, 422);
	assert.match(await nothing.text(), /Add a description/);
	// The demonstration's reviewer flags a picture by chance, and to put right what it flagged is something to ask.
	app.db.run("UPDATE candidates SET checks = NULL WHERE id = :id", { id: choices[0] ?? 0 });
	assert.equal((await app.post(`/studio/candidates/${choices[0]}/fix`, { asked: " " })).status, 422);
});

test("one describes a picture in words, or only says who is in it and where, for an abstract word too", async () => {
	const app = start();
	for (const label of ["boire", "encore"]) {
		const { path } = await app.make(label);
		const page = await app.get(path);
		const [, form = ""] = /<dialog id="wish"(.*?)<\/dialog>/s.exec(page.text) ?? [];
		assert.match(form, /type="checkbox" name="adult" value="2".*name="sibling" value="1".*<select[^>]*name="place"/s);
		const company = { adult: ["1", "2"], sibling: "1", place: "école" };
		assert.ok((await app.post(`${path}/imagine`, { wish: "", ...company })).status < 400);
		await app.harness.idle();
		const [last] = batchesOf(app.db, Number(path.split("/").at(-1)));
		assert.deepEqual([last?.wanted, last?.state], [1, "done"], label);
		assert.deepEqual(last?.company, { adult: [1, 2], sibling: [1], place: "école" });
		assert.match(candidatesOf(app.db, last?.id ?? 0)[0]?.prompt ?? "", /classroom.*white hair.*chauve.*cheveux roux/s);
	}
});

test("one who describes a picture finds its people and its place chosen already, and may let go of them", async () => {
	const app = start();
	const company = { adult: [2], sibling: [1], place: "école" };
	const { path, candidates, conceptId } = await app.make("dessiner", { company });
	const chosen = async (page: string) => {
		const [, form = ""] = /<dialog id="wish"(.*?)<\/dialog>/s.exec((await app.get(page)).text) ?? [];
		const people = [...form.matchAll(/name="(adult|sibling)" value="(\d)" checked/g)].map(([, ...one]) =>
			one.join(" "),
		);
		return [...people, /<option value="([^"]+)" selected/.exec(form)?.[1]];
	};
	const both = ["adult 2", "sibling 1", "école"];
	assert.deepEqual(await chosen(path), both, "among the pictures one chooses from");
	await app.post(`/studio/candidates/${candidates[0]?.id}/approve`);
	assert.deepEqual(await chosen(`/studio/cards/${activeCards(app.db)[0]?.id}`), both, "and on the card");
	assert.ok((await app.post(`${path}/imagine`, { wish: "the child draws a cat", place: "" })).status < 400);
	await app.harness.idle();
	assert.deepEqual(batchesOf(app.db, conceptId)[0]?.company, {}, "what one sees is what is asked for");
	assert.ok((await app.post(`${path}/retry`)).status < 400);
	await app.harness.idle();
	assert.deepEqual(batchesOf(app.db, conceptId)[0]?.company, company, "other ideas have those of the card");
});

test("a place is there for each picture to come, and the page asks again only until they are", async () => {
	const app = start();
	const { path } = await app.make("jouer");
	assert.doesNotMatch((await app.get(path)).text, /every 1500ms/);
	// As it was once the first of the three was drawn, with nothing wrong.
	app.db.run("UPDATE batches SET state = 'running'");
	app.db.run("DELETE FROM candidates WHERE round > 1");
	app.db.run("UPDATE candidates SET checks = NULL");
	app.db.run("UPDATE candidates SET state = 'waiting', picture_id = NULL WHERE place > 1");
	const { text } = await app.get(path);
	assert.equal(text.match(/class="idea"[^>]*aria-busy="true"/g)?.length, 2);
	assert.doesNotMatch(text, /Create 3 new pictures/, "not while some are on their way");
	const [, asks = ""] = /hx-get="([^"]*changes[^"]*)" hx-trigger="every 1500ms"/.exec(text) ?? [];
	assert.equal((await app.get(asks)).status, 204, "nothing changed");
	const changed = await app.get(asks.replace(/slot-1-2\.[\w-]+/, "slot-1-2.checking-2-"));
	assert.deepEqual(changed.text.match(/id="slot-[\d-]+"/g), ['id="slot-1-2"'], "only what changed");
	assert.match(changed.text, /id="poll" hidden="" hx-swap-oob="true" hx-get/, "and what to ask for next");
	assert.match(changed.text, /id="to-review".*?id="gauge"/s, "and what the menu counts");
	const others = await app.get(`${path}/changes?seen=slot-9-1.done-1-ready`);
	assert.equal(others.response.headers.get("hx-refresh"), "true", "the page is drawn again when it has other pictures");
});

test("the first drawing of an idea can still be kept, and one that was kept is not offered again", async () => {
	const app = start();
	const { path, choices } = await choicesOf(app, "sauter");
	const [first, second] = choices;
	// The second becomes what was drawn again in place of the first.
	const place = app.db.get<{ place: number; round: number }>("SELECT place, round FROM candidates WHERE id = :id", {
		id: first ?? 0,
	});
	app.db.run("UPDATE candidates SET place = :place, round = :round WHERE id = :id", {
		id: second ?? 0,
		place: place?.place ?? 0,
		round: (place?.round ?? 0) + 1,
	});
	const { text } = await app.get(path);
	assert.match(text, /View the discarded try/);
	assert.ok(text.includes(`/studio/candidates/${first}/approve`), "it may be the one they prefer");
	const added = await app.post(`/studio/candidates/${first}/approve`, ONWARD);
	assert.ok(added.status < 400, await added.text());
	assert.equal(activeCards(app.db)[0]?.candidateId, first);
	assert.equal((await app.get("/studio?show=waiting")).text.match(/data-waits/g), null);
});

test("what a picture could be taken for is in sight where it is chosen", async () => {
	const app = start();
	const teeth = await choicesOf(app, "se laver les dents");
	assert.doesNotMatch((await app.get(teeth.path)).text, /Similar cards/);
	await app.post(`/studio/candidates/${teeth.choices[0]}/approve`, ONWARD);
	const hands = await choicesOf(app, "se laver les mains");
	assert.match((await app.get(hands.path)).text, /Similar cards.*se laver les dents/s);
});

test("an abstract word waits in the bank to be told of: sign it, bring a picture, draw it, or drop it", async () => {
	const { make, get, post, db, harness } = start();
	const { path, conceptId, batch, candidates } = await make("Encore");
	assert.equal(candidates.length, 0);
	const { text } = await get(path);
	assert.match(text, /Abstract word, hard to illustrate/);
	assert.match(text, /<input[^>]*type="file"[^>]*data-import="Encore"/);
	assert.doesNotMatch(text, /Create 3 new pictures|class="ideas"/);
	assert.match((await get("/studio")).text, /View.*Abstract word.*class="tile-word">Encore/s);
	assert.equal(told(await post(`${path}/drop`)).tell?.text, "Card “Encore” discarded");
	assert.doesNotMatch((await get("/studio")).text, /Encore/);

	await post("/studio/undo", { dropped: String(conceptId) });
	await post("/studio/upload/card", { label: "encore", picture: new Blob([jpeg()]) });
	assert.equal(conceptOf(db, conceptId)?.kind, "core", "a picture of theirs stays the card of an abstract word");
	assert.doesNotMatch((await get("/studio")).text, /Abstract word/, "and there is nothing left to say about it");

	await post(`/studio/batches/${batch.id}/continue`);
	await harness.idle();
	assert.equal(candidatesOf(db, batch.id).filter(({ replaced }) => !replaced).length, 3);
	const drawn = (await get(path)).text;
	assert.doesNotMatch(drawn, /hard to illustrate/);
	assert.match(drawn, /Create 3 new pictures/);
});

test("a photo lent to draw from is deleted once a picture is kept, or before if asked", async () => {
	const app = start();
	const photo = jpeg();
	const photos = () => app.db.all("SELECT id FROM photos").length;
	const pool = await app.make("notre piscine", { photo });
	assert.equal(photos(), 1);
	assert.match((await app.get(pool.path)).text, /Delete now/);
	const added = await app.post(`/studio/candidates/${pool.candidates[0]?.id}/approve`, ONWARD);
	assert.ok(added.status < 400, await added.text());
	assert.equal(photos(), 0);
	const car = await app.make("notre voiture", { photo });
	await app.post(`${car.path}/forget-photo`);
	assert.equal(photos(), 0);
	assert.doesNotMatch((await app.get(car.path)).text, /Delete now/);
});

test("a card that got that name meanwhile is the one to replace, and what was chosen waits again if it comes back", async () => {
	const app = start();
	const { path, choices } = await choicesOf(app, "train");
	await app.post("/studio/upload/card", { label: "locomotive", picture: new Blob([jpeg()]) });
	const [engine] = activeCards(app.db);
	await app.post(`/studio/cards/${engine?.id}/name`, { label: "le train" });
	const { text } = await app.get(path);
	assert.match(
		text,
		new RegExp(`Current picture.*/studio/pictures/${engine?.pictureId}".*Replace with this picture`, "s"),
	);
	const blind = await app.post(`/studio/candidates/${choices[0]}/approve`, ONWARD);
	assert.deepEqual([blind.status, await blind.text()], [409, "The card “le train” already exists."]);
	const replaced = told(await app.post(`/studio/candidates/${choices[0]}/approve`, { ...ONWARD, replace: "1" }));
	const [card, ...others] = activeCards(app.db);
	assert.deepEqual([card?.label, card?.candidateId, others], ["le train", choices[0], []]);
	assert.ok(card?.aliases.includes("locomotive"), "what led to it still does");
	assert.equal(led(await app.undo(replaced)), path, "one chooses again where one did");
	assert.deepEqual(
		activeCards(app.db).map(({ id }) => id),
		[engine?.id],
	);
});

test("a picture nobody chose is found again among all of them, and goes on the card from there", async () => {
	const app = start();
	const { choices } = await choicesOf(app, "sauter");
	const [kept, passed] = choices;
	await choicesOf(app, "manger");
	await app.post(`/studio/candidates/${kept}/approve`);
	const own = (await app.get(`/studio/history/${passed}`)).text;
	assert.match(own, /name="replace" value="1".*Use this picture for the card/s);
	assert.doesNotMatch((await app.get(`/studio/history/${kept}`)).text, /Use this picture for the card/, "it is there");
	const [, all = ""] = /href="(\/studio\/history\?concept=\d+)">[^<]*View all pictures of “sauter”/.exec(own) ?? [];
	assert.doesNotMatch((await app.get(all)).text, /manger/);
	const put = await app.post(`/studio/candidates/${passed}/approve`, { replace: "1" });
	const [card] = activeCards(app.db);
	assert.deepEqual([led(put), card?.candidateId], [`/studio/cards/${card?.id}`, passed], "one sees it there");
});
