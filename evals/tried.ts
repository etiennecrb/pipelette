// The model an eval tries: the one of the settings, or the one its options name, at the prices they give. And how it is
// tried: how often, on which cases, for how much at most, and whether the result is kept.

import { parseArgs } from "node:util";
import { type ChatSetting, config } from "../src/config.ts";
import type { EvalName } from "./told.ts";

/** The options that every eval takes. */
export const HOW = {
	times: { type: "string" },
	limit: { type: "string" },
	only: { type: "string" },
	keep: { type: "boolean", default: false },
} as const;
/** How often an eval asks each case, and the most it may cost, unless the options say otherwise. */
type Usual = { times: number; limit: number };
type How = Usual & {
	/** The names of what is asked, when it is not all of it. */
	only?: string[];
	/** Whether the result is the one to compare with from now on. */
	keep: boolean;
};

export function howOf(
	{ times, limit, only, keep }: { times?: string; limit?: string; only?: string; keep: boolean },
	usual: Usual,
): How {
	const how = { times: Number(times ?? usual.times), limit: Number(limit ?? usual.limit) };
	if (!Number.isInteger(how.times) || how.times < 1 || !(how.limit >= 0)) {
		throw new RangeError("--times is a whole number, at least 1, and --limit an amount in US dollars");
	}
	return { ...how, only: only?.split(",").map((name) => name.trim()), keep };
}

export type Tried = How & {
	setting: ChatSetting;
	/** The model as a result names it: how much it reasons changes what it finds. */
	model: string;
	/** What is asked: the cases whose name has one of `only`, or all of them. */
	has: (name: string) => boolean;
	/** Whether the answers of the last run are scored again, and nothing is asked. */
	again: boolean;
	/** Whether all of the eval is run, and not a part of it. */
	whole: boolean;
};

export function tried(name: Exclude<EvalName, "pictures">, usual: Usual): Tried {
	const { values } = parseArgs({
		options: {
			...HOW,
			model: { type: "string" },
			reasoning: { type: "string" },
			input: { type: "string" },
			output: { type: "string" },
			again: { type: "boolean", default: false },
		},
	});
	const known = config.providers[name];
	if (known === undefined || known === "fake") {
		throw new RangeError(`set ${name.toUpperCase()} to a real model to run this eval`);
	}
	const { model = known.model, reasoning = known.reasoning, input, output, again } = values;
	const how = howOf(values, usual);
	const { only, times } = how;
	return {
		...how,
		setting: {
			...known,
			model,
			reasoning,
			pricePerMillionInput: input === undefined ? known.pricePerMillionInput : Number(input),
			pricePerMillionOutput: output === undefined ? known.pricePerMillionOutput : Number(output),
		},
		model: reasoning === undefined ? model : `${model}, reasoning ${reasoning}`,
		has: (one) => only === undefined || only.some((part) => one.includes(part)),
		again,
		whole: only === undefined && times >= usual.times,
	};
}
