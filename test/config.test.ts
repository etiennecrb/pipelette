// The configuration: what each setting takes, and an error that names it and never quotes what could be a key.
import "./instance.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

let loads = 0;
/** A fresh copy of the module, read with these variables set. */
async function configWith(values: Record<string, string>): Promise<typeof import("../src/config.ts").config> {
	const saved = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]));
	Object.assign(process.env, values);
	try {
		loads += 1;
		return (await import(`../src/config.ts?load=${loads}`)).config;
	} finally {
		for (const [name, value] of Object.entries(saved)) {
			if (value === undefined) {
				delete process.env[name];
			} else {
				process.env[name] = value;
			}
		}
	}
}

const KEY = "sk-secret-value";
const KEYS = { GEMINI_API_KEY: KEY, MISTRAL_API_KEY: KEY };
const IMAGES = {
	provider: "gemini",
	model: "gemini-nano-banana-3",
	keyVariable: "GEMINI_API_KEY",
	pricePerImage: 0.0336,
};
const WRITER = {
	baseUrl: "https://api.mistral.ai/v1",
	model: "mistral-5-flash",
	keyVariable: "MISTRAL_API_KEY",
	pricePerMillionInput: 0.21,
	pricePerMillionOutput: 0.6,
};
const PROXY = {
	SIGN_IN: "header",
	IDENTITY_HEADER: "Remote-Email",
	TRUSTED_PROXIES: "127.0.0.1",
	OWNER_EMAIL: "Owner@Example.org",
};

test("with nothing set the app is local, on its own data folder, and starts on the fakes", async () => {
	const config = await configWith({});
	assert.equal(config.signIn.mode, "local");
	assert.equal(config.host, "127.0.0.1");
	assert.equal(config.port, 8080);
	assert.equal(config.ownerEmail, "me@localhost");
	assert.deepEqual(config.providers, {
		images: "fake",
		writer: "fake",
		reviewer: "fake",
		transcription: "fake",
		matcher: "fake",
	});
});

test("one provider set leaves the others out, and behind a sign-in none is ever faked unasked", async () => {
	const one = await configWith({ ...KEYS, WRITER: JSON.stringify(WRITER) });
	assert.equal(one.providers.images, undefined);
	assert.equal(typeof one.providers.writer, "object");
	const hosted = await configWith({ ...PROXY, REVIEWER: "fake" });
	assert.deepEqual(hosted.providers, {
		images: undefined,
		writer: undefined,
		reviewer: "fake",
		transcription: undefined,
		matcher: undefined,
	});
	assert.equal(hosted.ownerEmail, "owner@example.org");
});

test("a provider's key comes from the variable it names, and its address from the provider when it has one", async () => {
	const { providers } = await configWith({ ...KEYS, IMAGES: JSON.stringify(IMAGES), WRITER: JSON.stringify(WRITER) });
	assert.deepEqual(providers.images, {
		provider: "gemini",
		model: "gemini-nano-banana-3",
		pricePerImage: 0.0336,
		baseUrl: "https://generativelanguage.googleapis.com/v1beta",
		key: KEY,
	});
	const { keyVariable, ...writer } = WRITER;
	assert.deepEqual(providers.writer, { ...writer, key: KEY });
	assert.ok(keyVariable);
	const home = await configWith({
		TRANSCRIPTION: '{"baseUrl":"http://192.168.1.10:9000/v1/","model":"whisper","pricePerMinute":0}',
	});
	assert.deepEqual(home.providers.transcription, {
		baseUrl: "http://192.168.1.10:9000/v1",
		model: "whisper",
		pricePerMinute: 0,
	});
});

test("a provider that is wrong stops the start with its name, and never quotes a key", async () => {
	const wrong: [string, string, RegExp][] = [
		["WRITER", KEY, /WRITER must be JSON on one line/],
		["WRITER", `["${KEY}"]`, /WRITER must be a JSON object/],
		["WRITER", JSON.stringify({ ...WRITER, key: KEY }), /WRITER has a field that is none of/],
		["WRITER", JSON.stringify({ ...WRITER, [KEY]: 1 }), /WRITER has a field that is none of/],
		["WRITER", JSON.stringify({ ...WRITER, keyVariable: KEY }), /"keyVariable" must be the name of the variable/],
		["WRITER", JSON.stringify({ ...WRITER, keyVariable: "NOT_SET" }), /names NOT_SET, which is not set/],
		["WRITER", JSON.stringify({ ...WRITER, pricePerMillionInput: -1 }), /"pricePerMillionInput" must be a price/],
		["WRITER", JSON.stringify({ ...WRITER, model: "" }), /WRITER "model" must be a text/],
		["WRITER", JSON.stringify({ ...WRITER, baseUrl: "http://api.example.org/v1" }), /WRITER "baseUrl" must/],
		["IMAGES", JSON.stringify({ ...IMAGES, pricePerMillionInput: 1.5 }), /go together: set both, or neither/],
		["IMAGES", JSON.stringify({ ...IMAGES, pricePerMillionInput: "1.5" }), /"pricePerMillionInput" must be a price/],
		[
			"IMAGES",
			JSON.stringify({ ...IMAGES, provider: "openai", pricePerMillionInput: 1, pricePerMillionOutput: 1 }),
			/go with the provider gemini only/,
		],
		["IMAGES", JSON.stringify({ ...IMAGES, provider: "other" }), /IMAGES "provider" must be gemini or openai/],
		["IMAGES", JSON.stringify({ ...IMAGES, provider: "x", baseUrl: "https://a.example/v1" }), /"provider" must be/],
	];
	for (const [name, value, message] of wrong) {
		await assert.rejects(configWith({ ...KEYS, [name]: value }), (error: Error) => {
			assert.match(error.message, message, value);
			assert.doesNotMatch(error.message, new RegExp(KEY), "no key in an error");
			return true;
		});
	}
});

test("without a sign-in the app only listens on this machine, and a sign-in needs all of its own settings", async () => {
	await assert.rejects(configWith({ HOST: "0.0.0.0" }), /HOST must be 127\.0\.0\.1 without SIGN_IN/);
	assert.equal((await configWith({ ...PROXY, HOST: "0.0.0.0" })).host, "0.0.0.0");
	await assert.rejects(configWith({ ...PROXY, OWNER_EMAIL: "" }), /OWNER_EMAIL must name/);
	await assert.rejects(configWith({ SIGN_IN: "password" }), /SIGN_IN must be access or header/);
	await assert.rejects(configWith({ SIGN_IN: "access", OWNER_EMAIL: "a@example.org" }), /ACCESS_TEAM/);
	await assert.rejects(configWith({ FAMILY: "a@example.org" }), /FAMILY goes with SIGN_IN=header/);
	await assert.rejects(configWith({ PORT: "80a" }), /PORT must be/);
	await assert.rejects(configWith({ TZ: "Europe/Pariss" }), /TZ must be/);
});

test("the environment is read in config.ts and nowhere else in the app", () => {
	const biome = JSON.parse(readFileSync(join(import.meta.dirname, "../biome.json"), "utf8"));
	assert.equal(biome.linter.rules.style.noProcessEnv, "error");
	assert.deepEqual(biome.overrides[0].includes, ["src/config.ts", "test/**", "scripts/**"]);
});
