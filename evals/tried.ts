// The model an eval tries: the one of the settings, or the one its options name, at the prices they give.

import { parseArgs } from "node:util";
import { type ChatSetting, config } from "../src/config.ts";

export function tried(name: "MATCHER" | "REVIEWER"): { setting: ChatSetting; times: number } {
	const { values } = parseArgs({
		options: {
			model: { type: "string" },
			reasoning: { type: "string" },
			input: { type: "string" },
			output: { type: "string" },
			times: { type: "string", default: "3" },
		},
	});
	const setting = config.providers[name === "MATCHER" ? "matcher" : "reviewer"];
	if (setting === undefined || setting === "fake") {
		throw new Error(`set ${name} to a real model to run this eval`);
	}
	const { model = setting.model, reasoning = setting.reasoning, input, output, times } = values;
	return {
		setting: {
			...setting,
			model,
			reasoning,
			pricePerMillionInput: input === undefined ? setting.pricePerMillionInput : Number(input),
			pricePerMillionOutput: output === undefined ? setting.pricePerMillionOutput : Number(output),
		},
		times: Number(times),
	};
}
