import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const script = join(import.meta.dirname, "../scripts/commit-msg.mjs");

/** The exit code the commit check gives `message`. */
function check(message: string): number | null {
	const dir = mkdtempSync(join(tmpdir(), "pipelette-commit-"));
	const file = join(dir, "message");
	writeFileSync(file, message);
	const { status } = spawnSync(process.execPath, [script, file]);
	rmSync(dir, { recursive: true });
	return status;
}

test("a commit message has a known type, a known scope or none, and a summary in lower case", () => {
	assert.equal(check("feat(live): show two frames for d'abord and après\n\nWhy.\n"), 0);
	assert.equal(check("chore: pin the actions\n"), 0);
	assert.equal(check("chore: Bump playwright from 1.66.0 to 1.66.1\n"), 0, "as Dependabot writes it");
	assert.equal(check("feat(chat): add a chat box\n"), 1);
	assert.equal(check("Added things\n"), 1);
	assert.equal(check("fix(bank): Keep the picture.\n"), 1);
	assert.equal(check("fix(bank): keep the picture\nno blank line\n"), 1);
});
