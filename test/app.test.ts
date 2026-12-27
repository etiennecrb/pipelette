// What holds for every request: the headers, who may write, and what one that fails gets.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/server/app.tsx";
import { fakeServices } from "./fixtures.ts";

const app = createApp(fakeServices());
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
	assert.match(await page.text(), /Il n’y a rien ici/);
	assert.equal(await (await app.request("/nowhere")).text(), "Not found");
});

test("a form larger than any the pages send is refused before it is read", async () => {
	const body = "x".repeat(65 * 1024);
	const answer = await app.request("/studio/settings", { method: "POST", headers: { "hx-request": "true" }, body });
	assert.equal(answer.status, 413);
});

test("an asset is kept for a year under its build id, and asked for again without it", async () => {
	const { assetVersion } = await import("../src/server/assets.ts");
	const kept = await app.request(`/icon.svg?v=${assetVersion()}`);
	assert.match(kept.headers.get("cache-control") ?? "", /immutable/);
	assert.equal((await app.request("/icon.svg")).headers.get("cache-control"), "no-cache");
	assert.equal((await app.request("/app/..%2f..%2fpackage.json")).status, 404);
});
