import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/server/app.tsx";

test("the health check answers, and every page forbids another site's scripts and any inline one", async () => {
	const app = createApp();
	assert.equal(await (await app.request("/healthz")).text(), "ok");
	const page = await app.request("/");
	assert.equal(page.status, 200);
	const policy = page.headers.get("content-security-policy") ?? "";
	assert.match(policy, /script-src 'self';/);
	assert.match(policy, /style-src 'self';/);
	assert.doesNotMatch(policy, /unsafe/);
});
