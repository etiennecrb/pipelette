// What the commands share: they read their words, say what they do, and end with a status a script can read.

import { Refused } from "../bank/refused.ts";
import { DataInUse } from "../db/database.ts";
import { t } from "../i18n.ts";

export const say = (text = "") => process.stdout.write(`${text}\n`);

/** Runs a command, and says in one line what stopped it when it is something the person can mend. */
export async function command(run: () => Promise<boolean> | boolean): Promise<void> {
	try {
		process.exitCode = (await run()) ? 0 : 1;
	} catch (error) {
		if (error instanceof Refused) {
			process.stderr.write(`${t("en", error.text, error.values)}\n`);
		} else if (error instanceof DataInUse || error instanceof RangeError) {
			process.stderr.write(`${error.message}\n`);
		} else {
			throw error;
		}
		process.exitCode = 1;
	}
}
