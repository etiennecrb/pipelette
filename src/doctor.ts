// `npm run doctor`: reads the settings, tries each provider that is set, and says in plain words what is missing or
// refused. It never prints a key, and spends nothing but a few tokens of the writer, the reviewer and the matcher.

import { say } from "./cli/terminal.ts";
import type { ChatSetting, ImagesSetting, Provider, TranscriptionSetting } from "./config.ts";
import { Database, DataInUse, lockData } from "./db/database.ts";
import { FakeImages } from "./generate/images/fake.ts";
import { imageProvider } from "./generate/images/provider.ts";
import { ChatReviewer } from "./generate/reviewer.ts";
import { silence } from "./live/recording.ts";
import { transcribe } from "./live/transcribe.ts";
import { ask } from "./shared/chat.ts";
import { type Failure, failureOf, ProviderFailed, type Send } from "./shared/request.ts";

/** What is wrong with a provider, in words that say what to do, or `undefined` when it answers. */
type Finding = string | undefined;

const WHY: Record<Failure, string> = {
	key: "it refused the key. Check that the key is right, that its project has this API turned on and may use this model, and that billing is on",
	credit: "the account has no credit for this model. Turn billing on, or add credit",
	refused: "it refused the request. Check the model's name, and the address",
	busy: "it is too busy. Try again later",
	unknown: "it did not answer. Check the address, and that this machine may reach it",
	unreadable: "it answered, but not as an OpenAI-compatible server does",
	blocked: "it answered, but declined",
};

/** Asks for a model's own page, which costs nothing. */
async function askForModel(url: string, headers: Record<string, string>, send: Send): Promise<void> {
	const { host } = new URL(url);
	let response: Response;
	try {
		response = await send(url, { headers, redirect: "error", signal: AbortSignal.timeout(20_000) });
	} catch (error) {
		throw new ProviderFailed(host, "unknown", (error as Error).name);
	}
	const { status } = response;
	if (!response.ok) {
		const text = await response.text().catch(() => "");
		throw new ProviderFailed(host, failureOf(status, text), `HTTP ${status}`, status);
	}
	await response.body?.cancel();
}

async function tryImages(setting: ImagesSetting, send: Send): Promise<void> {
	const page = imageProvider(setting, send)?.page;
	if (page !== undefined) {
		await askForModel(page.url, page.headers, send);
	}
}

async function tryTranscription(setting: TranscriptionSetting, send: Send): Promise<void> {
	await transcribe(setting, { recording: silence(1), language: "fr", vocabulary: ["piscine"] }, send);
}

async function tryChat(setting: ChatSetting, send: Send): Promise<void> {
	const properties = { ready: { type: "boolean" } };
	const schema = { type: "object", additionalProperties: false, required: ["ready"], properties };
	const question = { system: "Answer in JSON.", text: "Are you ready?", schema: { name: "ready", schema } };
	await ask(setting, question, (fields) => fields, send);
}

async function tryReviewer(setting: ChatSetting, send: Send): Promise<void> {
	const { data } = await new FakeImages().draw({ prompt: "", pictures: [] });
	const picture = { type: "image/png" as const, data };
	const scene = "The child stands, seen from the front.";
	await new ChatReviewer(setting, send).review({
		picture,
		reference: undefined,
		label: "debout",
		kind: "action",
		scene,
		written: scene,
		clothes: undefined,
		guard: undefined,
		language: "fr",
	});
}

/** A look at the model is free, and says nothing of the account behind the key. */
const BILLING = " Whether billing is on shows with the first picture.";

/** What the daily limit misses when IMAGES says only what the picture itself costs. */
const UNCOUNTED =
	' Gemini also bills what it reads and thinks, which is not counted: set "pricePerMillionInput" and "pricePerMillionOutput" too.';

/** What to know of IMAGES beside whether it answers. */
const noteOf = (images: Provider<ImagesSetting>) =>
	typeof images === "object" && images.provider === "gemini" && images.pricePerMillionInput === undefined
		? BILLING + UNCOUNTED
		: BILLING;

/** Tries one provider, and says how it went. Gives whether nothing is wrong. */
async function examine<T extends { baseUrl: string; model: string }>(
	name: string,
	setting: Provider<T>,
	without: string,
	attempt: (setting: T, send: Send) => Promise<void>,
	send: Send,
	note = "",
): Promise<boolean> {
	if (setting === undefined) {
		say(`-  ${name} is not set: ${without}.`);
		return true;
	}
	if (setting === "fake") {
		say(`-  ${name} is a fake: what it gives is made up, to try the app.`);
		return true;
	}
	const at = `${setting.model} at ${new URL(setting.baseUrl).host}`;
	let finding: Finding;
	try {
		await attempt(setting, send);
	} catch (error) {
		if (!(error instanceof ProviderFailed)) {
			throw error;
		}
		finding = `${WHY[error.failure]} (${error.message})`;
	}
	say(finding === undefined ? `ok ${name}: ${at} answers.${note}` : `X  ${name}: ${at} does not work: ${finding}.`);
	return finding === undefined;
}

export async function doctor(send: Send = fetch): Promise<boolean> {
	let settings: typeof import("./config.ts");
	try {
		// Read here, and not as this file loads: a setting that is wrong is the first thing to say.
		settings = await import("./config.ts");
	} catch (error) {
		say(`X  The settings: ${(error as Error).message}.`);
		return false;
	}
	const { config } = settings;
	const { images, writer, reviewer, transcription, matcher } = config.providers;
	const signIn = {
		local: "local: every request is the owner's, and only this machine reaches the app",
		access: "through Cloudflare Access",
		header: "through your proxy's header",
	}[config.signIn.mode];
	say(`ok The settings can be read. Sign-in is ${signIn}. The owner is ${config.ownerEmail}.`);
	try {
		const unlock = lockData(config.dataDir);
		try {
			const db = new Database(config.databasePath);
			say(`ok The database in ${config.dataDir} is at version ${db.version}.`);
			db.close();
		} finally {
			unlock();
		}
	} catch (error) {
		if (!(error instanceof DataInUse)) {
			say(`X  The database in ${config.dataDir}: ${(error as Error).message}.`);
			return false;
		}
		say(`ok The app is running on ${config.dataDir}.`);
	}
	const results = [
		await examine("IMAGES", images, "you upload pictures, and none is generated", tryImages, send, noteOf(images)),
		await examine("WRITER", writer, "you write each scene yourself", tryChat, send),
		await examine("REVIEWER", reviewer, "pictures come without flags", tryReviewer, send),
		await examine("TRANSCRIPTION", transcription, "the live display has no microphone", tryTranscription, send),
		await examine("MATCHER", matcher, "a card shows for its own words only", tryChat, send),
	];
	return results.every(Boolean);
}
