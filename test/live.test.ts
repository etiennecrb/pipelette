// The live display: it shows approved cards from what is said, reaches no provider but the transcription and the matcher, and keeps
// nothing of what it hears.
import "./instance.ts";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";
import { activeCards, addCard, changeAliases, keepConcept } from "../src/bank/bank.ts";
import { keepPicture } from "../src/bank/pictures.ts";
import { changeSettings } from "../src/bank/settings.ts";
import { countUse, mostUsed } from "../src/bank/uses.ts";
import type { Providers } from "../src/config.ts";
import { Database } from "../src/db/database.ts";
import { silence } from "../src/live/recording.ts";
import { useStarterRecipe } from "../src/recipe/recipes.ts";
import { createApp } from "../src/server/app.tsx";
import { services } from "../src/server/services.ts";
import type { Send } from "../src/shared/request.ts";
import { ADULTS, BY, png } from "./fixtures.ts";

const SRC = join(import.meta.dirname, "../src");
const WRITE = { "hx-request": "true", "accept-language": "en" };
const endpoint = { baseUrl: "https://speech.example/v1", model: "ear", key: "k", vocabularyField: "context_bias" };

/**
 * The app, with cards for `words`, on a transcription that hears `said`, and what it was sent. `means` is what a matcher
 * answers, when there is one.
 */
async function start(
	said: string,
	words: string[] = ["piscine", "stop", "manger", "se laver les mains"],
	means?: () => Response,
) {
	const db = new Database(":memory:");
	useStarterRecipe(db, BY, { adults: ADULTS });
	for (const label of words) {
		const kind = label === "piscine" ? "place" : "action";
		const aliases = { manger: ["on mange"], "se laver les mains": ["on se lave les mains"] }[label] ?? [];
		const concept = keepConcept(db, { label, kind, aliases }, "fr");
		const pictureId = keepPicture(db, "upload", await png());
		addCard(db, { conceptId: concept.id, pictureId, source: "upload", by: BY, replace: false }, "fr");
	}
	const asked: { url: string; body: FormData }[] = [];
	const send = (async (url: string | URL | Request, init?: RequestInit) => {
		asked.push({ url: String(url), body: init?.body as FormData });
		if (String(url).endsWith("/chat/completions")) {
			return means?.() ?? Response.error();
		}
		return Response.json({ text: said, usage: { prompt_audio_seconds: 2 } });
	}) as Send;
	const providers: Providers = {
		images: "fake",
		writer: "fake",
		reviewer: "fake",
		transcription: { ...endpoint, pricePerMinute: 0.0035 },
		matcher:
			means === undefined
				? undefined
				: { baseUrl: "https://mind.example/v1", model: "mind", pricePerMillionInput: 0.2, pricePerMillionOutput: 0.6 },
	};
	const made = services(db, providers, "Europe/Paris", send);
	const app = createApp(made, { identify: async () => BY, owner: BY, send });
	const hear = async (body: BodyInit = silence(1).bytes) => {
		const response = await app.request("/live/hear", { method: "POST", headers: WRITE, body });
		return { status: response.status, response };
	};
	return { app, db, asked, hear, spending: made.spending };
}

test("no file the live display is made of reaches the generation code or the studio", () => {
	const seen = new Set<string>();
	const follow = (file: string) => {
		if (seen.has(file)) {
			return;
		}
		seen.add(file);
		for (const [, path = ""] of readFileSync(file, "utf8").matchAll(/(?:from|import\()\s*"(\.[^"]+)"/g)) {
			follow(resolve(dirname(file), path));
		}
	};
	follow(join(SRC, "server/routes/live.tsx"));
	const files = [...seen].map((file) => relative(SRC, file));
	assert.ok(files.includes("live/match.ts") && files.includes("ui/live.tsx"));
	assert.deepEqual(
		files.filter((file) => /^(generate|recipe|ui\/studio)\/|routes\/studio|services\.ts/.test(file)),
		[],
	);
	const script = readFileSync(join(SRC, "../public/app/live.js"), "utf8");
	assert.ok(existsSync(join(SRC, "../public/app/recorder.js")));
	assert.doesNotMatch(script, /studio/);
});

