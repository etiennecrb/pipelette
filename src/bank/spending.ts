// What the providers cost. Each request is written at its highest cost before it is sent, and corrected by its answer,
// so that no crash and no lost answer hides one. The family's daily limit is checked before each.

import type { Database } from "../db/database.ts";
import { ProviderFailed } from "../shared/request.ts";
import { Refused } from "./refused.ts";

export type Purpose = "picture" | "writer" | "reviewer" | "transcription" | "matcher";

/** The next request could take the day past the family's limit: it is not sent. */
export class LimitReached extends Refused {
	override name = "LimitReached";
}

export class Spending {
	readonly #db: Database;
	readonly #limit: () => number;
	readonly #timeZone: string;
	readonly #now: () => Date;

	constructor(
		db: Database,
		{ limit, timeZone, now = () => new Date() }: { limit: () => number; timeZone: string; now?: () => Date },
	) {
		this.#db = db;
		this.#limit = limit;
		this.#timeZone = timeZone;
		this.#now = now;
	}

	/** Today, `YYYY-MM-DD`, where the family lives. */
	#day(): string {
		return new Intl.DateTimeFormat("en-CA", { timeZone: this.#timeZone, dateStyle: "short" }).format(this.#now());
	}

	get limit(): number {
		return this.#limit();
	}

	/** What today's requests cost so far, those still out at their highest. */
	today(): number {
		const day = this.#day();
		return (
			this.#db.get<{ cost: number }>("SELECT total(cost) AS cost FROM requests WHERE day = :day", { day })?.cost ?? 0
		);
	}

	/** What each of the last days cost, the latest first. */
	days(count = 30): { day: string; cost: number }[] {
		return this.#db.all("SELECT day, total(cost) AS cost FROM requests GROUP BY day ORDER BY day DESC LIMIT :count", {
			count,
		});
	}

	/** Counts a request about to be sent, which costs `most` at the highest, and gives its id. Refuses it past the limit. */
	reserve(purpose: Purpose, model: string, most: number): number {
		return this.#db.transaction(() => {
			// A hair of tolerance: a sum of prices in floating point is not exact.
			if (this.today() + most > this.limit + 1e-9) {
				throw new LimitReached("limitReached", { limit: this.limit });
			}
			return this.#db.insert(
				"INSERT INTO requests (day, at, purpose, model, cost) VALUES (:day, :at, :purpose, :model, :most)",
				{ day: this.#day(), at: this.#now().toISOString(), purpose, model, most },
			);
		});
	}

	/** One request: counted at `most` before it goes, then at what it cost, or still at `most` when nobody knows. */
	async pay<T extends { cost?: number | undefined }>(
		purpose: Purpose,
		model: string,
		most: number,
		ask: () => Promise<T>,
	): Promise<T & { cost: number }> {
		const id = this.reserve(purpose, model, most);
		try {
			const answer = await ask();
			const cost = answer.cost ?? most;
			this.settle(id, cost);
			return { ...answer, cost };
		} catch (error) {
			if (error instanceof ProviderFailed && error.cost !== undefined) {
				this.settle(id, error.cost);
			}
			throw error;
		}
	}

	/** Corrects request `id` to what it cost: nothing when the provider refused it. */
	settle(id: number, cost: number): void {
		this.#db.run("UPDATE requests SET cost = :cost WHERE id = :id", { id, cost });
	}
}
