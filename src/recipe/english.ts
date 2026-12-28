// What a family types is in its language, and every model was measured in English. So a text they typed is translated
// once, before the first request that has it, and that English goes to the models from then on. The family still reads,
// and changes, its own words.

import type { Database } from "../db/database.ts";
import { onOneLine } from "../shared/language.ts";
import { fromWording } from "./wording.ts";

/** The English of `text`, or `undefined` when nobody has made it yet. */
function known(db: Database, text: string): string | undefined {
	const typed = onOneLine(text);
	return (
		db.get<{ english: string }>("SELECT english FROM translations WHERE typed = :typed", { typed })?.english ??
		fromWording(db, typed)
	);
}

/** `text` as a model is told it: in English, or as it was typed when it has no English. */
export const englishOf = (db: Database, text: string): string => known(db, text) ?? onOneLine(text);

/** Whether two texts describe the same, in whichever language each was typed. */
export const saysTheSame = (db: Database, one: string, other: string): boolean =>
	onOneLine(one) === onOneLine(other) || englishOf(db, one).toLowerCase() === englishOf(db, other).toLowerCase();

/** Those of `texts` that have no English yet, each once. */
export const notInEnglish = (db: Database, texts: readonly string[]): string[] =>
	[...new Set(texts.map(onOneLine))].filter((text) => text !== "" && known(db, text) === undefined);

/** Remembers the English of what a person typed. */
export function keepEnglish(db: Database, typed: string, english: string): void {
	db.run("INSERT INTO translations (typed, english) VALUES (:typed, :english) ON CONFLICT DO NOTHING", {
		typed: onOneLine(typed),
		english: onOneLine(english),
	});
}
