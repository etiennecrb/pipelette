// The providers' own requests, against recorded answers: what is sent, what is read, and what a failure says.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChatSetting, ImagesSetting } from "../src/config.ts";
import { ChatAssistant, LINES_MAX } from "../src/generate/assistant.ts";
import { QUESTIONS } from "../src/generate/checks.ts";
import { FRAMINGS } from "../src/generate/framings.ts";
import { imageProvider } from "../src/generate/images/provider.ts";
import { ChatReviewer } from "../src/generate/reviewer.ts";
import { ChatWriter, type Told } from "../src/generate/writer.ts";
import { currentRecipe } from "../src/recipe/recipes.ts";
import { ask, type Question as ChatQuestion, highestCost } from "../src/shared/chat.ts";
import { askJson, ProviderFailed, type Send } from "../src/shared/request.ts";
import { BY, bench, jpeg, png } from "./fixtures.ts";

const KEY = "secret-key-value";
const GEMINI: ImagesSetting = {
	provider: "gemini",
	baseUrl: "https://generativelanguage.googleapis.com/v1beta",
	model: "gemini-nano-banana-3",
	pricePerImage: 0.0336,
	pricePerMillionInput: 1.5,
	pricePerMillionOutput: 7.5,
	key: KEY,
};
const OPENAI: ImagesSetting = {
	...GEMINI,
	provider: "openai",
	baseUrl: "https://api.openai.com/v1",
	model: "gpt-image",
};
const CHAT: ChatSetting = {
	baseUrl: "https://api.mistral.ai/v1",
	model: "mistral-5-flash",
	key: KEY,
	pricePerMillionInput: 0.21,
	pricePerMillionOutput: 0.6,
};

type Sent = { url: string; headers: Headers; body: unknown };

/** A `fetch` that answers each of `answers` in turn, the last again and again, and notes what it was sent. */
function sender(...answers: (() => Response)[]) {
	const sent: Sent[] = [];
	const send: Send = async (url, init) => {
		const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
		sent.push({ url: String(url), headers: new Headers(init?.headers), body });
		assert.equal(init?.redirect, "error", "a key never follows a redirect");
		const answer = answers[Math.min(sent.length, answers.length) - 1];
		assert.ok(answer);
		return answer();
	};
	return { send, sent };
}

const json =
	(value: unknown, status = 200) =>
	() =>
		Response.json(value, { status });
/** The body of request `index`, as an object. */
const bodyOf = <T>(sent: readonly Sent[], index = 0) => (sent[index]?.body ?? {}) as T;

const failure = (kind: string) => (error: unknown) => {
	assert.ok(error instanceof ProviderFailed, String(error));
	assert.equal(error.failure, kind);
	assert.doesNotMatch(error.message, new RegExp(KEY));
	return true;
};

test("Gemini is sent the pictures then the text, asks for one square picture, and its own is read", async () => {
	const drawn = await png();
	const answer = {
		candidates: [
			{
				finishReason: "STOP",
				content: {
					parts: [
						{ thought: true, inlineData: { mimeType: "image/png", data: "AAAA" } },
						{ text: "Here it is." },
						{ inlineData: { mimeType: "image/png", data: Buffer.from(drawn).toString("base64") } },
					],
				},
			},
		],
		usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 1120, thoughtsTokenCount: 400 },
	};
	const { send, sent } = sender(json(answer));
	const provider = imageProvider(GEMINI, send);
	const picture = { type: "image/jpeg" as const, data: jpeg() };
	const { data, cost } = (await provider?.draw({ prompt: "Draw.", pictures: [picture] })) ?? {};
	assert.deepEqual(data, drawn);
	assert.ok(Math.abs((cost ?? 0) - (0.0336 + 0.0015 + 0.003)) < 1e-9, "the picture, what was read, what was thought");
	const [request] = sent;
	assert.equal(
		request?.url,
		"https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent",
	);
	assert.equal(request?.headers.get("x-goog-api-key"), KEY);
	assert.deepEqual(request?.body, {
		contents: [
			{
				role: "user",
				parts: [
					{ inlineData: { mimeType: "image/jpeg", data: Buffer.from(picture.data).toString("base64") } },
					{ text: "Draw." },
				],
			},
		],
		generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1", imageSize: "1K" } },
	});
});