test("a phrase shows its card, and the only request made is the transcription's, with the bank's words", async () => {
	const { hear, asked, spending } = await start("Après, on va à la piscine.");
	const answer = await (await hear()).response.json();
	assert.equal(answer.heard, "Après, on va à la piscine.");
	assert.match(answer.html, />piscine</);
	assert.match(answer.html, /\/live\/pictures\/\d+/);
	assert.deepEqual(
		asked.map(({ url }) => url),
		["https://speech.example/v1/audio/transcriptions"],
	);
	assert.ok(asked[0]?.body.getAll("context_bias").includes("piscine"));
	assert.ok(spending.today() > 0 && spending.today() < 0.001);
});

test("two things in order show in two frames", async () => {
	const { hear } = await start("d'abord on se lave les mains, après on mange");
	const { html } = await (await hear()).response.json();
	assert.match(html, /d’abord.*se laver les mains.*après.*manger/s);
});

test("a phrase that matches nothing changes nothing, and waits in the studio, in memory only", async () => {
	const { app, hear, db } = await start("on va chez le dentiste");
	assert.equal((await (await hear()).response.json()).html, null);
	const page = await (await app.request("/studio/new", { headers: { "accept-language": "en" } })).text();
	assert.match(page, /on va chez le dentiste/);
	const tables = db.all<{ name: string }>("SELECT name FROM sqlite_schema WHERE type = 'table'");
	for (const { name } of tables) {
		assert.doesNotMatch(JSON.stringify(db.all(`SELECT * FROM "${name}"`)), /dentiste/, name);
	}
});

const PLACES = ["parc", "piscine", "stop"];
const says = (...cards: { words: string; card: number }[]) =>
	Response.json({
		choices: [{ message: { content: JSON.stringify({ cards }) } }],
		usage: { prompt_tokens: 500, completion_tokens: 20 },
	});

test("words that no card has show the card that means the same, and are asked about once", async () => {
	const { hear, asked, spending } = await start("On va au jardin !", PLACES, () =>
		says({ words: "au jardin", card: 1 }),
	);
	assert.match((await (await hear()).response.json()).html, />parc</);
	const question = String(asked[1]?.body);
	assert.match(question, /on va au jardin/);
	assert.match(question, /1\. parc \(action\)/);
	assert.doesNotMatch(question, /stop/, "a word that must be exact is not offered");
	assert.ok(spending.today() > 0 && spending.today() < 0.001);
	assert.match((await (await hear()).response.json()).html, />parc</);
	assert.equal(asked.filter(({ url }) => url.includes("mind")).length, 1);
});

test("a card that gets a new word is asked about again, since it may now mean what was said", async () => {
	const answers = [says(), says({ words: "au jardin", card: 1 })];
	const { hear, db } = await start("On va au jardin !", PLACES, () => answers.shift() ?? says());
	assert.equal((await (await hear()).response.json()).html, null);
	const [parc] = activeCards(db);
	assert.equal(parc?.label, "parc");
	changeAliases(db, parc?.id ?? 0, ["parc", "aire de jeux"], "fr");
	assert.match((await (await hear()).response.json()).html, />parc</);
});

test("the matcher is not asked when a card has the words, nor about what is denied or over", async () => {
	for (const [said, shows] of [
		["on va à la piscine", true],
		["on ne va pas au jardin", false],
		["on ne va pas à la piscine", false],
		["le jardin, c'est fini", false],
	] as const) {
		const { hear, asked } = await start(said, PLACES, () => says({ words: "jardin", card: 1 }));
		const { html } = await (await hear()).response.json();
		assert.equal(html !== null, shows, said);
		assert.equal(asked.length, 1, said);
	}
});

