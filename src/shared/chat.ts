// One question to a model that answers in JSON, through any OpenAI-compatible endpoint. Each request stands alone: a
// system message, one user message, no history.

import type { Picture } from "../bank/pictures.ts";
import type { ChatSetting } from "../config.ts";
import { askJson, isCount, ProviderFailed, type Send } from "./request.ts";

export type Question = {
	system: string;
	text: string;
	pictures?: readonly Picture[];
	/** The answer's shape, a JSON schema whose objects are closed, and its name. */
	schema: { name: string; schema: Record<string, unknown> };
	/** For a question someone waits on: how long an answer is worth waiting for, asked once, and the most it may write. */
	hurry?: { timeout: number; outputMax: number };
};

/** What a model answered, field by field, which nothing trusts yet. */
export type Fields = Record<string, unknown>;

/** The answer as the caller read it, and its cost when the endpoint counted its tokens. */
export type Answer<T> = { value: T; cost: number | undefined };

/** The most a model may write, its reasoning included: past it an answer is cut, and refused. */
const OUTPUT_MAX = 12_000;
/** The most tokens a picture is read as, by the models known to see. */
const PICTURE_TOKENS = 4_000;
const TIMEOUT_MS = 180_000;

const costOf = (setting: ChatSetting, input: number, output: number) =>
	(input * setting.pricePerMillionInput + output * setting.pricePerMillionOutput) / 1_000_000;

/** The most `question` may cost. A token is seldom under two characters. */
export function highestCost(setting: ChatSetting, question: Question): number {
	const characters = question.system.length + question.text.length + JSON.stringify(question.schema).length;
	return costOf(
		setting,
		characters / 2 + (question.pictures?.length ?? 0) * PICTURE_TOKENS,
		question.hurry?.outputMax ?? OUTPUT_MAX,
	);
}

type Body = {
	choices?: { finish_reason?: unknown; message?: { content?: unknown } }[];
	usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
};

/** A message's text: some models answer a text, and some a list of chunks, their reasoning first. */
function textOf(content: unknown): string {
	if (typeof content === "string") {
		return content;
	}
	const chunks = Array.isArray(content) ? (content as { type?: unknown; text?: unknown }[]) : [];
	return chunks.map(({ type, text }) => (type === "text" && typeof text === "string" ? text : "")).join("");
}

/** OpenAI's own models that reason refuse the name that everyone else still knows. */
const limitName = ({ baseUrl }: ChatSetting) =>
	new URL(baseUrl).host === "api.openai.com" ? "max_completion_tokens" : "max_tokens";

/** Asks `question`. `read` checks the answer, and gives `undefined` when it is not of the shape asked for. */
export async function ask<T>(
	setting: ChatSetting,
	question: Question,
	read: (fields: Fields) => T | undefined,
	send?: Send,
): Promise<Answer<T>> {
	const { system, text, pictures = [], schema, hurry } = question;
	const body = JSON.stringify({
		model: setting.model,
		messages: [
			{ role: "system", content: system },
			{
				role: "user",
				content:
					pictures.length === 0
						? text
						: [
								{ type: "text", text },
								...pictures.map(({ type, data }) => ({
									type: "image_url",
									image_url: { url: `data:${type};base64,${Buffer.from(data).toString("base64")}` },
								})),
							],
			},
		],
		response_format: { type: "json_schema", json_schema: { ...schema, strict: true } },
		[limitName(setting)]: hurry?.outputMax ?? OUTPUT_MAX,
		reasoning_effort: setting.reasoning,
	});
	const answer = (await askJson({
		url: `${setting.baseUrl}/chat/completions`,
		headers: {
			"Content-Type": "application/json",
			...(setting.key === undefined ? {} : { Authorization: `Bearer ${setting.key}` }),
		},
		body: () => body,
		timeout: hurry?.timeout ?? TIMEOUT_MS,
		tries: hurry && 1,
		send,
	})) as Body | null;
	const { prompt_tokens: input, completion_tokens: output } = answer?.usage ?? {};
	const cost = isCount(input) && isCount(output) ? costOf(setting, input, output) : undefined;
	let value: T | undefined;
	try {
		// Some servers wrap their JSON in a Markdown fence all the same.
		const content = textOf(answer?.choices?.[0]?.message?.content).replace(/^\s*```(?:json)?|```\s*$/g, "");
		const json: unknown = JSON.parse(content);
		value = typeof json === "object" && json !== null ? read(json as Fields) : undefined;
	} catch {
		// Not JSON: as unreadable as another shape.
	}
	if (value === undefined) {
		throw new Unreadable(new URL(setting.baseUrl).host, cost);
	}
	return { value, cost };
}

/** The model answered, and was paid, but not with what it was asked for. */
export class Unreadable extends ProviderFailed {
	override name = "Unreadable";
	readonly #cost: number | undefined;

	constructor(host: string, cost?: number) {
		super(host, "unreadable", "an answer that is not of the shape asked for");
		this.#cost = cost;
	}

	override get cost(): number | undefined {
		return this.#cost;
	}
}
