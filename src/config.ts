// The configuration: every setting read from the environment, here alone, once, as the process starts. One that is
// wrong stops the start with its name, and no error quotes what could be a key. What belongs to the family, such as
// the character or the spending limit, is not here: it is in the database (`bank/settings.ts`).

import { BlockList, isIP } from "node:net";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const env = process.env;

/** The app's own folder: this file sits one level below it, in `src/` or in `dist/`. */
export const appDir = fileURLToPath(new URL("..", import.meta.url));

/** A variable as set: trimmed, and unset when empty. */
function setting(name: string): string | undefined {
	return env[name]?.trim() || undefined;
}

/** PORT as a number; 0 lets the system pick a free port. A typo stops the start instead of becoming NaN. */
function portOf(value: string | undefined): number {
	if (value === undefined) {
		return 8080;
	}
	const port = Number(value);
	if (!/^\d+$/.test(value) || port > 65_535) {
		throw new Error(`PORT must be a whole number from 0 to 65535, got "${value}"`);
	}
	return port;
}

/**
 * TZ as an IANA time zone, the family's: Europe/Paris unless set. A misspelt one stops the start, rather than the
 * day's spending limit starting at a wrong hour.
 */
function timeZoneOf(value: string | undefined): string {
	const zone = value?.trim() || "Europe/Paris";
	try {
		new Intl.DateTimeFormat("en", { timeZone: zone });
	} catch {
		throw new Error(`TZ must be an IANA time zone such as Europe/Paris, got "${value}"`);
	}
	return zone;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** The address ranges only a private network reaches: loopback, private, link-local, shared and unique local. */
const PRIVATE_RANGES = new BlockList();
for (const [network, prefix, type] of [
	["10.0.0.0", 8, "ipv4"],
	["100.64.0.0", 10, "ipv4"],
	["127.0.0.0", 8, "ipv4"],
	["169.254.0.0", 16, "ipv4"],
	["172.16.0.0", 12, "ipv4"],
	["192.168.0.0", 16, "ipv4"],
	["::1", 128, "ipv6"],
	["fc00::", 7, "ipv6"],
	["fe80::", 10, "ipv6"],
] as const) {
	PRIVATE_RANGES.addSubnet(network, prefix, type);
}

/**
 * Whether `hostname`, as a URL has it, is a loopback or private host: an address of PRIVATE_RANGES, or a name with no
 * dot, such as a Docker service's, or under a suffix only a private network answers.
 */
function isPrivateHost(hostname: string): boolean {
	const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
	const family = isIP(host);
	if (family !== 0) {
		return PRIVATE_RANGES.check(host, family === 4 ? "ipv4" : "ipv6");
	}
	return !host.includes(".") || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host);
}

/**
 * The base address of a service the app calls, without its trailing slash: an absolute https URL, or http to a loopback
 * or private host, such as a speech server beside the app in Docker. `label` names the setting in its errors,
 * which quote the address only once it is known to hold no user name, password or query, where a secret could be, and
 * `secret` says where the secret goes instead.
 */
function baseUrlOf(label: string, value: string, example: string, secret: string): string {
	const url = URL.canParse(value) ? new URL(value) : undefined;
	if (url === undefined || !(url.protocol === "https:" || url.protocol === "http:")) {
		throw new Error(`${label} must be an absolute https URL, such as ${example}`);
	}
	if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") {
		throw new Error(`${label} must have no user name, password, query or fragment: ${secret}`);
	}
	if (url.protocol === "http:" && !isPrivateHost(url.hostname)) {
		// The host alone: a secret could have been pasted in the path.
		throw new Error(`${label} must be https, or http only to a loopback or private host, got http to "${url.host}"`);
	}
	return url.href.replace(/\/+$/, "");
}

/** What every provider has: where it is, its model, and its key when it takes one. */
type Endpoint = { baseUrl: string; model: string; key?: string };

/**
 * IMAGES: what draws the pictures (`generate/images/`), at its price per picture, in US dollars. Gemini bills what it
 * reads and thinks on top, at the prices per million tokens: both are set, or neither and they are not counted.
 */
export type ImagesSetting = Endpoint & {
	provider: "gemini" | "openai";
	pricePerImage: number;
	pricePerMillionInput?: number;
	pricePerMillionOutput?: number;
	quality?: string;
};

/** WRITER, REVIEWER and MATCHER: a model of text, or one that sees pictures too, at its prices per million tokens. */
export type ChatSetting = Endpoint & {
	pricePerMillionInput: number;
	pricePerMillionOutput: number;
	/** Sent as `reasoning_effort` when set: each model has its own levels. */
	reasoning?: string;
};

