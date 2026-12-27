// Who a request is from: Cloudflare Access's signed token, checked against the team's keys; the header a trusted proxy
// names them in, from its own address only; or, locally, the owner, and a person of their own on `<name>.localhost`. A
// request that names nobody is refused, but the health check, and someone outside the family is told so.
import "./instance.ts";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { BlockList } from "node:net";
import { test } from "node:test";
import { Jwt } from "hono/utils/jwt";
import type { HonoJsonWebKey } from "hono/utils/jwt/jws";
import { createApp } from "../src/server/app.tsx";
import type { Context } from "../src/server/http.ts";
import { accessIdentity, headerIdentity, localIdentity } from "../src/server/identity.ts";
import { fakeServices } from "./fixtures.ts";

const ACCESS = { team: "family", aud: "aud-tag" };
const ISSUER = "https://family.cloudflareaccess.com";

/** A signing key as Access has one: its private half signs, its public half is in the team's certs. */
async function keyPair(kid: string): Promise<{ sign: HonoJsonWebKey; certs: HonoJsonWebKey }> {
	const pair = await webcrypto.subtle.generateKey(
		{ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
		true,
		["sign", "verify"],
	);
	const sign = (await webcrypto.subtle.exportKey("jwk", pair.privateKey)) as HonoJsonWebKey;
	const certs = (await webcrypto.subtle.exportKey("jwk", pair.publicKey)) as HonoJsonWebKey;
	return { sign: { ...sign, kid, alg: "RS256" }, certs: { ...certs, kid, alg: "RS256", use: "sig" } };
}

const now = () => Math.floor(Date.now() / 1000);

/** What Access sends for a person who signed in, with `changes` to its claims. */
function claims(changes: Record<string, unknown> = {}) {
	return {
		aud: [ACCESS.aud],
		email: "Parent@Example.org",
		iss: ISSUER,
		iat: now(),
		nbf: now(),
		exp: now() + 86_400,
		type: "app",
		...changes,
	};
}

function request(token?: string): Request {
	return new Request("https://pictures.example.org/", {
		headers: token === undefined ? {} : { "cf-access-jwt-assertion": token },
	});
}

test("a token Access signed names its person, by address; anything else names nobody", async () => {
	const key = await keyPair("one");
	const other = await keyPair("other");
	const fetched: string[] = [];
	let clock = Date.now();
	const identify = accessIdentity(ACCESS, {
		fetchKeys: async (url) => {
			fetched.push(url);
			return Response.json({ keys: [key.certs] });
		},
		now: () => clock,
	});
	assert.equal(await identify(request(await Jwt.sign(claims(), key.sign))), "parent@example.org");
	assert.deepEqual(fetched, [`${ISSUER}/cdn-cgi/access/certs`], "the team's keys");
	const capital = accessIdentity(
		{ ...ACCESS, team: "Family" },
		{ fetchKeys: async () => Response.json({ keys: [key.certs] }) },
	);
	assert.equal(
		await capital(request(await Jwt.sign(claims(), key.sign))),
		"parent@example.org",
		"a team is a host's name, the same however ACCESS_TEAM writes it",
	);

	assert.equal(await identify(request()), undefined, "no token");
	assert.equal(await identify(request("not a token")), undefined);
	assert.equal(await identify(request(await Jwt.sign(claims({ aud: ["another-app"] }), key.sign))), undefined);
	assert.equal(
		await identify(request(await Jwt.sign(claims({ iss: "https://evil.cloudflareaccess.com" }), key.sign))),
		undefined,
	);
	assert.equal(await identify(request(await Jwt.sign(claims({ exp: now() - 10 }), key.sign))), undefined, "expired");
	assert.equal(await identify(request(await Jwt.sign(claims({ nbf: now() + 600 }), key.sign))), undefined, "not yet");
	// A service token names a client, not a person.
	const service = claims({ email: undefined, common_name: "abc.access", sub: "" });
	assert.equal(await identify(request(await Jwt.sign(service, key.sign))), undefined);
	// Signed by a key the team does not have: refused, and the keys are fetched again, but at most once a minute, so a
	// forged key costs little.
	assert.equal(await identify(request(await Jwt.sign(claims(), other.sign))), undefined);
	assert.equal(fetched.length, 1, "not again right after a fetch");
	clock += 61_000;
	assert.equal(await identify(request(await Jwt.sign(claims(), other.sign))), undefined);
	assert.equal(fetched.length, 2, "an unknown key fetches the keys again");
	assert.equal(await identify(request(await Jwt.sign(claims(), other.sign))), undefined);
	assert.equal(fetched.length, 2, "but not at every request");
	// The keys are fetched again after an hour, whatever the tokens.
	clock += 60 * 60 * 1000;
	assert.equal(await identify(request(await Jwt.sign(claims(), key.sign))), "parent@example.org");
	assert.equal(fetched.length, 3);
	// A clock a little behind Access's still takes a token issued just now.
	assert.equal(await identify(request(await Jwt.sign(claims({ nbf: now() + 30 }), key.sign))), "parent@example.org");
	// A token must say when it expires, and expires by the same clock.
	assert.equal(await identify(request(await Jwt.sign(claims({ exp: undefined }), key.sign))), undefined, "no expiry");
	const hour = await Jwt.sign(claims({ exp: Math.floor(clock / 1000) + 3600 }), key.sign);
	assert.equal(await identify(request(hour)), "parent@example.org");
	clock += 2 * 60 * 60 * 1000;
	assert.equal(await identify(request(hour)), undefined, "expired by the clock it is given");
});

test("after a failed fetch of the keys, the next waits a little rather than holding up every request", async () => {
	const key = await keyPair("one");
	let clock = Date.now();
	let fetches = 0;
	let up = false;
	const identify = accessIdentity(ACCESS, {
		fetchKeys: async () => {
			fetches++;
			return up ? Response.json({ keys: [key.certs] }) : new Response("down", { status: 503 });
		},
		now: () => clock,
	});
	const token = await Jwt.sign(claims(), key.sign);
	assert.equal(await identify(request(token)), undefined);
	assert.equal(await identify(request(token)), undefined);
	assert.equal(fetches, 1, "one try, not one per request");
	up = true;
	clock += 11_000;
	assert.equal(await identify(request(token)), "parent@example.org");
	assert.equal(fetches, 2);
});

test("until Access's keys can be fetched, every request is refused", async () => {
	const key = await keyPair("one");
	const identify = accessIdentity(ACCESS, { fetchKeys: async () => new Response("down", { status: 503 }) });
	assert.equal(await identify(request(await Jwt.sign(claims(), key.sign))), undefined);
});

test("without Access, every request is the owner's, but on a host that names a local person", async () => {
	const identify = localIdentity("me@localhost");
	assert.equal(await identify(new Request("http://127.0.0.1:8080/")), "me@localhost");
	assert.equal(await identify(new Request("http://localhost:8080/")), "me@localhost");
	assert.equal(await identify(new Request("http://parent.localhost:8080/studio")), "parent@localhost");
	assert.equal(await identify(new Request("http://a.b.localhost/")), "me@localhost");
	assert.equal(await identify(new Request("http://[::1]:8080/")), "me@localhost");
});

test("without Access, a website whose name was pointed at this machine is nobody", async () => {
	const identify = localIdentity("me@localhost");
	for (const host of ["evil.example:8080", "localhost.evil.example", "127.0.0.1.evil.example", "192.168.1.2"]) {
		assert.equal(await identify(new Request(`http://${host}/studio`)), undefined, host);
	}
});

test("a request that names nobody is refused before any route, but the health check", async () => {
	const app = createApp(fakeServices(), { identify: async () => undefined });
	assert.equal((await app.fetch(new Request("http://localhost/"))).status, 403);
	assert.equal((await app.fetch(new Request("http://localhost/studio/new"))).status, 403);
	assert.equal((await app.fetch(new Request("http://localhost/app/studio.js"))).status, 403);
	const health = await app.fetch(new Request("http://localhost/healthz"));
	assert.equal(health.status, 200);
	assert.equal(await health.text(), "ok");
});

/** The proxy's addresses: the loopback, and a private range. */
function trusted(): BlockList {
	const list = new BlockList();
	list.addAddress("127.0.0.1", "ipv4");
	list.addAddress("::1", "ipv6");
	list.addSubnet("10.0.0.0", 8, "ipv4");
	return list;
}

const HEADER_SIGN_IN = {
	header: "Remote-Email",
	trustedProxies: trusted(),
	family: new Set(["first@example.org", "second@example.org"]),
};
const OWNER = "owner@example.org";

/** A request a proxy sent on, naming `email` in `Remote-Email`, with `headers` beside it. */
function proxied(email?: string, headers: Record<string, string> = {}): Request {
	return new Request("https://pictures.example.org/", {
		headers: email === undefined ? headers : { "remote-email": email, ...headers },
	});
}

test("behind a proxy, the header names its person only on a connection from the proxy's own address", async () => {
	const identify = headerIdentity(HEADER_SIGN_IN, OWNER);
	assert.equal(await identify(proxied("first@example.org"), "127.0.0.1"), "first@example.org");
	assert.equal(await identify(proxied("first@example.org"), "10.1.2.3"), "first@example.org", "in a range");
	assert.equal(await identify(proxied("first@example.org"), "::1"), "first@example.org");
	assert.equal(await identify(proxied("first@example.org"), "::ffff:10.0.0.1"), "first@example.org", "IPv4 as IPv6");
	assert.equal(await identify(proxied("first@example.org"), "::ffff:127.0.0.1"), "first@example.org");
	assert.equal(await identify(proxied("first@example.org"), "192.168.1.20"), undefined, "another address");
	assert.equal(await identify(proxied("first@example.org"), "::ffff:192.168.1.20"), undefined);
	assert.equal(await identify(proxied("first@example.org"), undefined), undefined, "no address known");
	assert.equal(await identify(proxied("first@example.org"), "not an address"), undefined);
	const forwarded = proxied("first@example.org", { "x-forwarded-for": "127.0.0.1", "x-real-ip": "127.0.0.1" });
	assert.equal(await identify(forwarded, "192.168.1.20"), undefined, "a header never makes a peer trusted");
});

test("behind a proxy, a header that is missing, empty or not an email address names nobody", async () => {
	const identify = headerIdentity(HEADER_SIGN_IN, OWNER);
	assert.equal(await identify(proxied(), "127.0.0.1"), undefined);
	for (const value of [
		"",
		" ",
		"first",
		"first@example.org, second@example.org",
		"a@b@example.org",
		"(first)@example.org",
	]) {
		assert.equal(await identify(proxied(value), "127.0.0.1"), undefined, value);
	}
	// Another header's name for the same person counts for nothing.
	const other = proxied(undefined, { "x-forwarded-email": "first@example.org" });
	assert.equal(await identify(other, "127.0.0.1"), undefined);
});

test("behind a proxy, two people in the family sign in as themselves, and the owner without being listed", async () => {
	const identify = headerIdentity(HEADER_SIGN_IN, OWNER);
	assert.equal(await identify(proxied(" First@Example.org "), "127.0.0.1"), "first@example.org", "in lower case");
	assert.equal(await identify(proxied("second@example.org"), "127.0.0.1"), "second@example.org");
	assert.equal(await identify(proxied("Owner@Example.org"), "127.0.0.1"), OWNER);
	assert.deepEqual(await identify(proxied("Stranger@Example.org"), "127.0.0.1"), { outsider: "stranger@example.org" });
});

/** A request as Node's server hands it to the app: with the address its connection came from. */
function fetchFrom(
	app: ReturnType<typeof createApp>,
	peer: string,
	path: string,
	headers: Record<string, string> = {},
) {
	return app.fetch(new Request(`http://localhost${path}`, { headers }), {
		incoming: { socket: { remoteAddress: peer } },
	});
}

test("through the app, the proxy's header signs a person in, a stranger is told they are not in the family, and an unknown address is refused", async () => {
	const seen: string[] = [];
	const app = createApp(fakeServices(), { identify: headerIdentity(HEADER_SIGN_IN, OWNER) });
	const whoami = (c: Context) => {
		seen.push(c.get("person"));
		return c.text(c.get("person"));
	};
	app.get("/whoami", whoami);
	// A route whose path looks like one of the app's files.
	app.get("/icon-whoami", whoami);
	assert.equal(
		await (await fetchFrom(app, "127.0.0.1", "/whoami", { "Remote-Email": "first@example.org" })).text(),
		"first@example.org",
	);
	assert.equal(
		await (await fetchFrom(app, "::ffff:10.0.0.7", "/whoami", { "Remote-Email": "second@example.org" })).text(),
		"second@example.org",
	);
	assert.equal(await (await fetchFrom(app, "127.0.0.1", "/whoami", { "Remote-Email": OWNER })).text(), OWNER);
	assert.deepEqual(seen, ["first@example.org", "second@example.org", OWNER]);

	const stranger = await fetchFrom(app, "127.0.0.1", "/whoami", {
		"Remote-Email": "stranger@example.org",
		"Accept-Language": "fr",
		Accept: "text/html,application/xhtml+xml",
	});
	assert.equal(stranger.status, 403);
	assert.match(stranger.headers.get("content-type") ?? "", /text\/html/);
	assert.equal(stranger.headers.get("cache-control"), "no-store");
	const page = await stranger.text();
	assert.match(page, /Tu ne fais pas partie de cette famille/);
	assert.match(page, /stranger@example\.org/);
	assert.doesNotMatch(page, /href="\/"/, "no way home, which is refused too");
	const asStranger = (path: string, headers: Record<string, string> = {}) =>
		fetchFrom(app, "127.0.0.1", path, { "Remote-Email": "stranger@example.org", ...headers });
	// Anything but a page they open gets the plain refusal: htmx's requests, a script's, the manifest.
	for (const [path, headers] of [
		["/", {}],
		["/studio/new", { Accept: "text/html", "HX-Request": "true" }],
		["/live/cards", { Accept: "text/event-stream" }],
		["/manifest.webmanifest", { Accept: "application/manifest+json" }],
	] as const) {
		const refused = await asStranger(path, headers);
		assert.equal(refused.status, 403, path);
		assert.equal(await refused.text(), "Forbidden", path);
	}
	// The page's own look, which is no secret, and nothing else: not a route, nor a file that is not there.
	assert.equal((await asStranger("/icon.svg")).status, 200);
	assert.equal((await asStranger("/icon-whoami")).status, 403);
	assert.equal((await asStranger("/app/nope.js")).status, 404);

	const elsewhere = await fetchFrom(app, "192.168.1.20", "/whoami", {
		"Remote-Email": "first@example.org",
		"X-Forwarded-For": "127.0.0.1",
	});
	assert.equal(elsewhere.status, 403);
	assert.equal(await elsewhere.text(), "Forbidden");
	assert.equal(await (await fetchFrom(app, "127.0.0.1", "/whoami")).text(), "Forbidden", "no header");
	assert.equal(await (await fetchFrom(app, "127.0.0.1", "/whoami", { "Remote-Email": "first" })).text(), "Forbidden");
	assert.equal(
		(await app.fetch(new Request("http://localhost/whoami", { headers: { "Remote-Email": OWNER } }))).status,
		403,
		"no connection known",
	);
	assert.equal((await fetchFrom(app, "192.168.1.20", "/healthz")).status, 200, "the health check stays open");
	assert.deepEqual(seen.length, 3);
});
