// What draws the pictures. The rest of the app knows this interface alone, never which provider is behind it.

import type { Bytes, Picture } from "../../bank/pictures.ts";
import type { ImagesSetting, Provider } from "../../config.ts";
import type { Send } from "../../shared/request.ts";
import { FakeImages } from "./fake.ts";
import { GeminiImages } from "./gemini.ts";
import { OpenAIImages } from "./openai.ts";

/** One request, whole: its text, and the pictures it speaks of, in the order it names them. */
export type ImageRequest = { prompt: string; pictures: readonly Picture[] };

/** A picture, and its cost when the provider counted what it used. */
export type Drawn = { data: Bytes; cost?: number | undefined };

export type ImageProvider = {
	/** The provider's name and the exact model, kept with each picture. */
	readonly name: string;
	readonly model: string;
	/** The most one picture may cost, in US dollars. */
	readonly highest: number;
	/**
	 * Whether it is known to take several pictures. Only then do those of the family and of the place go with a request, and
	 * a page of the app's own book for the style.
	 */
	readonly takesSeveral: boolean;
	/** The model's own page: what the doctor asks for, since it costs nothing. The fake has none. */
	readonly page?: { url: string; headers: Record<string, string> };
	/** One square picture, or a `ProviderFailed`. */
	draw(request: ImageRequest): Promise<Drawn>;
};

const PROVIDERS = { gemini: GeminiImages, openai: OpenAIImages };

/** The provider the settings name, its fake, or none. */
export function imageProvider(setting: Provider<ImagesSetting>, send?: Send): ImageProvider | undefined {
	if (setting === undefined) {
		return undefined;
	}
	return setting === "fake" ? new FakeImages() : new PROVIDERS[setting.provider](setting, send);
}
