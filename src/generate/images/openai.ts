// Pictures by OpenAI's image API, and by the servers that copy it: a generation from text alone, an edit as soon as a
// reference picture goes with it.

import type { Bytes } from "../../bank/pictures.ts";
import type { ImagesSetting } from "../../config.ts";
import { askJson, ProviderFailed, type Send } from "../../shared/request.ts";
import type { ImageProvider, ImageRequest } from "./provider.ts";

const TIMEOUT_MS = 300_000;
const SIZE = "1024x1024";

export class OpenAIImages implements ImageProvider {
	readonly name = "openai";
	readonly model: string;
	readonly price: number;
	readonly page: { url: string; headers: Record<string, string> };
	readonly #setting: ImagesSetting;
	readonly #send: Send | undefined;

	constructor(setting: ImagesSetting, send?: Send) {
		this.model = setting.model;
		this.price = setting.pricePerImage;
		this.page = {
			url: `${setting.baseUrl}/models/${encodeURIComponent(setting.model)}`,
			headers: setting.key === undefined ? {} : { Authorization: `Bearer ${setting.key}` },
		};
		this.#setting = setting;
		this.#send = send;
	}

	async draw({ prompt, pictures }: ImageRequest): Promise<Bytes> {
		const { baseUrl, quality } = this.#setting;
		const fields: Record<string, string> = { model: this.model, prompt, size: SIZE, ...(quality ? { quality } : {}) };
		const edit = pictures.length > 0;
		const form = () => {
			const data = new FormData();
			for (const [name, value] of Object.entries(fields)) {
				data.append(name, value);
			}
			// OpenAI may keep an edit to go on from it later: each request here stands alone.
			if (new URL(baseUrl).host === "api.openai.com") {
				data.append("store", "false");
			}
			for (const [index, picture] of pictures.entries()) {
				const name = `picture-${index + 1}.${picture.type.slice("image/".length)}`;
				data.append(pictures.length > 1 ? "image[]" : "image", new Blob([picture.data], { type: picture.type }), name);
			}
			return data;
		};
		const answer = (await askJson({
			url: `${baseUrl}/images/${edit ? "edits" : "generations"}`,
			headers: { ...this.page.headers, ...(edit ? {} : { "Content-Type": "application/json" }) },
			body: edit ? form : () => JSON.stringify(fields),
			timeout: TIMEOUT_MS,
			send: this.#send,
		})) as { data?: { b64_json?: unknown }[] } | null;
		const data = answer?.data?.[0]?.b64_json;
		if (typeof data !== "string" || data === "") {
			throw new ProviderFailed(new URL(baseUrl).host, "blocked", "no picture");
		}
		return new Uint8Array(Buffer.from(data, "base64"));
	}
}
