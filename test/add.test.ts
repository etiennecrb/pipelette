// Adding cards: what a parent types or says becomes a list of cards, each with what there is of it already, and one button
// does the rest. Nothing is drawn, nor paid, before they have looked the list over.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeCards, archiveCard, conceptOf } from "../src/bank/bank.ts";
import { candidatesOf, openBatches, toReview } from "../src/generate/batches.ts";
import { silence } from "../src/live/recording.ts";
import { starterConcepts, starterFamily } from "../src/recipe/recipes.ts";
import type { Send } from "../src/shared/request.ts";
import { jpeg } from "./fixtures.ts";
import { start, told, WRITE } from "./studio.ts";

const plain = (html: string) =>
	html
		.replaceAll(/<[^>]+>/g, " ")
		.replaceAll(/\s+/g, " ")
		.trim();
const valuesOf = (html: string, name: string) =>
	[...html.matchAll(new RegExp(`<input[^>]*name="${name}"[^>]*>`, "g"))].map(
		([input]) => / value="([^"]*)"/.exec(input)?.[1] ?? "",
	);

/** Whom and where one chose in each row, by the names of the fields. What the words say is sent by the words alone. */
const chosenIn = (html: string): Record<string, string[]> =>
	Object.fromEntries([
		...[...new Set([...html.matchAll(/ name="((?:adult|sibling)-\d+)"/g)].map(([, name = ""]) => name))].map((name) => [
			name,
			[...html.matchAll(new RegExp(`name="${name}" value="(\\d+)" checked=""(?! disabled)`, "g"))].map(
				([, id = ""]) => id,
			),
		]),
		...[...html.matchAll(/ name="(place-\d+)">(.*?)<\/select>/gs)].map(([, name, options = ""]) => [
			name,
			[/value="([^"]*)" selected/.exec(options)?.[1] ?? ""],
		]),
	]);

/** The list as its form sends it back, and as one reads it. */
function listOf(html: string) {
	const rows = [...html.matchAll(/<li data-fate="(\w+)">(.*?)<\/li>/gs)].map(([, fate = "", row = ""]) => ({
		fate,
		label: /<strong>(.*?)<\/strong>/.exec(row)?.[1] ?? valuesOf(row, "label")[0] ?? "",
		scene: valuesOf(row, "scene")[0] ?? "",
		row,
	}));
	const fields: Record<string, string | string[]> = {
		text: / data-text="([^"]*)"/.exec(html)?.[1] ?? "",
		read: valuesOf(html, "read")[0] ?? "",
		said: valuesOf(html, "said"),
		label: valuesOf(html, "label"),
		scene: valuesOf(html, "scene"),
		anew: valuesOf(html, "anew"),
		...chosenIn(html),
	};
	return { rows, fields, html, text: plain(html) };
}

/** An app whose dialog is typed in, and spoken to. */
function adding(options: Parameters<typeof start>[0] = {}) {
	const studio = start(options);
	const read = async (fields: Record<string, string | string[]>) => {
		const response = await studio.post("/studio/new/read", fields);
		assert.equal(response.status, 200);
		return listOf(await response.text());
	};
	return {
		...studio,
		read,
		/** What the list becomes when `text` is typed in the place of what was there. */
		type: (text: string, before?: ReturnType<typeof listOf>) => read({ ...before?.fields, text }),
		send: (list: ReturnType<typeof listOf>) => studio.post("/studio/new", list.fields),
		label: (id: number | undefined) => conceptOf(studio.db, id ?? 0)?.label,
	};
}

test("what one types is a list of cards, each with what there is of it already", async () => {
	const { post, type, make, db } = adding({ adults: starterFamily("en") });
	await post("/studio/starter", { label: ["dormir", "manger"] });
	const out = activeCards(db).find(({ label }) => label === "manger")?.id ?? assert.fail();
	archiveCard(db, out);
	await make("piscine");
	const { rows, text } = await type("dormir, le repas, Boire\nla piscine, le zoo, elle caresse un poney au zoo");
	assert.deepEqual(
		rows.map(({ fate, label, scene }) => [label, fate, scene]),
		[
			["dormir", "there", ""],
			["repas", "drawn", ""],
			["boire", "added", ""],
			["piscine", "waiting", ""],
			["zoo", "drawn", ""],
			["caresser un poney", "drawn", "elle caresse un poney au zoo"],
		],
	);
	assert.match(text, /6 cards.*Already in the library.*Ready picture, free.*Pictures to review/);
	assert.match(text, /3 pictures to choose from.*1 picture: elle caresse un poney au zoo/);
	assert.match(text, /Add 4 cards$/, "one button for them all, last");
	assert.deepEqual(
		(await type("manger")).rows.map(({ fate }) => fate),
		["restored"],
		"a card taken out comes back as it was",
	);
	assert.equal(toReview(db).length, 1, "nothing is drawn for having looked");
});

