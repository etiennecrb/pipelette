// What someone said, from its recording: the live display hears phrases, and the studio what to add. The sound goes to the
// transcription and nowhere else: it is never kept, and what was said is in no log.

import { Refused } from "../bank/refused.ts";
import type { Spending } from "../bank/spending.ts";
import type { Provider, TranscriptionSetting } from "../config.ts";
import { ProviderFailed, type Send } from "../shared/request.ts";
import type { SpokenLanguage } from "../shared/speech/index.ts";
import { readRecording } from "./recording.ts";
import { highestCost, transcribe } from "./transcribe.ts";

export type Ear = {
	spending: Spending;
	transcription: Provider<TranscriptionSetting>;
	send?: Send | undefined;
};

/** What to expect: the language, the words it is likely to hold, and what the made-up provider hears whatever is said. */
export type Expected = { language: SpokenLanguage; vocabulary?: readonly string[]; made: () => string };

export async function hear(
	{ spending, transcription, send }: Ear,
	bytes: Uint8Array<ArrayBuffer>,
	{ language, vocabulary = [], made }: Expected,
): Promise<string> {
	const recording = readRecording(bytes);
	if (recording === undefined) {
		throw new Refused("recordingWrong");
	}
	if (transcription === undefined) {
		throw new Refused("transcriptionNone");
	}
	if (transcription === "fake") {
		return made();
	}
	try {
		const most = highestCost(transcription, recording);
		const { text } = await spending.pay("transcription", transcription.model, most, () =>
			transcribe(transcription, { recording, language, vocabulary }, send),
		);
		return text;
	} catch (error) {
		if (!(error instanceof ProviderFailed)) {
			throw error;
		}
		console.error("what was said was not transcribed", error.message);
		throw new Refused("hearFailed");
	}
}