test("a picture of Gemini costs what its answer counts, and no cost is made up when it counts nothing", async () => {
	const costWith = async (setting: ImagesSetting, usageMetadata: unknown) => {
		const parts = [{ inlineData: { data: "AAAA" } }];
		const { send } = sender(json({ candidates: [{ content: { parts } }], usageMetadata }));
		return (await imageProvider(setting, send)?.draw({ prompt: "Draw.", pictures: [] }))?.cost;
	};
	const near = (cost: number | undefined, expected: number) =>
		assert.ok(cost !== undefined && Math.abs(cost - expected) < 1e-9, `${cost} is not ${expected}`);
	near(await costWith(GEMINI, { promptTokenCount: 8, thoughtsTokenCount: 323 }), 0.0360345);
	near(await costWith(GEMINI, { promptTokenCount: 1000 }), 0.0351);
	for (const usage of [undefined, {}, { promptTokenCount: "8" }, { promptTokenCount: 8, thoughtsTokenCount: -1 }]) {
		assert.equal(await costWith(GEMINI, usage), undefined);
	}
	const { pricePerMillionInput: _input, pricePerMillionOutput: _output, ...alone } = GEMINI;
	near(await costWith(alone, { promptTokenCount: 1000, thoughtsTokenCount: 400 }), 0.0336);
	assert.equal(imageProvider(alone)?.highest, 0.0336, "without the prices of tokens, only the picture is counted");
	near(imageProvider(GEMINI)?.highest, 0.08205);
});

test("a picture Gemini declines to draw says why, and is not asked for again", async () => {
	for (const answer of [
		{ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } },
		{ candidates: [{ finishReason: "IMAGE_SAFETY" }] },
		{},
	]) {
		const { send, sent } = sender(json(answer));
		await assert.rejects(
			async () => imageProvider(GEMINI, send)?.draw({ prompt: "x", pictures: [] }),
			failure("blocked"),
		);
		assert.equal(sent.length, 1);
	}
});

test("OpenAI's API generates from text alone, and edits as soon as a picture goes with it", async () => {
	const drawn = await png();
	const { send, sent } = sender(json({ data: [{ b64_json: Buffer.from(drawn).toString("base64") }] }));
	const provider = imageProvider({ ...OPENAI, quality: "medium" }, send);
	assert.deepEqual(await provider?.draw({ prompt: "Draw.", pictures: [] }), { data: drawn });
	assert.equal(sent[0]?.url, "https://api.openai.com/v1/images/generations");
	assert.deepEqual(sent[0]?.body, { model: "gpt-image", prompt: "Draw.", size: "1024x1024", quality: "medium" });
	const pictures = [jpeg(), jpeg()].map((data) => ({ type: "image/jpeg" as const, data }));
	await provider?.draw({ prompt: "Fix.", pictures });
	const form = sent[1]?.body as FormData;
	assert.equal(sent[1]?.url, "https://api.openai.com/v1/images/edits");
	assert.equal(sent[1]?.headers.get("authorization"), `Bearer ${KEY}`);
	assert.equal(form.get("prompt"), "Fix.");
	assert.equal(form.getAll("image[]").length, 2);
	assert.equal(form.get("store"), "false", "OpenAI is asked not to keep it");
	const copy = sender(json({ data: [{ b64_json: "AAAA" }] }));
	await imageProvider({ ...OPENAI, baseUrl: "http://localhost:9000/v1" }, copy.send)?.draw({
		prompt: "Fix.",
		pictures,
	});
	assert.equal(bodyOf<FormData>(copy.sent).get("store"), null, "a server that copies it may not know the field");
});

test("Meta's API is sent its pictures in JSON, in their order and with their own types, never as files", async () => {
	const { send, sent } = sender(json({ data: [{ b64_json: "AAAA" }] }));
	const provider = imageProvider({ ...OPENAI, baseUrl: "https://api.meta.ai/v1", model: "muse" }, send);
	const pictures = [
		{ type: "image/webp" as const, data: Uint8Array.of(1) },
		{ type: "image/jpeg" as const, data: Uint8Array.of(2) },
		{ type: "image/png" as const, data: Uint8Array.of(3) },
	];
	const urls = ["data:image/webp;base64,AQ==", "data:image/jpeg;base64,Ag==", "data:image/png;base64,Aw=="];
	const fields = { model: "muse", prompt: "Draw.", size: "1024x1024" };
	for (const count of [1, 3]) {
		await provider?.draw({ prompt: "Draw.", pictures: pictures.slice(0, count) });
		const request = sent.at(-1);
		assert.equal(request?.url, "https://api.meta.ai/v1/images/edits");
		assert.equal(request?.headers.get("content-type"), "application/json");
		assert.deepEqual(request?.body, { ...fields, images: urls.slice(0, count).map((image_url) => ({ image_url })) });
	}
	await provider?.draw({ prompt: "Draw.", pictures: [] });
	assert.equal(sent.at(-1)?.url, "https://api.meta.ai/v1/images/generations");
	assert.deepEqual(sent.at(-1)?.body, fields);
});