/** TRANSCRIPTION: speech to text, at its price per audio minute. */
export type TranscriptionSetting = Endpoint & {
	pricePerMinute: number;
	/** The form field that takes the bank's words, one entry each, such as Mistral's `context_bias`. */
	vocabularyField?: string;
};

/** A provider as set, its fake, or `undefined` when there is none: the app then works without it. */
export type Provider<T> = T | "fake" | undefined;

type FieldKind = "text" | "price" | "optional" | "optionalPrice";
type Shape = Record<string, FieldKind>;

const ENDPOINT: Shape = { baseUrl: "text", model: "text", keyVariable: "optional" };
const CHAT: Shape = {
	...ENDPOINT,
	pricePerMillionInput: "price",
	pricePerMillionOutput: "price",
	reasoning: "optional",
};
const TRANSCRIPTION: Shape = { ...ENDPOINT, pricePerMinute: "price", vocabularyField: "optional" };
const IMAGES: Shape = {
	...ENDPOINT,
	baseUrl: "optional",
	provider: "text",
	pricePerImage: "price",
	pricePerMillionInput: "optionalPrice",
	pricePerMillionOutput: "optionalPrice",
	quality: "optional",
};

/** Where each picture provider answers, unless IMAGES has a "baseUrl". */
const IMAGE_BASE_URLS = {
	gemini: "https://generativelanguage.googleapis.com/v1beta",
	openai: "https://api.openai.com/v1",
} as const;

/** The fields `shape` says in `parsed`, the object setting `name` holds: each there and of its kind, and no other. */
function fieldsOf(name: string, parsed: Record<string, unknown>, shape: Shape): Record<string, unknown> {
	const keys = Object.keys(shape);
	if (Object.keys(parsed).some((key) => !keys.includes(key))) {
		// Not quoted: a key could have been pasted there.
		throw new Error(`${name} has a field that is none of ${keys.join(", ")}`);
	}
	const fields: Record<string, unknown> = {};
	for (const [key, kind] of Object.entries(shape)) {
		const field = Object.hasOwn(parsed, key) ? parsed[key] : undefined;
		if (kind.startsWith("optional") && field === undefined) {
			continue;
		}
		if (kind === "price" || kind === "optionalPrice") {
			if (!(typeof field === "number" && Number.isFinite(field) && field >= 0)) {
				throw new Error(`${name} "${key}" must be a price in US dollars, a number at least 0`);
			}
			fields[key] = field;
			continue;
		}
		if (typeof field !== "string" || field.trim() === "") {
			throw new Error(`${name} "${key}" must be a text${kind === "optional" ? ", or left out" : ""}`);
		}
		fields[key] = field.trim();
	}
	return fields;
}

/** The provider's key, from the variable that `name`'s "keyVariable" names. */
function keyOf(name: string, variable: string): string {
	// In capitals, as a variable's name is written and no provider's key is: a key pasted here is never quoted.
	if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(variable)) {
		throw new Error(
			`${name} "keyVariable" must be the name of the variable that holds the key, in capitals, such as MISTRAL_API_KEY`,
		);
	}
	const key = setting(variable);
	if (key === undefined) {
		throw new Error(`${name} "keyVariable" names ${variable}, which is not set: set it to the provider's key`);
	}
	return key;
}

/** Setting `name` as JSON of `shape`, its key read from the variable its `keyVariable` names. */
function endpointOf(name: string, value: string, shape: Shape, baseUrls: Record<string, string> = {}) {
	let parsed: unknown;
	try {
		parsed = JSON.parse(value);
	} catch {
		// JSON.parse's own message quotes the text, which may hold a key.
		throw new Error(`${name} must be JSON on one line`);
	}
	if (!isObject(parsed)) {
		throw new Error(`${name} must be a JSON object of ${Object.keys(shape).join(", ")}`);
	}
	const { keyVariable, ...fields } = fieldsOf(name, parsed, shape);
	const base = fields.baseUrl ?? baseUrls[String(fields.provider)];
	if (typeof base !== "string") {
		throw new Error(`${name} "provider" must be ${Object.keys(baseUrls).join(" or ")}`);
	}
	const baseUrl = baseUrlOf(
		`${name} "baseUrl"`,
		base,
		"https://api.mistral.ai/v1",
		'the key goes in the variable "keyVariable" names',
	);
	return { ...fields, baseUrl, ...(typeof keyVariable === "string" ? { key: keyOf(name, keyVariable) } : {}) };
}