test("a word that only shows another card can have a card of its own, which takes that word", async () => {
	const { post, type, read, send, undo, harness, db, label } = adding();
	await post("/studio/upload/card", { label: "prendre le train", picture: new Blob([jpeg()]) });
	const [train] = activeCards(db);
	await post(`/studio/cards/${train?.id}/words`, { alias: ["la gare", "le train"] });
	const list = await type("la gare");
	assert.deepEqual(
		list.rows.map(({ fate, label }) => [fate, label]),
		[["there", "prendre le train"]],
	);
	assert.match(list.text, /Already in the library Create a card “gare” View$/, "and nothing is drawn by itself");
	const own = await type("la gare, le zoo", await read({ ...list.fields, draw: "0" }));
	assert.deepEqual(
		own.rows.map(({ fate, label }) => [fate, label]),
		[
			["drawn", "gare"],
			["drawn", "zoo"],
		],
		"it stays so as the list goes on",
	);
	const other = await type(own.fields.text as string, {
		...own,
		fields: { ...own.fields, label: ["le train", "zoo"] },
	});
	assert.equal(other.rows[0]?.fate, "there", "what was asked is for that word alone");
	await send(own);
	await harness.idle();
	const station = toReview(db).find(({ id }) => label(id) === "gare")?.id ?? assert.fail();
	const [picture] = candidatesOf(db, openBatches(db, station)[0]?.id ?? 0);
	const added = await post(`/studio/candidates/${picture?.id}/approve`);
	assert.deepEqual(
		activeCards(db).map((card) => [card.label, card.aliases.includes("la gare")]),
		[
			["gare", false],
			["prendre le train", false],
		],
		"“la gare” is the name of the first, whatever its article",
	);
	await undo(told(added));
	assert.deepEqual(
		activeCards(db).map((card) => [card.label, card.aliases.includes("la gare")]),
		[["prendre le train", true]],
		"and a click that takes it back leaves nothing of it",
	);
});

test("a card that is there can have new pictures from the list too, and stays until one of them is chosen", async () => {
	const { type, read, send, make, post, harness, db } = adding();
	const { conceptId, candidates } = await make("jongler");
	await post(`/studio/candidates/${candidates[0]?.id}/approve`);
	const list = await type("jongler");
	assert.match(list.text, /Already in the library Create 3 new pictures View$/);
	const again = await read({ ...list.fields, draw: "0" });
	assert.deepEqual([again.rows[0]?.fate, again.rows[0]?.label], ["drawn", "jongler"]);
	assert.match(again.text, /3 new pictures to choose from.*Create 3 new pictures$/);
	const chosen = { ...again, fields: { ...again.fields, "adult-0": ["1"], "place-0": "parc" } };
	await send(await type("jongler", chosen));
	await harness.idle();
	const [batch] = openBatches(db, conceptId);
	assert.deepEqual([batch?.wanted, batch?.company], [3, { adult: [1], place: "parc" }]);
	const scenes = candidatesOf(db, batch?.id ?? 0).map(({ sceneId }) => sceneId);
	assert.ok(!scenes.includes(candidates[0]?.sceneId ?? 0), "they are other ideas");
	assert.equal(activeCards(db)[0]?.candidateId, candidates[0]?.id);
});