test("OpenAI and the servers that copy it are sent files in their order, and one alone is plain `image`", async () => {
	const pictures = [1, 2].map((byte) => ({ type: "image/jpeg" as const, data: Uint8Array.of(byte) }));
	for (const baseUrl of [OPENAI.baseUrl, "http://localhost:9000/v1"]) {
		const { send, sent } = sender(json({ data: [{ b64_json: "AAAA" }] }));
		const provider = imageProvider({ ...OPENAI, baseUrl }, send);
		await provider?.draw({ prompt: "Draw.", pictures });
		await provider?.draw({ prompt: "Draw.", pictures: pictures.slice(0, 1) });
		const files = bodyOf<FormData>(sent).getAll("image[]") as File[];
		assert.deepEqual(await Promise.all(files.map(async (file) => (await file.bytes())[0])), [1, 2]);
		assert.ok(bodyOf<FormData>(sent, 1).get("image") instanceof File);
	}
});

test("the page of the app's book goes to the providers that take several pictures, and no other server gets one more", async () => {
	const drawn = Buffer.from(await png()).toString("base64");
	/** The requests for a place with nobody, an action with the child, and a new portrait. */
	const asked = async (setting: ImagesSetting) => {
		const { send, sent } = sender(
			json({ data: [{ b64_json: drawn }], candidates: [{ content: { parts: [{ inlineData: { data: drawn } }] } }] }),
		);
		const { db, harness } = bench({ images: imageProvider(setting, send) });
		for (const label of ["plage", "manger"]) {
			await harness.settled(harness.order({ label, by: BY }));
		}
		const { character, style } = currentRecipe(db) ?? assert.fail();
		harness.propose({ character, style, by: BY });
		await harness.idle();
		assert.equal(sent.length, 6);
		return sent.slice(0, 3).map(({ url, body }) => {
			const files = body instanceof FormData ? [...body].filter(([, value]) => value instanceof File) : [];
			const text = body instanceof FormData ? String(body.get("prompt")) : JSON.stringify(body);
			const count = files.length || (text.match(/"image_url"|"inlineData"/g)?.length ?? 0);
			const said = /The (\w+) picture is another page of the same book/.exec(text)?.[1];
			return [new URL(url).pathname.replace(/^\/v1(beta)?/, ""), files.map(([name]) => name).join(), count, said];
		});
	};
	const own = { ...OPENAI, baseUrl: "http://192.168.1.20:8000/v1" };
	assert.deepEqual(
		await asked(own),
		[
			["/images/generations", "", 0, undefined],
			["/images/edits", "image", 1, undefined],
			["/images/generations", "", 0, undefined],
		],
		"as before there was one",
	);
	assert.deepEqual(await asked(OPENAI), [
		["/images/edits", "image", 1, "attached"],
		["/images/edits", "image[],image[]", 2, "last"],
		["/images/edits", "image", 1, "attached"],
	]);
	assert.deepEqual(await asked({ ...OPENAI, baseUrl: "https://api.meta.ai/v1" }), [
		["/images/edits", "", 1, "attached"],
		["/images/edits", "", 2, "last"],
		["/images/edits", "", 1, "attached"],
	]);
	const gemini = "/models/gemini-nano-banana-3:generateContent";
	assert.deepEqual(await asked(GEMINI), [
		[gemini, "", 1, "attached"],
		[gemini, "", 2, "last"],
		[gemini, "", 1, "attached"],
	]);
});

