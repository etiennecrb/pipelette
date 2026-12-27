// What the studio works with, built once from the settings: the providers, or their fakes, and the harness on them.

import { readSettings } from "../bank/settings.ts";
import { Spending } from "../bank/spending.ts";
import type { Providers } from "../config.ts";
import type { Database } from "../db/database.ts";
import { ChatAssistant, FakeAssistant } from "../generate/assistant.ts";
import { Harness } from "../generate/harness.ts";
import { imageProvider } from "../generate/images/provider.ts";
import { ChatReviewer, FakeReviewer } from "../generate/reviewer.ts";
import { ChatWriter, FakeWriter } from "../generate/writer.ts";
import type { Send } from "../shared/request.ts";

export type Services = { db: Database; spending: Spending; harness: Harness; providers: Providers };

export function services(db: Database, providers: Providers, timeZone: string, send?: Send): Services {
	const { images, writer, reviewer } = providers;
	const spending = new Spending(db, { timeZone, limit: () => readSettings(db).dailyLimit });
	const harness = new Harness({
		db,
		spending,
		language: () => readSettings(db).spokenLanguage,
		images: imageProvider(images, send),
		writer: writer === "fake" ? new FakeWriter() : writer && new ChatWriter(writer, send),
		reviewer: reviewer === "fake" ? new FakeReviewer() : reviewer && new ChatReviewer(reviewer, send),
		// The writer's model: both are text, asked for now and then.
		assistant: writer === "fake" ? new FakeAssistant() : writer && new ChatAssistant(writer, send),
	});
	return { db, spending, harness, providers };
}
