// The doctor: what it says of each provider, and that it never says a key.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Send } from "../src/shared/request.ts";

const KEY = "secret-key-value";
Object.assign(process.env, {
	A_KEY: KEY,
	IMAGES: '{"provider":"gemini","model":"image-1","keyVariable":"A_KEY","pricePerImage":0.03}',
	WRITER:
		'{"baseUrl":"https://chat.example.org/v1","model":"chat-1","keyVariable":"A_KEY","pricePerMillionInput":1,"pricePerMillionOutput":1}',
});
const { doctor } = await import("../src/doctor.ts");

/** What the doctor prints when the providers answer as `send` does, and whether it is content. */
async function examine(send: Send): Promise<{ well: boolean; said: string }> {
	const { write } = process.stdout;
	let said = "";
	process.stdout.write = (text: unknown) => {
		said += String(text);
		return true;
	};
	try {
		return { well: await doctor(send), said };
	} finally {
		process.stdout.write = write;
	}
}

test("the doctor tries what is set, and says what the app does without the rest", async () => {
	const asked: string[] = [];
	const { well, said } = await examine(async (url) => {
		asked.push(String(url));
		return Response.json({ choices: [{ message: { content: '{"ready":true}' } }] });
	});
	assert.equal(well, true);
	assert.deepEqual(asked, [
		"https://generativelanguage.googleapis.com/v1beta/models/image-1",
		"https://chat.example.org/v1/chat/completions",
	]);
	assert.match(said, /ok IMAGES: image-1 at generativelanguage\.googleapis\.com answers/);
	assert.match(said, /Gemini also bills what it reads and thinks, which is not counted/);
	assert.match(said, /TRANSCRIPTION is not set: the live display has no microphone/);
});

test("a key that Gemini does not know is said to be the key, though it is answered as a wrong request", async () => {
	const body = { error: { code: 400, status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } };
	const { said } = await examine(async () => Response.json(body, { status: 400 }));
	assert.match(said, /X {2}IMAGES: .* does not work: it refused the key/);
});

test("a refused key is said in plain words, with the provider's name and never the key", async () => {
	const { well, said } = await examine(async () => Response.json({ error: { message: `no ${KEY}` } }, { status: 401 }));
	assert.equal(well, false);
	assert.match(said, /X {2}WRITER: chat-1 at chat\.example\.org does not work: it refused the key/);
	assert.doesNotMatch(said, new RegExp(KEY));
});
