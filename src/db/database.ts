// The database: one SQLite file that holds all an installation owns, pictures included, so that a backup is one file.
// One process writes it at a time, held to it by a lock beside it (`lockData`).

import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import { MIGRATIONS } from "./migrations.ts";

type Values = Record<string, SQLInputValue>;

export class Database {
	readonly #sqlite: DatabaseSync;
	/**
	 * What was read once, by its text: preparing a statement takes longer than running it, and a page runs the same few
	 * many times. One that writes is not kept: it would hold on to the last picture it wrote.
	 */
	readonly #reads = new Map<string, StatementSync>();
	#depth = 0;

	/** Opens the file at `path`, made if it is not there, and brings it to `version`, the latest unless a test says. */
	constructor(path: string, version: number = MIGRATIONS.length) {
		if (path !== ":memory:") {
			mkdirSync(dirname(path), { recursive: true });
		}
		this.#sqlite = new DatabaseSync(path, { timeout: 10_000 });
		// The rollback journal, not a WAL: when the app is stopped, the one file is all there is to copy or to put back.
		// What is deleted, such as a family's photo, is overwritten.
		this.#sqlite.exec(
			"PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;",
		);
		try {
			this.#migrate(version);
		} catch (error) {
			this.#sqlite.close();
			throw error;
		}
	}

	/** The number of migrations the database has had. */
	get version(): number {
		return this.get<{ user_version: number }>("PRAGMA user_version")?.user_version ?? 0;
	}

	#migrate(version: number): void {
		const from = this.version;
		if (from > MIGRATIONS.length) {
			throw new Error(
				`the database is at version ${from} and this Pipelette knows ${MIGRATIONS.length}: run a newer one`,
			);
		}
		for (const [index, sql] of MIGRATIONS.entries()) {
			if (index >= from && index < version) {
				this.transaction(() => this.#sqlite.exec(`${sql}; PRAGMA user_version = ${index + 1};`));
			}
		}
	}

	#read(sql: string): StatementSync {
		const statement = this.#reads.get(sql) ?? this.#sqlite.prepare(sql);
		this.#reads.set(sql, statement);
		return statement;
	}

	/** Every row `sql` gives. */
	all<T>(sql: string, values: Values = {}): T[] {
		// Plain objects: SQLite's own have no prototype.
		return this.#read(sql)
			.all(values)
			.map((row) => ({ ...row }) as T);
	}

	/** The first row `sql` gives, or `undefined`. */
	get<T>(sql: string, values: Values = {}): T | undefined {
		const row = this.#read(sql).get(values);
		return row === undefined ? undefined : ({ ...row } as T);
	}

	/** Runs `sql`, and gives how many rows it changed. */
	run(sql: string, values: Values = {}): number {
		return Number(this.#sqlite.prepare(sql).run(values).changes);
	}

	/** Runs `sql`, an INSERT, and gives the new row's id. */
	insert(sql: string, values: Values = {}): number {
		return Number(this.#sqlite.prepare(sql).run(values).lastInsertRowid);
	}

	/** Runs `work` as one change: all of it is kept, or none when it throws. One inside another joins it. */
	transaction<T>(work: () => T): T {
		if (this.#depth > 0) {
			return work();
		}
		this.#sqlite.exec("BEGIN IMMEDIATE");
		this.#depth++;
		try {
			const result = work();
			this.#sqlite.exec("COMMIT");
			return result;
		} catch (error) {
			if (this.#sqlite.isTransaction) {
				this.#sqlite.exec("ROLLBACK");
			}
			throw error;
		} finally {
			this.#depth--;
		}
	}

	close(): void {
		this.#sqlite.close();
	}
}

/** The data folder is in use by another process of the app. */
export class DataInUse extends Error {
	override name = "DataInUse";
}

/**
 * Holds `dataDir` for this process, until it ends however it ends, or until what it returns is called: the server and
 * `npm run generate` write the same database, and only one of them at a time.
 */
export function lockData(dataDir: string): () => void {
	mkdirSync(dataDir, { recursive: true });
	const lock = new DatabaseSync(join(dataDir, "lock.sqlite"), { timeout: 0 });
	try {
		lock.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE;");
	} catch {
		lock.close();
		throw new DataInUse(`another Pipelette is using ${dataDir}: stop it first, since only one writes at a time`);
	}
	return () => lock.close();
}

/** Copies the database at `path` to `target`, whole and compact, even while the app runs. */
export function backUp(path: string, target: string): void {
	const sqlite = new DatabaseSync(path, { readOnly: true, timeout: 10_000 });
	try {
		sqlite.prepare("VACUUM INTO :target").run({ target });
	} finally {
		sqlite.close();
	}
}
