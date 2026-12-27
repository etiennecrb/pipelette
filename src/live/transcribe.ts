// Speech to text, through any OpenAI-compatible endpoint: the one provider the live display calls. The sound and the
// text only pass through: neither is written, and neither is logged.

import type { TranscriptionSetting } from "../config.ts";
import { askJson, isCount, ProviderFailed, type Send } from "../shared/request.ts";
import type { SpokenLanguage } from "../shared/speech/index.ts";
import type { Recording } from "./recording.ts";

const TIMEOUT_MS = 20_000;
/** The most words of the bank a request carries: an endpoint takes a short list. */
const VOCABULARY_MAX = 100;

export type Heard = {
	recording: Recording;
	language: SpokenLanguage;
	/** The bank's own words, for an endpoint that takes a hint. */
	vocabulary: readonly string[];
};

/** What was said, and its cost at the settings' price: by the seconds the provider counted, or the recording's own. */
export type Transcript = { text: string; cost: number };

/** The most `recording` may cost: a provider may count a little more than there is. */
export const highestCost = (setting: TranscriptionSetting, { seconds }: Recording): number =>
	(setting.pricePerMinute * (Math.ceil(seconds) + 1)) / 60;

export async function transcribe(
	setting: TranscriptionSetting,
	{ recording, language, vocabulary }: Heard,
	send?: Send,
): Promise<Transcript> {
	const form = () => {
		const data = new FormData();
		data.append("model", setting.model);
		data.append("language", language);
		data.append("file", new Blob([recording.bytes], { type: "audio/wav" }), "speech.wav");
		if (setting.vocabularyField !== undefined) {
			for (const word of vocabulary.slice(0, VOCABULARY_MAX)) {
				data.append(setting.vocabularyField, word);
			}
		}
		return data;
	};
	const answer = (await askJson({
		url: `${setting.baseUrl}/audio/transcriptions`,
		headers: setting.key === undefined ? {} : { Authorization: `Bearer ${setting.key}` },
		body: form,
		timeout: TIMEOUT_MS,
		// The moment passes while one waits: a busy provider is asked once more, and no longer.
		tries: 2,
		send,
	})) as { text?: unknown; duration?: unknown; usage?: { seconds?: unknown; prompt_audio_seconds?: unknown } } | null;
	if (typeof answer?.text !== "string") {
		throw new ProviderFailed(new URL(setting.baseUrl).host, "unreadable", "an answer without a text");
	}
	const { duration, usage } = answer;
	const seconds = [usage?.prompt_audio_seconds, usage?.seconds, duration].find(isCount) ?? recording.seconds;
	return { text: answer.text.trim(), cost: (seconds / 60) * setting.pricePerMinute };
}
