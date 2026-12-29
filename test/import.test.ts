// Bringing pictures of one's own: the page sends each by itself, then asks what to say of them all. A picture kept as it is
// goes to no provider, and one takes the place of a card's only once the person was told so.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeCards, cardOf } from "../src/bank/bank.ts";
import { jpeg } from "./fixtures.ts";
import { HTML, start, told } from "./studio.ts";

type Fields = Record<string, string | string[] | Blob>;
const picture = () => new Blob([jpeg()], { type: "image/jpeg" });

/** An app that is sent pictures as the page's script does. */
function importing(options: Parameters<typeof start>[0] = {}) {
	const studio = start(options);
	const send = async (way: "card" | "order", fields: Fields) => {
		const answer = await studio.post(`/studio/upload/${way}`, { picture: picture(), ...fields });
		return { status: answer.status, text: await answer.text() };
	};
	return {
		...studio,
		send,
		/** What came of a picture that the server took. */
		came: async (way: "card" | "order", fields: Fields) => {
			const { status, text } = await send(way, fields);
			assert.equal(status, 200, text);
			return JSON.parse(text) as { added?: number[]; removed?: number[]; drawing?: number[] };
		},
	};
}
const texts = (ids: readonly number[] = []) => ids.map(String);

test("a family's own picture becomes a card, and a file that is not one is refused by its content", async () => {
	const { came, send, db, harness } = importing();
	const { assistant = assert.fail() } = harness;
	assistant.words = async () => ({ value: { kind: "object", aliases: ["doudou", "la peluche"] }, cost: 0 });
	const fake = new Blob(["<svg onload=alert(1)>"], { type: "image/jpeg" });
	assert.equal((await send("card", { label: "doudou", picture: fake })).status, 422);
	assert.equal((await send("card", { label: "doudou", picture: "" })).status, 422);
	assert.equal(activeCards(db).length, 0);
	const { added, removed } = await came("card", { label: "doudou" });
	const [card] = activeCards(db);
	assert.deepEqual([added, removed], [[card?.id], []]);
	assert.deepEqual([card?.label, card?.source, card?.crop], ["doudou", "upload", undefined]);
	await harness.idle();
	assert.deepEqual(activeCards(db)[0]?.aliases, ["doudou", "la peluche"], "it answers to the words found for it");
});

test("the bank says at once what came of all the pictures, and one click takes them back", async () => {
	const { came, post, db } = importing();
	const [one, other] = [await came("card", { label: "manège" }), await came("card", { label: "cantine" })];
	const alone = await post("/studio/upload/done", { added: texts(one.added) });
	assert.equal(told(alone).tell?.text, "Picture uploaded");
	const added = texts([...(one.added ?? []), ...(other.added ?? [])]);
	const done = await post("/studio/upload/done", { added });
	assert.equal(done.headers.get("hx-redirect"), "/studio");
	assert.equal(told(done).tell?.text, "2 pictures uploaded");
	await post("/studio/undo", { added: texts(told(done).tell?.undo?.added) });
	assert.equal(activeCards(db).length, 0);
});

test("a picture takes the place of a card's once the person was told so, and one click puts it back", async () => {
	const { came, send, post, get, db } = importing();
	const [before = 0] = (await came("card", { label: "dormir" })).added ?? [];
	assert.equal((await get("/studio/upload/known?label=manger")).text, "");
	const { text } = await get("/studio/upload/known?label=Dormir");
	assert.match(text, new RegExp(`name="replace" value="${before}".*Replaces the picture of “dormir”`, "s"));
	const refused = await send("card", { label: "dormir" });
	assert.equal(refused.status, 422, "nobody has told them yet");
	assert.match(refused.text, /“dormir” already exists/);
	const [other = 0] = (await came("card", { label: "piscine" })).added ?? [];
	assert.equal((await send("card", { label: "dormir", replace: String(other) })).status, 422, "nor of this one");
	await post(`/studio/cards/${other}/archive`);
	const { added, removed } = await came("card", { label: "dormir", replace: String(before) });
	assert.deepEqual(removed, [before]);
	assert.deepEqual(
		activeCards(db).map(({ id }) => id),
		added,
	);
	const done = await post("/studio/upload/done", { added: texts(added), removed: texts(removed), alone: "1" });
	assert.equal(done.headers.get("hx-redirect"), `/studio/cards/${added?.[0]}`, "brought for that card, seen on it");
	const { undo } = told(done).tell ?? {};
	await post("/studio/undo", { added: texts(undo?.added), removed: texts(undo?.removed) });
	assert.deepEqual(
		activeCards(db).map(({ id }) => id),
		[before],
	);
});

test("a card shows the square one kept of a picture, whose bytes stay whole", async () => {
	const { came, db } = importing();
	const { added } = await came("card", { label: "manège", x: "0.1", y: "0.2", size: "0.5" });
	const card = cardOf(db, added?.[0] ?? 0);
	assert.deepEqual(card?.crop, { x: 0.1, y: 0.2, size: 0.5 });
	assert.ok((card?.width ?? 0) > 500);
});

test("a picture brought for an abstract word leaves nothing to say about it, until it is taken back", async () => {
	const { make, came, post, get } = importing();
	await make("Encore");
	const waits = async () => /class="tile-word">Encore/.test((await get("/studio?show=waiting")).text);
	assert.ok(await waits());
	const { added } = await came("card", { label: "encore" });
	assert.ok(!(await waits()));
	await post("/studio/undo", { added: texts(added) });
	assert.ok(await waits());
});

test("a photo to draw from is no card: a picture is drawn, which waits for a person to choose it", async () => {
	const { came, post, get, db, harness } = importing();
	const { drawing } = await came("order", { label: "notre piscine" });
	const done = await post("/studio/upload/done", { drawing: texts(drawing) });
	assert.deepEqual([done.headers.get("hx-redirect"), told(done).tell?.undo], ["/studio?show=waiting", {}]);
	assert.match(told(done).tell?.text ?? "", /“notre piscine”/);
	const alone = await post("/studio/upload/done", { drawing: texts(drawing), alone: "1" });
	assert.equal(alone.headers.get("hx-redirect"), `/studio/concepts/${drawing?.[0]}`);
	await harness.idle();
	assert.equal(activeCards(db).length, 0);
	assert.match((await get("/studio?show=waiting")).text, /class="tile-word">notre piscine/);
});

test("one is told where a photo to draw from goes, and is offered none when nothing draws", async () => {
	const drawn = await importing().get("/studio");
	assert.match(
		drawn.text,
		/value="order".*must not show anyone\. It is sent to localhost, then deleted from the app\./s,
	);
	const { app } = importing({ providers: { images: undefined } });
	const page = await (await app.request("/studio", { headers: HTML })).text();
	assert.match(page, /data-import/);
	assert.doesNotMatch(page, /value="order"|must not show anyone/);
});

test("the page that took one picture leads to the dialog that takes several", async () => {
	const { response } = await importing().get("/studio/upload");
	assert.equal(response.headers.get("location"), "/studio/new");
});