test("new pictures of a card start with whom and where it shows, which one may change", async () => {
	const { type, read, send, make, post, harness, db } = adding();
	const { conceptId, candidates } = await make("faire du toboggan", { company: { adult: [2], place: "parc" } });
	await post(`/studio/candidates/${candidates[0]?.id}/approve`);
	const again = await read({ ...(await type("faire du toboggan")).fields, draw: "0" });
	assert.deepEqual([again.fields["adult-0"], again.fields["place-0"]], [["2"], ["parc"]]);
	const described = await type("elle fait du toboggan sous la pluie");
	assert.deepEqual([described.rows[0]?.fate, described.fields["place-0"]], ["drawn", ["parc"]]);
	const free = { ...again, fields: { ...again.fields, "adult-0": [], "place-0": "" } };
	await send(await type("faire du toboggan", free));
	await harness.idle();
	assert.deepEqual(openBatches(db, conceptId)[0]?.company, {}, "as they left it, with nobody and nowhere");
});

test("another word of a bath is a bath: it has no card of its own, where a child would be drawn", async () => {
	const { post, type, read, db } = adding();
	await post("/studio/upload/card", { label: "bain", picture: new Blob([jpeg()]) });
	await post(`/studio/cards/${activeCards(db)[0]?.id}/words`, { alias: ["faire trempette"] });
	const list = await type("faire trempette");
	assert.doesNotMatch(list.text, /Create a card/);
	assert.equal((await read({ ...list.fields, draw: "0" })).rows[0]?.label, "bain", "its new pictures are the bath's");
});

test("a word that waits without a picture says why: it is abstract, or its drawing stopped", async () => {
	const { type, make, db } = adding();
	await make("encore");
	await make("zoo");
	db.run("UPDATE candidates SET state = 'failed', problem = 'problemBlocked', picture_id = NULL");
	const notes = (await type("encore, le zoo")).rows.map(({ label, fate, row }) => [label, fate, plain(row)]);
	assert.deepEqual(notes, [
		["encore", "waiting", "encore Abstract word View"],
		["zoo", "waiting", "zoo Picture not created View"],
	]);
});

test("one button does all of the list, and says what came of it", async () => {
	const { post, type, send, db, harness, label } = adding({ adults: starterFamily("en") });
	await post("/studio/starter", { label: ["dormir"] });
	archiveCard(db, activeCards(db)[0]?.id ?? 0);
	const list = await type("dormir, boire, le zoo, elle caresse un poney au zoo");
	const answer = await send(list);
	assert.equal(answer.headers.get("hx-redirect"), "/studio?show=waiting");
	assert.match(told(answer).tell?.text ?? "", /2 cards.*2 cards/);
	await harness.idle();
	assert.deepEqual(
		activeCards(db)
			.map((card) => card.label)
			.sort(),
		["boire", "dormir"],
	);
	const drawn = toReview(db).map(({ id }) => id);
	assert.deepEqual(drawn.map(label).sort(), ["caresser un poney", "zoo"]);
	const wanted = Object.fromEntries(drawn.map((id) => [label(id), openBatches(db, id)[0]?.wanted]));
	assert.deepEqual(wanted, { zoo: harness.ideas, "caresser un poney": 1 }, "one described is drawn once");
});

test("cards that are ready are added for nothing, and one click takes them back", async () => {
	const { type, send, undo, db, spending } = adding({ adults: starterFamily("en") });
	const list = await type("dormir, boire");
	assert.match(list.text, /Free Add 2 cards$/);
	const added = told(await send(list));
	assert.equal(activeCards(db).length, 2);
	assert.equal(spending.today(), 0);
	await undo(added);
	assert.equal(activeCards(db).length, 0);
});

test("what was typed since the list was shown is looked over before anything is drawn", async () => {
	const { type, send, post, db } = adding();
	const list = await type("le zoo");
	const answer = await post("/studio/new", { ...list.fields, text: "le zoo, le cirque" });
	assert.equal(answer.headers.get("hx-retarget"), "#wanted");
	const shown = listOf(await answer.text());
	assert.deepEqual(shown.fields.label, ["zoo", "cirque"]);
	assert.equal(toReview(db).length, 0);
	assert.ok((await send(shown)).headers.has("hx-redirect"));
	assert.equal(toReview(db).length, 2);
});

test("a word one corrects stays so as the list goes on, and is what the child will be told", async () => {
	const { type, send, db, label } = adding();
	const first = await type("elle caresse un poney");
	first.fields.label = ["caresser le poney"];
	const second = await type("elle caresse un poney, le cirque", first);
	assert.deepEqual(second.fields.label, ["caresser le poney", "cirque"]);
	const third = await type("le zoo, elle caresse un poney, le cirque", second);
	assert.deepEqual(third.fields.label, ["zoo", "caresser le poney", "cirque"], "even with a word before it");
	await send(third);
	assert.ok(toReview(db).some(({ id }) => label(id) === "caresser le poney"));
});