test("what the matcher makes up, or does not answer, changes nothing, and is not logged", async (t) => {
	const logged = t.mock.method(console, "error", () => {});
	for (const means of [
		() => says(),
		() => says({ words: "au jardin", card: 9 }),
		() => says({ words: "à la mer", card: 1 }),
		() => Response.json({ choices: [{ message: { content: "[]" } }] }),
		() => new Response("busy", { status: 503 }),
	]) {
		const { app, hear, asked } = await start("on va au jardin", PLACES, means);
		const { status, response } = await hear();
		assert.equal(status, 200);
		assert.equal((await response.json()).html, null);
		assert.equal(asked.length, 2, "asked once: the moment passes");
		assert.match(await (await app.request("/studio/new")).text(), /on va au jardin/, "it waits for a card");
	}
	assert.doesNotMatch(JSON.stringify(logged.mock.calls.map((call) => call.arguments)), /jardin/);
});

test("the page has the family's favourites, a way back to the studio, and no continuous listening unless allowed", async () => {
	const { app, db } = await start("");
	changeSettings(db, { quickButtons: ["stop"] });
	const page = async () => await (await app.request("/live", { headers: { "accept-language": "en" } })).text();
	const before = await page();
	assert.match(before, /data-show="\d+" aria-label="stop"/);
	assert.match(before, /href="\/studio"/);
	assert.doesNotMatch(before, /\/app\/studio\.js/, "but nothing of its code");
	assert.doesNotMatch(before, /id="listen"/);
	changeSettings(db, { listening: "continuous" });
	assert.match(await page(), /id="listen"/);
});

test("the button says what it does under it, where the app says the rest, and names its key as a key", async () => {
	const { app } = await start("");
	const page = await (await app.request("/live", { headers: { "accept-language": "en" } })).text();
	const [picture = "", controls = ""] = page.split('class="live-controls"');
	const [, button = ""] = /<button id="talk"[^>]* aria-label="Hold to talk"[^>]*>(.*?)<\/button>/s.exec(controls) ?? [];
	assert.match(button, /^<span class="talk"><svg.*<\/svg><\/span>$/s, "the button is the microphone alone");
	assert.match(controls, />Hold to talk<.*<kbd class="kbd"[^>]*>Space<\/kbd>.*>Release to show</s);
	assert.match(controls, /<p id="status"[^>]* role="status"/);
	assert.doesNotMatch(picture, /role="status"/, "no word comes beside the picture's");
});

test("no picture is beside the one shown: the favourites and the search wait closed, and without any there is no menu", async () => {
	const { app, db } = await start("");
	const page = async () => await (await app.request("/live", { headers: { "accept-language": "en" } })).text();
	const [, before = "", favourites = "", after = "", search = ""] =
		/^(.*)<section id="favourites"[^>]* hidden=""?>(.*?)<\/section>(.*)<dialog id="search" class="[^"]+" aria-[^>]+>(.*?)<\/dialog>/s.exec(
			await page(),
		) ?? [];
	assert.match(favourites, /aria-label="manger"/);
	assert.doesNotMatch(before + after, /<ima?ge? /);
	assert.match(search, /hx-get="\/live\/search".*<div id="results" class="live-results"><\/div>$/s);
	assert.match(await page(), /data-menu="favourites"/);
	changeSettings(db, { quickButtons: ["dormir"] });
	assert.doesNotMatch(await page(), /data-menu="favourites"/, "its card is not in the bank");
});

test("only an approved card's picture is served, and a card taken away no longer is", async () => {
	const { app, db } = await start("");
	const status = async (path: string, method = "GET") => (await app.request(path, { method, headers: WRITE })).status;
	const loose = keepPicture(db, "generated", await png());
	assert.equal(await status(`/live/pictures/${loose}`), 404);
	const card = db.get<{ id: number; pictureId: number }>("SELECT id, picture_id AS pictureId FROM cards LIMIT 1");
	assert.equal(await status(`/live/pictures/${card?.pictureId}`), 200);
	assert.equal(await status(`/live/cards/${card?.id}`, "POST"), 200);
	db.run("UPDATE cards SET archived_at = 'x' WHERE id = :id", { id: card?.id ?? 0 });
	assert.equal(await status(`/live/pictures/${card?.pictureId}`), 404);
	assert.equal(await status(`/live/cards/${card?.id}`, "POST"), 422);
});

