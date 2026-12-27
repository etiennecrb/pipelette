// `npm run backup -- <file>`: the whole installation in one file, taken while the app runs. To restore it, stop the
// app and put the file back in DATA_DIR as pipelette.sqlite.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "../config.ts";
import { backUp } from "../db/database.ts";
import { command, say } from "./terminal.ts";

await command(() => {
	const [target] = process.argv.slice(2);
	if (target === undefined) {
		throw new RangeError("Usage: npm run backup -- <file>");
	}
	const path = resolve(target);
	if (existsSync(path)) {
		throw new RangeError(`${path} is already there: give a new name`);
	}
	if (!existsSync(config.databasePath)) {
		throw new RangeError(`there is no database in ${config.dataDir} yet`);
	}
	backUp(config.databasePath, path);
	say(`Backed up to ${path}`);
	return true;
});