/** The people of a row, those who are in its pictures marked: `+` by a choice, and `=` by its words. */
const peopleOf = (row = "") =>
	[...row.matchAll(/<input id="company-(?:adult|sibling)-[^>]*>([^<]*)/g)].map(([input, name = ""]) => {
		const how = input.includes("disabled") ? "=" : "+";
		return `${input.includes("checked") ? how : ""}${name}`;
	});
const placesOf = (row = "") => [...row.matchAll(/<option value="([^"]+)"/g)].map(([, name = ""]) => name);

test("one chooses who is in the pictures of each new card, several at once, and where they happen", async () => {
	const { type, read, send, db, harness, label } = adding();
	const first = await type("jongler, le zoo");
	assert.deepEqual(peopleOf(first.rows[0]?.row), ["Mamie", "Tonton", "Grand frère", "Bébé"]);
	assert.ok(placesOf(first.rows[0]?.row).includes("parc"));
	const chosen = { "adult-0": ["1", "2"], "sibling-0": ["2"], "place-0": "parc" };
	const second = await type("jongler, le zoo, le cirque", { ...first, fields: { ...first.fields, ...chosen } });
	assert.deepEqual(peopleOf(second.rows[0]?.row), ["+Mamie", "+Tonton", "Grand frère", "+Bébé"]);
	assert.deepEqual(peopleOf(second.rows[1]?.row), ["Mamie", "Tonton", "Grand frère", "Bébé"], "each has its own");
	const third = await type("le bus, jongler, le zoo, le cirque", second);
	assert.deepEqual(third.fields["adult-1"], ["1", "2"], "they stay with their card, wherever it is in the list");
	const left = await read({ ...third.fields, drop: "0" });
	assert.deepEqual([left.fields["adult-0"], left.fields["place-0"]], [["1", "2"], ["parc"]]);
	await send(left);
	await harness.idle();
	const juggling = toReview(db).find(({ id }) => label(id) === "jongler")?.id ?? 0;
	assert.deepEqual(openBatches(db, juggling)[0]?.company, { adult: [1, 2], sibling: [2], place: "parc" });
	for (const { prompt } of candidatesOf(db, openBatches(db, juggling)[0]?.id ?? 0)) {
		assert.match(prompt ?? "", /a playground in a park.*white hair.*chauve.*fair hair/s);
	}
});

test("whom the words of a card name is in its pictures already, and what cannot be drawn is not offered", async () => {
	const { type } = adding();
	const { rows } = await type("faire du vélo avec tonton, un câlin à mamie, nager, prendre le bain, le parc");
	const [bike, hug, swim, bath, park] = rows.map(({ row }) => row);
	assert.deepEqual(peopleOf(bike), ["Mamie", "=Tonton", "Grand frère", "Bébé"]);
	assert.deepEqual(peopleOf(hug), ["=Mamie", "Tonton", "Grand frère", "Bébé"]);
	assert.deepEqual([peopleOf(swim), peopleOf(bath), placesOf(bath)], [[], [], []], "the child alone, then nobody");
	assert.deepEqual(placesOf(park), [], "it is the place itself");
});

test("a choice that cannot be drawn says why on its card, where one can change it", async () => {
	const { type } = adding();
	const list = await type("jongler");
	const beach = { ...list, fields: { ...list.fields, "adult-0": ["1"], "place-0": "plage" } };
	const [row] = (await type("jongler", beach)).rows;
	assert.equal(row?.fate, "refused");
	assert.match(plain(row?.row ?? ""), /At the pool or the beach, the child is drawn alone/);
	assert.deepEqual(peopleOf(row?.row), ["+Mamie", "Tonton", "Grand frère", "Bébé"]);
});

test("a picture that comes with the app is drawn anew once one chooses who is in it", async () => {
	const { type } = adding();
	const { label } = starterConcepts("fr").find((one) => one.adult && one.picture) ?? assert.fail();
	const list = await type(label);
	assert.equal(list.rows[0]?.fate, "redrawn", "with one of theirs in the place of the app's");
	const [row] = (await type(label, { ...list, fields: { ...list.fields, "adult-0": ["1", "2"] } })).rows;
	assert.deepEqual([row?.fate, row?.label], ["drawn", label]);
});

