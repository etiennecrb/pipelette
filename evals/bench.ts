// What the evals share: a limit on what a run spends, a few questions at a time, and scores with a bar to pass. Asking
// costs money and scoring does not, so the answers of a run are kept apart, to be scored again. A whole run that passes
// may be kept in `measured.json`, with the fingerprint of what the model was told: once that wording changes, a test
// says which eval is due (`test/evals.test.ts`).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { LimitReached, Spending } from "../src/bank/spending.ts";
import { say } from "../src/cli/terminal.ts";
import { Database } from "../src/db/database.ts";
import { gate } from "../src/generate/harness.ts";
import { type EvalName, told } from "./told.ts";

/** A time zone where the day has just begun: the app's limit is a day's, and a run must not get two. */
export function freshDay(): string {
	const hour = new Date().getUTCHours();
	return hour <= 12 ? `Etc/GMT+${hour}` : `Etc/GMT-${24 - hour}`;
}

/** Asked more at once, a provider answers late, or refuses. */
const AT_ONCE = 4;
/** What `work` makes of each of `items`, a few at a time. */
export function inTurn<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
	const turn = gate(AT_ONCE);
	return Promise.all(items.map((item) => turn(() => work(item))));
}

/** One run: what it may spend, as the app holds a family to its day's limit, and how its answers came. */
export class Run {
	readonly spending: Spending;
	/** How long each answer took, in milliseconds. */
	readonly waits: number[] = [];
	unread = 0;
	limited = false;

	constructor(limit: number, spending?: Spending) {
		this.spending = spending ?? new Spending(new Database(":memory:"), { timeZone: freshDay(), limit: () => limit });
	}

	/** What `ask` answers, or nothing when there is no answer to score, which it says. `timed`: somebody would wait for it. */
	async answer<T>(name: string, ask: () => Promise<T>, { timed = true } = {}): Promise<T | undefined> {
		const from = performance.now();
		try {
			const answer = await ask();
			if (timed) {
				this.waits.push(Math.round(performance.now() - from));
			}
			return answer;
		} catch (error) {
			if (error instanceof LimitReached) {
				this.limited = true;
			} else {
				this.unread++;
				say(`no answer    ${name}: ${(error as Error).message}`);
			}
			return undefined;
		}
	}
}

/** One thing that an eval counts. Its bar is the least share it must reach, or the most it may: without one it only tells. */
export type Score = { what: string; count: number; of: number; atLeast?: number; atMost?: number };
/** How many of `all` are so, as a score counts them. */
export const share = <T>(all: readonly T[], isSo: (one: T) => boolean) => ({
	count: all.filter(isSo).length,
	of: all.length,
});

/** Of nothing, there is no share, which passes no bar. */
export function passes({ count, of, atLeast, atMost }: Score): boolean {
	const share = count / of;
	return (atLeast === undefined || share >= atLeast) && (atMost === undefined || share <= atMost);
}

const inPercent = (share: number) => `${Math.round(share * 100)}%`;
function barOf({ atLeast, atMost }: Score): string {
	if (atLeast !== undefined) {
		return `at least ${inPercent(atLeast)}`;
	}
	return atMost === undefined ? "" : `at most ${inPercent(atMost)}`;
}

/** When a run was, what it cost in US dollars, all included, and what the model was told, as a fingerprint. */
type Went = { on: string; cost: number; told: string };
/** What `measured.json` keeps of an eval. */
export type Measured = Went & { model: string; scores: Record<string, string> };
/**
 * How a run went. `whole`: every case was to be asked, as often as the eval wants. What never came, `unread`, counts as
 * the app takes it, such as a picture nobody checked.
 */
export type Outcome = Went & { waits: number[]; unread: number; limited: boolean; whole: boolean };
/** The same, with all that it was answered. */
export type Answers<T> = Outcome & { answers: T };

const FILE = join(import.meta.dirname, "measured.json");
/** The last result kept of each eval. */
export const measured = (): Partial<Record<EvalName, Measured>> => JSON.parse(readFileSync(FILE, "utf8"));

export async function outcomeOf(name: EvalName, run: Run, whole: boolean): Promise<Outcome> {
	const { waits, unread, limited, spending } = run;
	const [on, cost] = [new Date().toISOString().slice(0, 10), Number(spending.today().toFixed(4))];
	return { on, cost, told: await told(name), waits, unread, limited, whole };
}

/** Where what `model` answered in `name` is kept, which git ignores. */
export const outOf = (name: string, model: string): string =>
	join(import.meta.dirname, "out", `${name}-${model.replaceAll(/[^\w.-]+/g, "-")}`);

/**
 * What `ask` is answered, kept in `out/`. `again` gives what the last run was answered instead, for nothing: once a case,
 * a pattern or a bar was put right, what the model said can be scored again.
 */
export async function answersOf<T>(
	name: EvalName,
	{ model, limit, whole, again }: { model: string; limit: number; whole: boolean; again: boolean },
	ask: (run: Run) => Promise<T>,
): Promise<Answers<T>> {
	const file = `${outOf(name, model)}.json`;
	if (again) {
		return JSON.parse(readFileSync(file, "utf8")) as Answers<T>;
	}
	const run = new Run(limit);
	const answers = await ask(run);
	const kept = { ...(await outcomeOf(name, run, whole)), answers };
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, JSON.stringify(kept, null, 2));
	return kept;
}

/** Within how long a `part` of the answers came. */
function within(waits: readonly number[], part: number): string {
	const sorted = [...waits].sort((a, b) => a - b);
	return `${((sorted[Math.floor(sorted.length * part)] ?? 0) / 1000).toFixed(1)} s`;
}

/** Says what a run came to, beside the last one kept, and keeps it when asked to. Gives whether it passed. */
export function settle(
	name: EvalName,
	{ on, cost, told, waits, unread, limited, whole }: Outcome,
	{ model, scores, keep }: { model: string; scores: readonly Score[]; keep: boolean },
): boolean {
	const last = measured()[name];
	const passed = !limited && scores.every(passes);
	const lineOf = (score: Score) => {
		const { what, count, of } = score;
		const notes = [barOf(score), last?.scores[what] && `${last.scores[what]} on ${last.on}`].filter(Boolean);
		const verdict = passes(score) ? "pass" : "FAIL";
		return `  ${barOf(score) === "" ? "    " : verdict}  ${what}: ${count} of ${of}${notes.length === 0 ? "" : ` (${notes.join("; ")})`}`;
	};
	const came = unread === 0 ? "every answer came" : `${unread} answers never came`;
	say(`${name}, ${model}, on ${on}:`);
	say(scores.map(lineOf).join("\n"));
	say(`        ${came}, half of them within ${within(waits, 0.5)}, 95 of 100 within ${within(waits, 0.95)}`);
	say(`        cost: $${cost.toFixed(4)}`);
	if (limited) {
		say("  STOPPED at its limit: not everything was asked");
	}
	if (keep && passed && whole) {
		const shares = Object.fromEntries(scores.map(({ what, count, of }) => [what, `${count} of ${of}`]));
		const kept: Measured = { on, model, scores: shares, cost, told };
		writeFileSync(FILE, `${JSON.stringify({ ...measured(), [name]: kept }, null, 2)}\n`);
		say("        kept in evals/measured.json");
	} else if (keep) {
		say(`  NOT KEPT: ${passed ? "only a part of the eval was asked" : "it does not pass"}`);
	}
	return passed;
}