test("a busy provider is asked again, more slowly each time, and any other refusal is final", async () => {
	const waits: number[] = [];
	const pause = async (ms: number) => void waits.push(ms);
	const request = { url: "https://api.example.org/v1/x", body: () => "{}", timeout: 1000, pause };
	const busy = sender(json({}, 429), json({}, 503), json({ ok: true }));
	assert.deepEqual(await askJson({ ...request, send: busy.send }), { ok: true });
	assert.equal(waits.length, 2);
	assert.ok((waits[1] ?? 0) > (waits[0] ?? 0));
	const always = sender(json({}, 503));
	await assert.rejects(askJson({ ...request, send: always.send }), failure("busy"));
	assert.equal(always.sent.length, 4);
	const asked = sender(() => new Response("", { status: 429, headers: { "retry-after": "7" } }), json({}));
	await askJson({ ...request, send: asked.send });
	assert.equal(waits.at(-1), 7000);
	for (const [status, kind] of [
		[400, "refused"],
		[401, "key"],
		[403, "key"],
		[404, "refused"],
	] as const) {
		const refused = sender(json({ error: { status: "SOME_CODE", message: `the key ${KEY} is wrong` } }, status));
		await assert.rejects(askJson({ ...request, send: refused.send }), (error: Error) => {
			assert.match(error.message, new RegExp(`HTTP ${status} SOME_CODE`));
			return failure(kind)(error);
		});
		assert.equal(refused.sent.length, 1);
	}
	// A quota of zero is no busy day: the account has no credit, and asking again would never help.
	for (const error of [
		{ status: "RESOURCE_EXHAUSTED", message: "Quota exceeded for metric: free_tier_requests, limit: 0, model: x" },
		{ code: "insufficient_quota", message: "You exceeded your current quota" },
	]) {
		const empty = sender(json({ error }, 429));
		await assert.rejects(askJson({ ...request, send: empty.send }), failure("credit"));
		assert.equal(empty.sent.length, 1);
	}
	const lost: Send = async () => {
		throw new DOMException("too long", "TimeoutError");
	};
	await assert.rejects(askJson({ ...request, send: lost }), failure("unknown"));
});

const QUESTION: ChatQuestion = { system: "s", text: "t", schema: { name: "n", schema: {} } };
const says = (content: unknown, usage?: unknown) =>
	json({ choices: [{ finish_reason: "stop", message: { content } }], ...(usage ? { usage } : {}) });

test("a chat model's JSON is read as a text or as chunks after its reasoning, and priced by its tokens", async () => {
	const usage = { prompt_tokens: 1_000_000, completion_tokens: 100_000 };
	const chunks = [
		{ type: "thinking", thinking: [{ type: "text", text: '{"a":0}' }] },
		{ type: "text", text: '{"a":1}' },
	];
	const { send, sent } = sender(says(chunks, usage));
	const answer = await ask({ ...CHAT, reasoning: "low" }, QUESTION, (fields) => fields, send);
	assert.deepEqual(answer.value, { a: 1 });
	assert.ok(Math.abs((answer.cost ?? 0) - 0.27) < 1e-9);
	const body = sent[0]?.body as Record<string, unknown>;
	assert.equal(body.reasoning_effort, "low");
	assert.equal((body.messages as unknown[]).length, 2, "one question, no history");
	const plain = sender(says('```json\n{"a":2}\n```'));
	assert.deepEqual(await ask(CHAT, QUESTION, (fields) => fields, plain.send), { value: { a: 2 }, cost: undefined });
	assert.ok(!("reasoning_effort" in bodyOf<object>(plain.sent)), "a model that has no levels is asked for none");
	await assert.rejects(
		ask(CHAT, QUESTION, (fields) => fields, sender(says("I cannot.")).send),
		failure("unreadable"),
	);
	assert.ok(highestCost(CHAT, QUESTION) > 0);
	assert.ok("max_tokens" in bodyOf<object>(plain.sent));
	const openai = sender(says("{}"));
	await ask({ ...CHAT, baseUrl: "https://api.openai.com/v1" }, QUESTION, (fields) => fields, openai.send);
	assert.ok("max_completion_tokens" in bodyOf<object>(openai.sent) && !("max_tokens" in bodyOf<object>(openai.sent)));
});