test("a card left out takes its words with it, and the others stay as they are", async () => {
	const { type, read } = adding();
	const list = await type("le zoo, elle caresse un poney au parc, le cirque");
	const left = await read({ ...list.fields, drop: "1" });
	assert.equal(left.fields.text, "le zoo, le cirque");
	assert.deepEqual(left.fields.label, ["zoo", "cirque"]);
	const none = await read({ ...(await read({ ...left.fields, drop: "0" })).fields, drop: "0" });
	assert.equal(none.fields.text, "");
	assert.deepEqual([none.rows.length, none.text], [0, ""], "one can begin again");
});

test("what is refused says why on its card, and the others are drawn all the same", async () => {
	const { type, send, db, label } = adding();
	const list = await type("elle est toute nue dans le bain, le zoo");
	assert.deepEqual(
		list.rows.map(({ fate }) => fate),
		["refused", "drawn"],
	);
	assert.match(plain(list.rows[0]?.row ?? ""), /cannot be drawn in the bath/);
	assert.match(list.text, /Create the card$/);
	assert.ok((await send(list)).headers.has("hx-redirect"));
	assert.deepEqual(
		toReview(db).map(({ id }) => label(id)),
		["zoo"],
	);
	const alone = await send(await type("elle est toute nue dans le bain"));
	assert.equal(alone.status, 422, "and alone it does nothing");
});

test("what is said aloud makes the same list, in the words it was understood by", async () => {
	const { type, read, harness } = adding();
	const { assistant = assert.fail() } = harness;
	const heard: string[] = [];
	assistant.lines = async (said) => {
		heard.push(said);
		const scene = "elle joue avec {adult_1}";
		return {
			value: [
				{ said: "cirque", label: "cirque" },
				{ said: scene, label: "jouer avec {adult_1}", scene },
			],
			cost: 0,
		};
	};
	const typed = await type("le zoo");
	const spoken = "euh le cirque et puis elle joue avec Mamie";
	const list = await read({ ...typed.fields, text: `le zoo, ${spoken}`, spoken });
	assert.deepEqual(heard, ["euh le cirque et puis elle joue avec {adult_1}"], "without the names of the family");
	assert.deepEqual(list.fields.label, ["zoo", "cirque", "jouer avec Mamie"]);
	assert.equal(list.fields.text, "le zoo, cirque, elle joue avec Mamie");
	const more = await type(`${list.fields.text}, le bus`, list);
	assert.deepEqual(more.fields.label, ["zoo", "cirque", "jouer avec Mamie", "bus"]);
	assert.equal(heard.length, 1, "typing asks for nothing");
});

test("a sentence with no card in it says so, and can be said again", async () => {
	const { read, harness } = adding();
	const { assistant = assert.fail() } = harness;
	assistant.lines = async () => ({ value: [], cost: 0 });
	const list = await read({ text: "hum", spoken: "hum" });
	assert.equal(list.rows.length, 0);
	assert.match(list.text, /No card found/);
});

test("the words heard without a card are one press away, and are forgotten once they have theirs", async () => {
	const said = ["on va chez le dentiste", "le manège"];
	const sent: Send = async () => Response.json({ text: said.shift() });
	const { app, read, send, post, get, harness } = adding({ providers: { transcription: ENDPOINT }, send: sent });
	for (const _ of [...said]) {
		await app.request("/live/hear", { method: "POST", headers: WRITE, body: silence(1).bytes });
	}
	assert.match(plain((await get("/studio/new")).text), /Words heard without a card.*le manège.*on va chez le dentiste/);
	const list = await read({ more: "on va chez le dentiste" });
	assert.deepEqual(list.fields.label, ["aller chez le dentiste"]);
	assert.match(list.text, /le manège/);
	assert.doesNotMatch(list.text, /on va chez/, "it is in the list now");
	await send(list);
	await harness.idle();
	const after = await read({});
	assert.match(after.text, /le manège/);
	assert.doesNotMatch(after.text, /dentiste/);
	assert.doesNotMatch(await (await post("/studio/new/forget", {})).text(), /Words heard/);
});