/** Setting `name`: `undefined` when unset, and `fake` for the one that stands in, as in the tests. */
function providerOf<T>(name: string, shape: Shape, baseUrls?: Record<string, string>): Provider<T> {
	const value = setting(name);
	if (value === undefined || value === "fake") {
		return value;
	}
	return endpointOf(name, value, shape, baseUrls) as T;
}

/** The providers as set. */
export type Providers = {
	images: Provider<ImagesSetting>;
	writer: Provider<ChatSetting>;
	reviewer: Provider<ChatSetting>;
	transcription: Provider<TranscriptionSetting>;
	matcher: Provider<ChatSetting>;
};

/**
 * The providers. A local instance that sets none of them starts on the fakes, so that all of the app can be tried
 * without a key. Behind a sign-in, one that is not set is left out instead: a family is never shown made-up pictures.
 */
function providersOf(local: boolean): Providers {
	const images = providerOf<ImagesSetting>("IMAGES", IMAGES, IMAGE_BASE_URLS);
	if (typeof images === "object" && !Object.hasOwn(IMAGE_BASE_URLS, images.provider)) {
		throw new Error('IMAGES "provider" must be gemini or openai');
	}
	if (typeof images === "object") {
		const { provider, pricePerMillionInput: input, pricePerMillionOutput: output } = images;
		if ((input === undefined) !== (output === undefined)) {
			throw new Error('IMAGES "pricePerMillionInput" and "pricePerMillionOutput" go together: set both, or neither');
		}
		if (input !== undefined && provider !== "gemini") {
			throw new Error('IMAGES "pricePerMillionInput" and "pricePerMillionOutput" go with the provider gemini only');
		}
	}
	const providers: Providers = {
		images,
		writer: providerOf<ChatSetting>("WRITER", CHAT),
		reviewer: providerOf<ChatSetting>("REVIEWER", CHAT),
		transcription: providerOf<TranscriptionSetting>("TRANSCRIPTION", TRANSCRIPTION),
		matcher: providerOf<ChatSetting>("MATCHER", CHAT),
	};
	if (local && Object.values(providers).every((provider) => provider === undefined)) {
		return { images: "fake", writer: "fake", reviewer: "fake", transcription: "fake", matcher: "fake" };
	}
	return providers;
}

/** Whether `value` is an email address: one line of printable ASCII with one `@` and no parentheses. */
export function isEmailAddress(value: string): boolean {
	return /^[^@()]+@[^@()]+$/.test(value) && /^[\x21-\x7e]+$/.test(value);
}

/** The variables each sign-in takes, and no other. */
const SIGN_IN_VARIABLES = {
	access: ["ACCESS_TEAM", "ACCESS_AUD"],
	header: ["IDENTITY_HEADER", "TRUSTED_PROXIES", "FAMILY"],
} as const;

/** How the app tells people apart (`server/identity.ts`). */
type SignIn =
	| { mode: "local" }
	| { mode: "access"; team: string; aud: string }
	| { mode: "header"; header: string; trustedProxies: BlockList; family: ReadonlySet<string> };

/** SIGN_IN=access: the team and the application that Cloudflare Access's tokens are checked against. */
function accessSignIn(): SignIn {
	const team = setting("ACCESS_TEAM");
	const aud = setting("ACCESS_AUD");
	if (team === undefined || aud === undefined) {
		throw new Error("SIGN_IN=access needs ACCESS_TEAM and ACCESS_AUD, the team's name and the application's AUD tag");
	}
	if (!/^[a-z0-9-]+$/i.test(team)) {
		throw new Error(`ACCESS_TEAM is the team's name, the start of <team>.cloudflareaccess.com, got "${team}"`);
	}
	return { mode: "access", team, aud };
}

