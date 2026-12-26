// Imported before anything else by every test that loads the app, which then reads none of the settings of whoever
// runs it, such as a key it would use, and keeps its data in a folder made for that file's tests and removed after
// them. A test that needs a setting sets it, then imports the app with `await import`.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after } from "node:test";

// Every setting has its name in capitals in `config.ts`, the one module that reads them.
const config = readFileSync(join(import.meta.dirname, "../src/config.ts"), "utf8");
for (const [, name] of config.matchAll(/"([A-Z][A-Z_]+)"/g)) {
	delete process.env[name ?? ""];
}

const dir = mkdtempSync(join(tmpdir(), `pipelette-${basename(process.argv[1] ?? "", ".test.ts")}-`));
process.env.DATA_DIR = dir;
after(() => rmSync(dir, { recursive: true, force: true }));
