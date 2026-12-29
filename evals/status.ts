// What the evals last said, and which one is due, for nothing: `npm run evals`. An eval is due once the words its model
// is told have changed since the last result kept.

import { command, say } from "../src/cli/terminal.ts";
import { dollars } from "../src/shared/language.ts";
import { measured } from "./bench.ts";
import { EVALS, type EvalName, told } from "./told.ts";

/** The command that keeps a new result. */
export const commandOf = (name: EvalName): string => `npm run evals:${name} -- --keep`;

if (import.meta.main) {
	await command(async () => {
		const kept = measured();
		for (const name of EVALS) {
			const last = kept[name];
			const due = last?.told !== (await told(name));
			say(`${name}: ${last === undefined ? "never kept" : `${last.model}, on ${last.on}`}`);
			for (const [what, count] of Object.entries(last?.scores ?? {})) {
				say(`  ${what}: ${count}`);
			}
			const cost = last === undefined ? "" : `, about ${dollars(last.cost, "en")}`;
			say(due ? `  DUE: ${commandOf(name)}${cost}` : "  nothing its model is told has changed since");
		}
		return true;
	});
}
