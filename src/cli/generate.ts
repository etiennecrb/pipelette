// `npm run generate -- <concept> [--n 4]`: the studio's Generate from the command line, on the same database and the
// same rules. Nothing enters the bank: a person approves in the studio.

import { parseArgs } from "node:util";
import { config } from "../config.ts";
import { Database, lockData } from "../db/database.ts";
import { batchOf, candidatesOf, costOf } from "../generate/batches.ts";
import { failed } from "../generate/checks.ts";
import { WANTED } from "../generate/harness.ts";
import { t } from "../i18n.ts";
import { currentRecipe, useStarterRecipe } from "../recipe/recipes.ts";
import { renewStyle } from "../recipe/style.ts";
import { services } from "../server/services.ts";
import { dollars } from "../shared/language.ts";
import { command, say } from "./terminal.ts";

const USAGE = `Usage: npm run generate -- <concept> [options]

  --n <count>       how many ideas, ${WANTED} unless you say, or 1 with --scene
  --scene <text>    the scene, in English or in French; the starter's or the writer's otherwise
  --nobody          with --scene: a place or an object, without the child
  --starter         choose the starter character when there is none yet`;

await command(async () => {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			n: { type: "string" },
			scene: { type: "string" },
			nobody: { type: "boolean", default: false },
			starter: { type: "boolean", default: false },
		},
	});
	const label = positionals.join(" ");
	if (label === "") {
		say(USAGE);
		return false;
	}
	const unlock = lockData(config.dataDir);
	const db = new Database(config.databasePath);
	try {
		// As the server does when it starts: the same word gives the same picture, whichever of them runs first.
		renewStyle(db);
		if (values.starter && currentRecipe(db) === undefined) {
			useStarterRecipe(db, config.ownerEmail);
		}
		const { harness, spending } = services(db, config.providers, config.timeZone);
		const ideas = values.scene === undefined ? harness.ideas : 1;
		const wanted = values.n === undefined ? ideas : Number(values.n);
		say(`"${label}": ${dollars(harness.highestCost(wanted), "en")} at most`);
		const id = harness.order({
			label,
			by: config.ownerEmail,
			wanted,
			scene: values.scene === undefined ? undefined : { text: values.scene, withCharacter: !values.nobody },
		});
		await harness.settled(id);
		const candidates = candidatesOf(db, id);
		for (const { id: number, round, state, checks, problem } of candidates) {
			const flags = checks === undefined ? [] : failed(checks).map((name) => `${name} (${checks[name].reason})`);
			const said = flags.length > 0 ? flags.join("; ") : "no flag";
			const text = problem === null ? said : t("en", problem);
			say(
				`  candidate ${number}, round ${round}: ${state}, ${checks === undefined && problem === null ? "not checked" : text}`,
			);
		}
		const batch = batchOf(db, id);
		if (batch?.state === "paused" && batch.problem !== null) {
			say(`Stopped: ${t("en", batch.problem, { limit: spending.limit })}`);
		}
		say(
			`Cost: ${dollars(costOf(candidates), "en")}; today ${dollars(spending.today(), "en")} in all. Decide in the studio.`,
		);
		return batch?.state === "done";
	} finally {
		db.close();
		unlock();
	}
});