/** SIGN_IN=header: the header the proxy in front names the person in, where it connects from, and who is let in. */
function headerSignIn(): SignIn {
	const header = setting("IDENTITY_HEADER");
	const proxies = setting("TRUSTED_PROXIES");
	if (header === undefined || proxies === undefined) {
		throw new Error(
			"SIGN_IN=header needs IDENTITY_HEADER, the header the proxy names the person in, and TRUSTED_PROXIES, the addresses it connects from",
		);
	}
	// A header's name, as HTTP has it (a token).
	if (!/^[!#$%&'*+.^_`|~0-9a-z-]+$/i.test(header)) {
		throw new Error(`IDENTITY_HEADER must be a header's name, such as Remote-Email, got "${header}"`);
	}
	return { mode: "header", header, trustedProxies: proxiesOf(proxies), family: familyOf(setting("FAMILY")) };
}

/**
 * SIGN_IN, how each request names its person: `access`, Cloudflare Access's signed token, with its team, the start of
 * `<team>.cloudflareaccess.com`, and its Application Audience (AUD) tag; `header`, the header a proxy in front names
 * them in, believed only from the addresses it connects from, and only for the owner and the FAMILY listed; unset, a
 * local instance, where every request is the owner's. Another mode's variable beside it stops the start, Access's
 * without SIGN_IN too: it is never guessed, and never falls back to every request being the owner's.
 */
function signInOf(mode: string | undefined): SignIn {
	if (mode !== undefined && mode !== "access" && mode !== "header") {
		throw new Error(`SIGN_IN must be access or header, or unset for a local instance, got "${mode}"`);
	}
	for (const [other, names] of Object.entries(SIGN_IN_VARIABLES)) {
		const stray = other === mode ? undefined : names.find((name) => setting(name) !== undefined);
		if (stray !== undefined) {
			throw new Error(
				mode === undefined
					? `${stray} goes with SIGN_IN=${other}: set SIGN_IN=${other} to use it`
					: `${stray} goes with SIGN_IN=${other}, not SIGN_IN=${mode}`,
			);
		}
	}
	if (mode === undefined) {
		return { mode: "local" };
	}
	return mode === "access" ? accessSignIn() : headerSignIn();
}

/** TRUSTED_PROXIES: addresses and CIDR ranges, IPv4 or IPv6, comma-separated. One that is not stops the start. */
function proxiesOf(value: string): BlockList {
	const list = new BlockList();
	for (const entry of value.split(",").map((part) => part.trim())) {
		const [address = "", prefix, ...rest] = entry.split("/");
		const family = isIP(address);
		const bits = family === 4 ? 32 : 128;
		if (
			family === 0 ||
			rest.length > 0 ||
			(prefix !== undefined && !(/^\d{1,3}$/.test(prefix) && Number(prefix) <= bits))
		) {
			throw new Error(
				`TRUSTED_PROXIES must be addresses or CIDR ranges, comma-separated, such as 127.0.0.1,10.0.0.0/8, got "${entry}"`,
			);
		}
		// A range of every address would believe the header from anyone.
		if (prefix !== undefined && Number(prefix) === 0) {
			throw new Error(`TRUSTED_PROXIES must name the proxy's addresses, not every address, got "${entry}"`);
		}
		const type = family === 4 ? "ipv4" : "ipv6";
		if (prefix === undefined) {
			list.addAddress(address, type);
		} else {
			list.addSubnet(address, Number(prefix), type);
		}
	}
	return list;
}

/** FAMILY: the addresses let in beside the owner, comma-separated, in lower case. One that is not stops the start. */
function familyOf(value: string | undefined): ReadonlySet<string> {
	const family = new Set<string>();
	for (const entry of value?.split(",") ?? []) {
		const address = entry.trim().toLowerCase();
		if (!isEmailAddress(address)) {
			throw new Error(`FAMILY must be email addresses, comma-separated, got "${entry.trim()}"`);
		}
		family.add(address);
	}
	return family;
}

/** The owner's address, who alone changes the settings and the recipe. With a sign-in it must be one the sign-in gives. */
function ownerOf(value: string | undefined, required: boolean): string {
	if (value === undefined) {
		if (required) {
			throw new Error("OWNER_EMAIL must name the owner's address, as the sign-in gives it, when SIGN_IN is set");
		}
		return "me@localhost";
	}
	if (!isEmailAddress(value)) {
		throw new Error(`OWNER_EMAIL must be an email address, got "${value}"`);
	}
	return value.toLowerCase();
}

const host = setting("HOST") ?? "127.0.0.1";
const signIn = signInOf(setting("SIGN_IN"));
// Without a sign-in every request is the owner's, so whoever reached the port would be the owner.
if (signIn.mode === "local" && !["127.0.0.1", "::1", "localhost"].includes(host)) {
	throw new Error(`HOST must be 127.0.0.1 without SIGN_IN, since every request is then the owner's, got "${host}"`);
}

/** Where an instance keeps its database: the app's own `data/` unless set. */
const dataDir = resolve(setting("DATA_DIR") ?? join(appDir, "data"));

export const config = {
	port: portOf(setting("PORT")),
	/** The interface to listen on: loopback unless HOST says otherwise, which takes a SIGN_IN. */
	host,
	dataDir,
	databasePath: join(dataDir, "pipelette.sqlite"),
	/** The time zone of the day the spending limit counts. */
	timeZone: timeZoneOf(setting("TZ")),
	providers: providersOf(signIn.mode === "local"),
	/** How each request names its person: Cloudflare Access's token, a trusted proxy's header, or, locally, the owner. */
	signIn,
	ownerEmail: ownerOf(setting("OWNER_EMAIL"), signIn.mode !== "local"),
} as const;
