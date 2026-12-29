// Pictures by Google's Gemini API, through `generateContent`: one request with the text and the reference pictures, one
// answer with the picture, and nothing kept between two.

import type { ImagesSetting } from "../../config.ts";
import { askJson, isCount, ProviderFailed, type Send } from "../../shared/request.ts";
import type { Drawn, ImageProvider, ImageRequest } from "./provider.ts";

/** A picture takes under a minute; a busy day, longer. */
const TIMEOUT_MS = 180_000;

/**
 * The most tokens a request is read as, and the most the model thinks for one picture. Three pictures at most go with a
 * prompt, at about 1,100 tokens each: the portrait, the style's, and either a picture to draw again or a photo. The
 * longest prompt has fewer than 10,000 characters, about 2,500 tokens.
 */
const INPUT_MAX = 6_500;
const THOUGHTS_MAX = 4_000;

/** What a picture costs: its own price, then what the model read and thought when the settings say their prices. */
const costOf = (setting: ImagesSetting, input: number, thoughts: number) =>
	setting.pricePerImage +
	(input * (setting.pricePerMillionInput ?? 0) + thoughts * (setting.pricePerMillionOutput ?? 0)) / 1_000_000;

type Part = { thought?: boolean; inlineData?: { data?: unknown } };
type Answer = {
	candidates?: { finishReason?: unknown; content?: { parts?: Part[] } }[];
	promptFeedback?: { blockReason?: unknown };
	usageMetadata?: { promptTokenCount?: unknown; thoughtsTokenCount?: unknown };
};

/** Gemini's word for why it gave no picture, such as `IMAGE_SAFETY`. */
const reasonOf = (value: unknown) => (typeof value === "string" && /^[A-Z_]{1,60}$/.test(value) ? value : "no picture");

export class GeminiImages implements ImageProvider {
	readonly name = "gemini";
	readonly model: string;
	readonly highest: number;
	readonly takesStylePicture = true;
	readonly page: { url: string; headers: Record<string, string> };
	readonly #setting: ImagesSetting;
	readonly #send: Send | undefined;

	constructor(setting: ImagesSetting, send?: Send) {
		this.model = setting.model;
		this.highest = costOf(setting, INPUT_MAX, THOUGHTS_MAX);
		this.page = {
			url: `${setting.baseUrl}/models/${encodeURIComponent(setting.model)}`,
			headers: setting.key === undefined ? {} : { "x-goog-api-key": setting.key },
		};
		this.#setting = setting;
		this.#send = send;
	}

	async draw({ prompt, pictures }: ImageRequest): Promise<Drawn> {
		const { baseUrl } = this.#setting;
		const body = JSON.stringify({
			contents: [
				{
					role: "user",
					parts: [
						...pictures.map(({ type, data }) => ({
							inlineData: { mimeType: type, data: Buffer.from(data).toString("base64") },
						})),
						{ text: prompt },
					],
				},
			],
			generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1", imageSize: "1K" } },
		});
		const answer = (await askJson({
			url: `${this.page.url}:generateContent`,
			headers: { "Content-Type": "application/json", ...this.page.headers },
			body: () => body,
			timeout: TIMEOUT_MS,
			send: this.#send,
		})) as Answer | null;
		const candidate = answer?.candidates?.[0];
		// The model may think in pictures too: a part marked as a thought is not the answer.
		const data = candidate?.content?.parts?.find((part) => part.thought !== true && part.inlineData !== undefined)
			?.inlineData?.data;
		if (typeof data !== "string" || data === "") {
			const reason = reasonOf(answer?.promptFeedback?.blockReason ?? candidate?.finishReason);
			throw new ProviderFailed(new URL(baseUrl).host, "blocked", reason);
		}
		// A model that did not think leaves the count of its thoughts out.
		const { promptTokenCount: input, thoughtsTokenCount: thoughts = 0 } = answer?.usageMetadata ?? {};
		return {
			data: new Uint8Array(Buffer.from(data, "base64")),
			cost: isCount(input) && isCount(thoughts) ? costOf(this.#setting, input, thoughts) : undefined,
		};
	}
}