test("what is not a recording goes nowhere, and neither does one past the daily limit", async () => {
	const { hear, asked, db } = await start("stop");
	assert.equal((await hear("not sound")).status, 422);
	changeSettings(db, { dailyLimit: 0 });
	assert.equal((await hear()).status, 422);
	assert.deepEqual(asked, []);
});

/** The titles and the cards a search shows, in their order. */
const seen = (html: string) =>
	[...html.matchAll(/<h3>(.*?)<\/h3>|class="tile-word">(.*?)</g)].map(([, title, word]) =>
		title === undefined ? word : `[${title}]`,
	);

test("a search finds cards by the start of a word, those called so before those that only have it", async () => {
	const { app } = await start("", ["on marche", "piscine", "manger", "marcher", "se laver les mains"]);
	const search = async (query: string) =>
		await (await app.request(`/live/search?q=${encodeURIComponent(query)}`, { headers: WRITE })).text();
	assert.deepEqual(seen(await search("pis")), ["piscine"]);
	assert.deepEqual(seen(await search("mains laver")), ["se laver les mains"]);
	assert.deepEqual(
		seen(await search("on")),
		["on marche", "manger", "se laver les mains"],
		"“on mange” is not its name",
	);
	assert.match(await search("pis"), /<button class="tile" type="button" data-show="\d+"><img [^>]*loading="lazy"/);
	assert.match(await search("cine"), /No results/, "and says when there is none");
});

const MANY = [
	"bain",
	"boire",
	"bus",
	"courir",
	"danser",
	"dormir",
	"fleur",
	"jouer",
	"lire",
	"manger",
	"nager",
	"parc",
];

test("before a word is typed, the search has the cards one uses most, said or chosen, then all of them", async () => {
	const { app, hear, db } = await start("on va manger", [...MANY, "vélo"]);
	const open = async () => seen(await (await app.request("/live/search", { headers: WRITE })).text());
	const all = [...MANY, "vélo"];
	assert.deepEqual(await open(), all, "none was used yet");
	const cardOf = (label: string) => activeCards(db).find((card) => card.label === label);
	const choose = (label: string) => app.request(`/live/cards/${cardOf(label)?.id}`, { method: "POST", headers: WRITE });
	await choose("vélo");
	await hear();
	await hear();
	await choose("bus");
	await choose("bus");
	await choose("bus");
	assert.deepEqual(await open(), ["[Most used]", "bus", "manger", "vélo", "[All cards]", ...all]);
	db.run("UPDATE cards SET archived_at = 'x' WHERE id = :id", { id: cardOf("bus")?.id ?? 0 });
	assert.deepEqual(await open(), MANY.filter((label) => label !== "bus").concat("vélo"), "so few are all in sight");
	const nothing = await (await start("", [])).app.request("/live/search", { headers: WRITE });
	assert.match(await nothing.text(), /No cards yet/);
});

test("a card used every day comes before one used more, but weeks ago", async () => {
	const { db } = await start("", ["manger", "plage", "parc"]);
	const DAY = 24 * 60 * 60 * 1000;
	const NOW = Date.UTC(2026, 5, 30);
	const cards = activeCards(db);
	const use = (label: string, daysAgo: number, times = 1) => {
		for (let at = 0; at < times; at++) {
			countUse(
				db,
				cards.filter((card) => card.label === label),
				NOW - daysAgo * DAY,
			);
		}
	};
	const order = () => mostUsed(db, cards, 3).map(({ label }) => label);
	use("plage", 28, 20);
	for (const daysAgo of [6, 5, 4, 3, 2, 1]) {
		use("manger", daysAgo);
	}
	assert.deepEqual(order(), ["manger", "plage"]);
	use("parc", 0);
	assert.deepEqual(order(), ["manger", "plage", "parc"], "once today is less than either");
	use("parc", 0);
	assert.deepEqual(order(), ["manger", "parc", "plage"]);
	assert.equal(mostUsed(db, cards, 1).length, 1);
});
