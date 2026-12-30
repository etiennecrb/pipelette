// How much each card is shown to the child, so that the search of the live display starts with those a family uses most.
// It is one number for each, and no history: no list of when a card was shown, nor of what was said before.

import type { Database } from "../db/database.ts";
import type { Card } from "./bank.ts";

/** A use counts half as much after a week: what one shows changes with the days. */
const HALF_LIFE = 7 * 24 * 60 * 60 * 1000;

/**
 * Counts one more use of each of `cards`, which the child sees from `now` on. All the uses of a card, faded as they are,
 * count as much as a single one at some moment: that moment is what is kept. It is later than now for a card that is shown
 * often, and it orders the cards at any time, with nothing to count again.
 */
export function countUse(db: Database, cards: readonly Pick<Card, "conceptId">[], now: number = Date.now()): void {
	for (const { conceptId } of cards) {
		const before = db.get<{ at: number | null }>("SELECT used_at AS at FROM concepts WHERE id = :conceptId", {
			conceptId,
		});
		const left = 2 ** (((before?.at ?? Number.NEGATIVE_INFINITY) - now) / HALF_LIFE);
		const at = Math.round(now + HALF_LIFE * Math.log2(1 + left));
		db.run("UPDATE concepts SET used_at = :at WHERE id = :conceptId", { conceptId, at });
	}
}

/** Those of `cards` that are used, the most used first, up to `most` of them. */
export function mostUsed(db: Database, cards: readonly Card[], most: number): Card[] {
	const byConcept = new Map(cards.map((card) => [card.conceptId, card]));
	return db
		.all<{ id: number }>("SELECT id FROM concepts WHERE used_at IS NOT NULL ORDER BY used_at DESC")
		.flatMap(({ id }) => byConcept.get(id) ?? [])
		.slice(0, most);
}
