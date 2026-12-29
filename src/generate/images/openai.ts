// Pictures by OpenAI's image API, and by the servers that copy it: a generation from text alone, an edit as soon as a
// reference picture goes with it.

import type { ImagesSetting } from "../../config.ts";
import { askJson, ProviderFailed, type Send } from "../../shared/request.ts";
import type { Drawn, ImageProvider, ImageRequest } from "./provider.ts";

const TIMEOUT_MS = 300_000;
const SIZE = "1024x1024";

/**
 * Who is known to take several pictures, and one for a scene with nobody. A server that copies the API may only draw
 * from text, or change one picture.
 */
const TAKE_SEVERAL = ["api.openai.com", "api.meta.ai"];

export class OpenAIImages implements ImageProvider {
	readonly name = "openai";
	readonly model: string;
	readonly highest: number;
	readonly takesStylePicture: boolean;
	readonly page: { url: string; headers: Record<string, string> };
	readonly #setting: ImagesSetting;
	readonly #send: Send | undefined;

	constructor(setting: ImagesSetting, send?: Send) {
		this.model = setting.model;
		this.highest = setting.pricePerImage;
		this.takesStylePicture = TAKE_SEVERAL.includes(new URL(setting.baseUrl).host);
		this.page = {
			url: `${setting.baseUrl}/models/${encodeURIComponent(setting.model)}`,
			headers: setting.key === undefined ? {} : { Authorization: `Bearer ${setting.key}` },
		};
		this.#setting = setting;
		this.#send = send;
	}

	async draw({ prompt, pictures }: ImageRequest): Promise<Drawn> {
		const { baseUrl, quality } = this.#setting;
		const fields: Record<string, string> = { model: this.model, prompt, size: SIZE, ...(quality ? { quality } : {}) };
		const { host } = new URL(baseUrl);
		const edit = pictures.length > 0;
		// Meta refuses `image[]`, and stores what comes as a form's file: its pictures go in the JSON, in the same order.
		const asForm = edit && host !== "api.meta.ai";
		const json = () => {
			const images = pictures.map(({ type, data }) => ({
				image_url: `data:${type};base64,${Buffer.from(data).toString("base64")}`,
			}));
			return JSON.stringify(edit ? { ...fields, images } : fields);
		};
		const form = () => {
			const data = new FormData();
			for (const [name, value] of Object.entries(fields)) {
				data.append(name, value);
			}
			// OpenAI may keep an edit to go on from it later: each request here stands alone.
			if (host === "api.openai.com") {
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
			headers: { ...this.page.headers, ...(asForm ? {} : { "Content-Type": "application/json" }) },
			body: asForm ? form : json,
			timeout: TIMEOUT_MS,
			send: this.#send,
		})) as { data?: { b64_json?: unknown }[] } | null;
		const data = answer?.data?.[0]?.b64_json;
		if (typeof data !== "string" || data === "") {
			throw new ProviderFailed(host, "blocked", "no picture");
		}
		return { data: new Uint8Array(Buffer.from(data, "base64")) };
	}
}