test("the words heard stay there when no card came of them", async () => {
	const sent: Send = async () => Response.json({ text: "on va chez le dentiste" });
	// Without a writer, nobody says what a picture of them would show.
	const providers = { writer: undefined, transcription: ENDPOINT };
	const { app, read, send } = adding({ providers, send: sent });
	await app.request("/live/hear", { method: "POST", headers: WRITE, body: silence(1).bytes });
	const list = await read({ text: "dormir", more: "on va chez le dentiste" });
	assert.deepEqual(
		list.rows.map(({ fate }) => fate),
		["added", "refused"],
	);
	assert.ok((await send(list)).headers.has("hx-redirect"));
	assert.match((await read({})).text, /Words heard without a card.*on va chez le dentiste/);
});

test("words asked for from another page open the dialog on the bank, with their card", async () => {
	const { get } = adding();
	const { text } = await get("/studio/new?label=le+cirque");
	assert.match(text, /<dialog id="add"[^>]*data-now/);
	assert.match(text, /<textarea[^>]*>le cirque<\/textarea>/);
	assert.deepEqual(
		listOf(text).rows.map(({ label, fate }) => [label, fate]),
		[["cirque", "drawn"]],
	);
	assert.doesNotMatch((await get("/studio")).text, /data-now/, "and it waits on the bank otherwise");
});

const ENDPOINT = {
	baseUrl: "https://speech.example/v1",
	model: "ear",
	key: "k",
	vocabularyField: "context_bias",
	pricePerMinute: 0.0035,
};

test("a list says what it will cost, and what is left of the day once that is less, be it nothing", async () => {
	const { type, harness, spending } = adding();
	harness.usualCost = (wanted) => wanted * 0.04;
	assert.match((await type("le zoo")).text, /Estimated cost: \$0\.12 Create the card$/);
	spending.today = () => spending.limit;
	assert.match((await type("le zoo")).text, /Estimated cost: \$0\.12\. Budget left today: \$0\.00\. Create/);
});

test("a recording is written down for the one who speaks, paid for, and kept nowhere", async (t) => {
	const logged = t.mock.method(console, "error", () => {});
	const answers = [
		() => Response.json({ text: " la boulangerie,\nle bus " }),
		() => new Response("la boulangerie", { status: 400 }),
	];
	const send: Send = async () => answers.shift()?.() ?? Response.error();
	const { app, db, spending } = start({ providers: { transcription: ENDPOINT }, send });
	const hear = (body: BodyInit) => app.request("/studio/hear", { method: "POST", headers: WRITE, body });
	const first = await hear(silence(2).bytes);
	assert.equal(first.headers.get("cache-control"), "no-store");
	assert.deepEqual(await first.json(), { heard: "la boulangerie, le bus" });
	assert.ok(spending.today() > 0);
	const failed = await hear(silence(2).bytes);
	assert.equal(failed.status, 422);
	assert.match(await failed.text(), /The transcription failed\. Try again/);
	assert.equal((await hear("not a sound")).status, 422);
	assert.doesNotMatch(JSON.stringify(logged.mock.calls.map((call) => call.arguments)), /boulangerie/);
	for (const { name } of db.all<{ name: string }>("SELECT name FROM sqlite_schema WHERE type = 'table'")) {
		assert.doesNotMatch(JSON.stringify(db.all(`SELECT * FROM "${name}"`)), /boulangerie, le bus/, name);
	}
});

test("one speaks with the same key in the studio as on the live display", async () => {
	const { get } = adding();
	const key = /<button[^>]* id="talk".*?>(<span.*?<\/span>)<\/button>/s.exec((await get("/live")).text)?.[1];
	const buttons = (await get("/studio")).text.match(/<button[^>]* data-speak.*?<\/button>/gs) ?? [];
	assert.equal(buttons.length, 2, "in the field, and under the thumb of a phone");
	for (const button of buttons) {
		assert.ok(key !== undefined && button.includes(key));
		assert.match(button, />Dictate<.*>Cancel<.*>Done</s, "its word is what a press does at that moment");
	}
});

test("without a transcription one types, and nothing asks for a microphone", async () => {
	const { get, post, providers } = adding();
	assert.match((await get("/studio")).text, /data-speak/);
	providers.transcription = undefined;
	assert.doesNotMatch((await get("/studio")).text, /data-speak/);
	assert.equal((await post("/studio/hear")).status, 422);
});
