// Pictograms from ARASAAC, for the abstract words where a conventional symbol beats a scene. A person searches and
// picks: the app comes with none, and never sends one to a model (`pictures.ts`). Only the word searched leaves.

import type { Send } from "../shared/request.ts";
import type { SpokenLanguage } from "../shared/speech/index.ts";
import type { Bytes } from "./pictures.ts";
import { Refused } from "./refused.ts";

/** What ARASAAC's licence, CC BY-NC-SA 4.0, asks to be shown with its pictograms. */
export const CREDIT = "Pictograms: Sergio Palao, ARASAAC, Government of Aragon, CC BY-NC-SA";

const API = "https://api.arasaac.org/v1";
const PICTURES = "https://static.arasaac.org/pictograms";
const TIMEOUT_MS = 15_000;
const FOUND_MAX = 24;
const PICTURE_MAX = 2 * 1024 * 1024;

export type Found = { id: number; label: string };

async function get(url: string, send: Send): Promise<Response> {
	let response: Response;
	try {
		response = await send(url, { redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
	} catch {
		throw new Refused("arasaacAway");
	}
	if (!response.ok && response.status !== 404) {
		await response.body?.cancel();
		throw new Refused("arasaacAway");
	}
	return response;
}

/** The pictograms ARASAAC finds for `text`, each with its first word in `language`. */
export async function searchPictograms(text: string, language: SpokenLanguage, send: Send = fetch): Promise<Found[]> {
	const response = await get(`${API}/pictograms/${language}/search/${encodeURIComponent(text)}`, send);
	const answer: unknown = response.ok ? await response.json().catch(() => undefined) : [];
	if (!Array.isArray(answer)) {
		return [];
	}
	return (answer as { _id?: unknown; keywords?: { keyword?: unknown }[] }[])
		.flatMap(({ _id: id, keywords }) => {
			const label = Array.isArray(keywords) ? keywords[0]?.keyword : undefined;
			return typeof id === "number" && Number.isSafeInteger(id) && typeof label === "string" ? [{ id, label }] : [];
		})
		.slice(0, FOUND_MAX);
}

/** Pictogram `id` as a picture, 500 pixels wide. */
export async function fetchPictogram(id: number, send: Send = fetch): Promise<Bytes> {
	const response = await get(`${PICTURES}/${id}/${id}_500.png`, send);
	if (!response.ok) {
		throw new Refused("gone");
	}
	const bytes = new Uint8Array(await response.arrayBuffer());
	if (bytes.length > PICTURE_MAX) {
		throw new Refused("notAPicture");
	}
	return bytes;
}