test("the writer's answer is checked before it is used", async () => {
	const place = { name: "parc", looks: "a park, with a slide" };
	const good = {
		kind: "place",
		shows_child: false,
		place,
		scene: "{Place}.",
		translation: "{Place} !",
		aliases: ["parc", 3, " "],
	};
	const { send, sent } = sender(says(JSON.stringify(good)));
	const written = await new ChatWriter(CHAT, send).write({ label: "parc", kind: undefined }, "fr", false);
	assert.deepEqual(written.value, {
		...{ kind: "place", withCharacter: false, scene: "{Place}.", shown: "{Place} !", aliases: ["parc"] },
		place: { name: "parc", description: "a park, with a slide" },
	});
	const [system, user] = bodyOf<{ messages: { content: string }[] }>(sent).messages;
	assert.match(system?.content ?? "", /says the adult's words, and not the name of a thing in it/);
	assert.match(user?.content ?? "", /in French: "parc"/);
	for (const bad of [{}, null, { ...good, kind: "person" }, { ...good, scene: "" }, { ...good, shows_child: "no" }]) {
		const writer = new ChatWriter(CHAT, sender(says(JSON.stringify(bad))).send);
		await assert.rejects(writer.write({ label: "parc", kind: undefined }, "fr", false), failure("unreadable"));
	}
});

test("the writer is given the framings that work, and its ideas say each whether the child is there", async () => {
	const ideas = [
		{ shows_child: true, framing: "going_in", scene: "The child walks to the gate." },
		{ shows_child: "no", framing: "place_alone", scene: "A school." },
		{ shows_child: false, framing: "place_alone", scene: "A school yard." },
	];
	const { send, sent } = sender(says(JSON.stringify({ scenes: ideas })));
	const known = [{ scene: "A school.", withCharacter: false }];
	const place = await new ChatWriter(CHAT, send).others({ label: "école", kind: "place" }, known, 2, "fr");
	assert.deepEqual(place.value, [
		{ scene: "The child walks to the gate.", withCharacter: true },
		{ scene: "A school yard.", withCharacter: false },
	]);
	const [system, user] = bodyOf<{ messages: { content: string }[] }>(sent).messages;
	for (const { name, example } of FRAMINGS) {
		assert.ok(system?.content.includes(name) && system.content.includes(example), name);
	}
	assert.match(JSON.stringify(sent[0]?.body), /"enum":\[[^\]]*"feeling_and_its_cause"/, "one it may answer");
	assert.match(user?.content ?? "", /- \(without the child\) A school\./);
	assert.match(user?.content ?? "", /at least one new scene has the child in it/);
	assert.doesNotMatch(user?.content ?? "", /at least one new scene is without the child/, "there is one already");
	const jump = sender(says(JSON.stringify({ scenes: ideas })));
	await new ChatWriter(CHAT, jump.send).others({ label: "sauter", kind: "action" }, known, 2, "fr");
	assert.match(bodyOf<{ messages: { content: string }[] }>(jump.sent).messages[1]?.content ?? "", /in each of them/);
});

test("the writer gives the scene of a picture as it is once it is changed, and says if the child is in it", async () => {
	const answer = {
		shows_child: true,
		scene: "The child eats inside {place_3}.",
		translation: "L’enfant mange dans {place_3}.",
	};
	const from = {
		scene: "The child holds the door of {place_3}.",
		withCharacter: true,
		place: { name: "resto", description: "a room with round tables" },
	};
	const { send, sent } = sender(says(JSON.stringify(answer)));
	const { value } = await new ChatWriter(CHAT, send).revise("aller au restaurant", from, "ils sont à table", "fr");
	assert.deepEqual(value, { scene: answer.scene, withCharacter: true, shown: answer.translation });
	const asked = bodyOf<{ messages: { content: string }[] }>(sent).messages[1]?.content ?? "";
	assert.match(asked, /was drawn from this scene:\nThe child holds the door of \{place_3\}\./);
	assert.match(asked, /a room with round tables/);
	assert.match(asked, /asks for this change: "ils sont à table"/);
	for (const bad of [{}, { ...answer, scene: " " }, { ...answer, shows_child: "yes" }]) {
		const writer = new ChatWriter(CHAT, sender(says(JSON.stringify(bad))).send);
		await assert.rejects(writer.revise("x", from, "y", "fr"), failure("unreadable"));
	}
});

test("the writer is told how many of the family are there, each with a word of their own, and where", async () => {
	const answer = { kind: "object", shows_child: true, place: {}, scene: "{Adult_1}.", translation: "", aliases: [] };
	const told = async (asked: Omit<Told, "label" | "kind">, kind?: "object" | "place") => {
		const { send, sent } = sender(says(JSON.stringify(kind ? { scenes: [answer] } : answer)));
		const chat = new ChatWriter(CHAT, send);
		const known = { label: "le vélo", kind, ...asked };
		await (kind
			? chat.others(known, [{ scene: "A bicycle.", withCharacter: true }], 1, "fr")
			: chat.write(known, "fr", false));
		return bodyOf<{ messages: { content: string }[] }>(sent).messages[1]?.content ?? "";
	};
	const park = { name: "parc", description: "a park, with a slide" };
	const many = await told({ adults: 3, adultsNamed: 1, siblings: 2, place: park, places: [park] });
	assert.match(
		many,
		/3 adults, each another person: \{adult_1\}, \{adult_2\} and \{adult_3\}\. The words name the first\./,
	);
	assert.match(many, /2 other children of the family are there.*\{sibling_1\} and \{sibling_2\}/);
	assert.match(many, /The family chose where it happens: \{place\} is in each scene, and is the place "parc"/);
	const one = await told({ adults: 1 });
	assert.match(one, /the child is in the scene, even one of a place or an object.*\{adult\} is in each scene/s);
	assert.doesNotMatch(one, /_1|chose where/);
	assert.doesNotMatch(await told({}), /The family|_1/, "and nothing of it when nobody is asked for");
	assert.match(
		await told({ adults: 1 }, "object"),
		/The child is in each of them, with everyone the family asks to see/,
	);
	assert.match(await told({}, "object"), /at least one new scene is without the child/);
});

test("the assistant keeps to the fields it was asked for, and a translation too few is no answer", async () => {
	const answer = {
		fields: { description: "  un homme  brun ", pronoun: "it", top: "x".repeat(400), shoes: 3, other: "no" },
		problems: [{ field: "top", problem: "Trop long." }, { field: "other", problem: "?" }, null],
	};
	const { sent, send } = sender(says(JSON.stringify(answer)));
	const draft = { subject: "child", fields: { top: "pull" }, others: ["a red dress"], mode: "complete" } as const;
	const { value } = await new ChatAssistant(CHAT, send).advise(draft, "fr");
	assert.deepEqual(value, {
		fields: { description: "un homme brun" },
		problems: [{ field: "top", text: "Trop long." }],
	});
	assert.match(JSON.stringify(sent[0]), /a red dress/);

	const words = sender(says(JSON.stringify({ kind: "place", aliases: ["parc", 3, "au parc"] })));
	const found = await new ChatAssistant(CHAT, words.send).words("parc", "fr");
	assert.deepEqual(found.value, { kind: "place", aliases: ["parc", "au parc"] });

	const cards = [
		{ words: " boulangerie ", picture: "" },
		{ words: "faire du toboggan", picture: "elle fait du  toboggan" },
		...[{ words: "", picture: "rien" }, { words: 3 }, null],
	];
	const ear = sender(says(JSON.stringify({ cards })));
	const listed = await new ChatAssistant(CHAT, ear.send).lines('Euh, "la boulangerie"', "fr");
	const scene = "elle fait du toboggan";
	assert.deepEqual(listed.value, [
		{ said: "boulangerie", label: "boulangerie" },
		{ said: scene, label: "faire du toboggan", scene },
	]);
	assert.match(bodyOf<{ messages: { content: string }[] }>(ear.sent).messages[1]?.content ?? "", /in French: "Euh, /);
	const many = sender(says(JSON.stringify({ cards: Array.from({ length: 50 }, () => cards[0]) })));
	assert.equal((await new ChatAssistant(CHAT, many.send).lines("tout", "fr")).value.length, LINES_MAX);

	const both = { translations: ["a man", "a park"] };
	const read = new ChatAssistant(CHAT, sender(says(JSON.stringify(both))).send);
	assert.deepEqual((await read.translate(["un homme", "un parc"])).value, ["a man", "a park"]);
	await assert.rejects(read.translate(["un homme"]), failure("unreadable"));
});

test("the reviewer sees the picture then the reference, and must answer every question", async () => {
	const answers = Object.fromEntries(QUESTIONS.map((question) => [question, { ok: true, reason: "fine" }]));
	const { send, sent } = sender(says(JSON.stringify({ hands: [], arms: [], left_over: [], odd: "", ...answers })));
	const picture = { type: "image/jpeg" as const, data: jpeg() };
	const asked = {
		picture,
		reference: picture,
		label: "manger",
		kind: "action" as const,
		scene: "The child eats.",
		written: "The child eats.",
		clothes: "a yellow t-shirt",
		guard: undefined,
		language: "fr" as const,
	};
	const { checks } = await new ChatReviewer(CHAT, send).review(asked);
	assert.deepEqual(Object.keys(checks), [...QUESTIONS]);
	const content = bodyOf<{ messages: { content: { type: string }[] }[] }>(sent).messages[1]?.content;
	assert.deepEqual(
		content?.map(({ type }) => type),
		["text", "image_url", "image_url"],
	);
	const pool = sender(says(JSON.stringify(answers)));
	await new ChatReviewer(CHAT, pool.send).review({ ...asked, clothes: "a yellow t-shirt", guard: "swimwear" });
	assert.match(
		JSON.stringify(bodyOf(pool.sent)),
		/true to fully_dressed only when the shoulders, chest, belly, waist, back/,
	);
	const portrait = sender(says(JSON.stringify(answers)));
	await new ChatReviewer(CHAT, portrait.send).review({ ...asked, reference: undefined });
	assert.match(JSON.stringify(bodyOf(portrait.sent)), /Its main subject: the child/, "a portrait has no reference");
	const missing = sender(says(JSON.stringify({ ...answers, no_text: undefined })));
	await assert.rejects(new ChatReviewer(CHAT, missing.send).review(asked), failure("unreadable"));
});

test("the reviewer is told what a feeling and an object need, and a place with nobody asks for no more than before", async () => {
	const answers = Object.fromEntries(QUESTIONS.map((question) => [question, { ok: true, reason: "" }]));
	const picture = { type: "image/jpeg" as const, data: jpeg() };
	const told = async (kind: "action" | "object" | "place", clothes?: string, scene = "A scene.", written = scene) => {
		const { send, sent } = sender(says(JSON.stringify(answers)));
		await new ChatReviewer(CHAT, send).review({
			...{ picture, reference: undefined, label: "x", kind, scene, written, clothes },
			...{ guard: undefined, language: "fr" as const },
		});
		return JSON.stringify(sent[0]?.body);
	};
	const feeling = await told("action", "a yellow t-shirt", "The child kneels, both eyebrows lowered.");
	assert.match(feeling, /The scene says how the child feels/);
	assert.match(feeling, /What is felt in the body, .* has no cause to show/);
	assert.match(feeling, /an expression other than the reference's is no fault/);
	// Asked of every picture, it made the reviewer miss hands.
	const action = await told("action", "a yellow t-shirt");
	assert.doesNotMatch(action, /feels|felt|expression/);
	assert.match(
		action,
		/cuts off the head of someone in front.*unless the scene asks for a closer view.*legs that fade out or stop at the bottom of the picture.*are no fault/,
	);
	assert.match(action, /People small in the background, a body partly hidden by a table, .* are no fault/);
	assert.match(await told("place"), /the place or the object, with nobody\./);
	assert.match(
		await told("place", undefined, "A station. Travellers walk along the platform."),
		/the place or the object, with its own people, who may be small and few\./,
	);
	const alone = /Nobody else is there to hide a part of the child/;
	const together = /People who are together hide a part of each other/;
	const waves = await told("action", "a yellow t-shirt", "The child, in her yellow t-shirt, waves and smiles.");
	assert.match(waves, alone);
	assert.doesNotMatch(waves, together);
	const hug = await told("action", "a yellow t-shirt", "The child hugs an adult (a man with a brown beard).");
	assert.match(hug, together);
	assert.doesNotMatch(hug, alone);
	const sleeves = /A garment is being put on\. Take each sleeve in turn/;
	assert.match(
		await told("action", "a green coat", "The child is putting on her coat, one arm in its sleeve."),
		sleeves,
	);
	const top = "a top with long sleeves";
	const eats = await told("action", top, `The child, in ${top}, eats.`, "The child, in {top}, eats.");
	assert.match(eats, /The child, in a top with long sleeves, eats/);
	for (const none of [waves, hug, eats, await told("place")]) {
		assert.doesNotMatch(none, sleeves);
	}
	const another = /the object could as well be another one/;
	assert.match(await told("object"), another);
	assert.match(await told("object", "a yellow t-shirt"), another);
	assert.doesNotMatch(await told("place"), another);
	assert.doesNotMatch(action, another);
	const each = /someone who is missing, drawn twice/;
	assert.match(await told("action", "a yellow t-shirt", "The child sits between {adult_1} and {adult_2}."), each);
	const one = "The child holds the hand of {adult_1}. A second adult walks by.";
	assert.doesNotMatch(await told("action", "a yellow t-shirt", one), each, "nor is it asked of one alone");
});
