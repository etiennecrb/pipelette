// What holds for every request: the headers, who may write, and what one that fails gets.
import "./instance.ts";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { changeSettings } from "../src/bank/settings.ts";
import { createApp } from "../src/server/app.tsx";
import { assetVersion, hashOf, PUBLIC_DIR } from "../src/server/assets.ts";
import { fakeServices } from "./fixtures.ts";

const services = fakeServices();
const app = createApp(services);
const HTML = { accept: "text/html" };

test("the health check answers, and every page forbids another site's scripts and any inline one", async () => {
	assert.equal(await (await app.request("/healthz")).text(), "ok");
	const page = await app.request("/nowhere", { headers: HTML });
	const policy = page.headers.get("content-security-policy") ?? "";
	assert.match(policy, /script-src 'self';/);
	assert.match(policy, /style-src 'self';/);
	assert.doesNotMatch(policy, /unsafe/);
	assert.doesNotMatch(await page.text(), /<style|<script(?![^>]*src=)| style=| on\w+=/);
});

test("a write without the app's own header is refused, as another site's would be", async () => {
	assert.equal((await app.request("/studio/settings", { method: "POST" })).status, 400);
	assert.equal(
		(await app.request("/live/hear", { method: "POST", headers: { origin: "https://evil.example" } })).status,
		400,
	);
});

test("a page that is not there says so in the reader's language, and a script gets a plain answer", async () => {
	const page = await app.request("/nowhere", { headers: { ...HTML, "accept-language": "fr" } });
	assert.equal(page.status, 404);
	assert.match(await page.text(), /Page introuvable/);
	assert.equal(await (await app.request("/nowhere")).text(), "Not found");
});

test("a form larger than any the pages send is refused before it is read", async () => {
	const body = "x".repeat(65 * 1024);
	const answer = await app.request("/studio/settings", { method: "POST", headers: { "hx-request": "true" }, body });
	assert.equal(answer.status, 413);
});

test("the form of a person or of a place may have a picture, and what is beside it may not", async () => {
	const sent = async (path: string, size: number) => {
		const body = new FormData();
		body.set("drawing", new Blob(["x".repeat(size)]));
		return (await app.request(path, { method: "POST", headers: { "hx-request": "true" }, body })).status;
	};
	for (const path of ["/studio/places/new", "/studio/family/adults/new", "/studio/family/siblings/1"]) {
		assert.notEqual(await sent(path, 65 * 1024), 413, path);
	}
	for (const path of ["/studio/places/1/remove", "/studio/family/child", "/studio/drafts/1/choose"]) {
		assert.equal(await sent(path, 65 * 1024), 413, path);
	}
	assert.equal(await sent("/studio/places/new", 13 * 1024 * 1024), 413, "nor any size");
});

test("an asset is kept for a year under its build id, and asked for again without it", async () => {
	const kept = await app.request(`/icon.svg?v=${assetVersion()}`);
	assert.match(kept.headers.get("cache-control") ?? "", /immutable/);
	assert.equal((await app.request("/icon.svg")).headers.get("cache-control"), "no-cache");
	assert.equal((await app.request("/app/..%2f..%2fpackage.json")).status, 404);
});

test("a file that changes has a new address, an icon too: a phone keeps the old one for a year", (t) => {
	const copy = mkdtempSync(join(tmpdir(), "pipelette-public-"));
	t.after(() => rmSync(copy, { recursive: true }));
	cpSync(PUBLIC_DIR, copy, { recursive: true });
	const builds = new Set([hashOf(copy)]);
	assert.ok(builds.has(hashOf(PUBLIC_DIR)));
	for (const file of ["app/live.js", "icon.svg", "icons/whole-180.png"]) {
		appendFileSync(join(copy, file), "\n");
		builds.add(hashOf(copy));
	}
	assert.equal(builds.size, 4);
});

type Manifest = {
	name: string;
	start_url: string;
	scope: string;
	display: string;
	icons: { src: string; purpose: string }[];
	shortcuts: { url: string }[];
};
/** What a phone reads as it installs the app from the page at `path`. */
async function manifestFrom(path: string): Promise<Manifest> {
	const page = await (await app.request(path, { headers: HTML })).text();
	const [, icon = ""] = page.match(/<link rel="apple-touch-icon" href="([^"]+)"/) ?? [];
	assert.equal((await app.request(icon)).headers.get("content-type"), "image/png", path);
	const [, href = ""] = page.match(/<link rel="manifest" href="([^"]+)" crossorigin="use-credentials"/) ?? [];
	const answer = await app.request(href, { headers: { "accept-language": "fr" } });
	assert.match(answer.headers.get("content-type") ?? "", /^application\/manifest\+json/, path);
	return (await answer.json()) as Manifest;
}

test("a phone can install the app, under the name the family gave it and with icons that are there", async () => {
	changeSettings(services.db, { appName: "Pipelette de la maison" });
	const manifest = await manifestFrom("/studio/settings");
	assert.equal(manifest.name, "Pipelette de la maison");
	assert.equal(manifest.display, "standalone");
	assert.deepEqual(new Set(manifest.icons.map(({ purpose }) => purpose)), new Set(["any", "maskable"]));
	for (const path of [...manifest.shortcuts.map(({ url }) => url), ...manifest.icons.map(({ src }) => src)]) {
		assert.ok([200, 302].includes((await app.request(path, { headers: HTML })).status), path);
	}
});

test("an icon opens on the half of the app it was added from, and no page of the app is out of its scope", async () => {
	for (const [path, start, other] of [
		["/studio/settings", "/studio", "/live"],
		["/live", "/live", "/studio"],
	] as const) {
		const { start_url, scope, shortcuts } = await manifestFrom(path);
		assert.deepEqual([start_url, scope], [start, "/"]);
		const urls = shortcuts.map(({ url }) => url);
		assert.deepEqual([urls.includes(start), urls.includes(other)], [false, true], path);
	}
	const elsewhere = await app.request("/manifest.webmanifest?start=https://example.org/");
	assert.equal(((await elsewhere.json()) as Manifest).start_url, "/studio");
});

test("every page starts with what keeps an iPhone from blurring its top, there before any script", async () => {
	for (const path of ["/studio/settings", "/studio/start", "/live", "/nothing-here"]) {
		const page = await (await app.request(path, { headers: HTML })).text();
		assert.match(page, /<body class="\w+"><div class="top-edge" aria-hidden="true"><\/div>/, path);
	}
});
