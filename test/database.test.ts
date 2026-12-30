// The database: its migrations, the rules it holds by itself, and the one process that writes it.
import "./instance.ts";
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { activeCards } from "../src/bank/bank.ts";
import { changeSettings, DEFAULT_SETTINGS, readSettings } from "../src/bank/settings.ts";
import { countUse, mostUsed } from "../src/bank/uses.ts";
import { backUp, Database, DataInUse, lockData } from "../src/db/database.ts";
import { MIGRATIONS } from "../src/db/migrations.ts";
import { batchesOf, candidateOfPicture, candidatesOf, draftOf } from "../src/generate/batches.ts";
import { places } from "../src/recipe/places.ts";
import { starterRecipe } from "../src/recipe/recipes.ts";
import { keepWording, shownIn } from "../src/recipe/wording.ts";
import { compared } from "../src/shared/speech/index.ts";

const dir = process.env.DATA_DIR ?? "";
const NOW = "2026-01-01T00:00:00.000Z";

/** A database with one picture, to hang rows on. */
function withPicture(): Database {
	const db = new Database(":memory:");
	db.run(
		"INSERT INTO pictures (origin, type, width, height, data, created_at) VALUES ('starter', 'image/png', 1, 1, x'00', :NOW)",
		{ NOW },
	);
	return db;
}

/** A concept with an active card that answers to `alias`. */
function addCard(db: Database, name: string, alias: string): number {
	const concept = db.insert(
		"INSERT INTO concepts (label, normal, kind, created_at) VALUES (:name, :name, 'object', :NOW)",
		{ name, NOW },
	);
	return db.transaction(() => {
		const card = db.insert(
			"INSERT INTO cards (concept_id, picture_id, source, approved_by, approved_at) VALUES (:concept, 1, 'starter', 'a@example.org', :NOW)",
			{ concept, NOW },
		);
		db.run("INSERT INTO aliases VALUES (:card, :alias, :alias, 1)", { card, alias });
		return card;
	});
}

test("migration 1 makes an empty database one the app can use, and running it again changes nothing", () => {
	const path = join(dir, "first.sqlite");
	const empty = new Database(path, 0);
	assert.equal(empty.version, 0);
	assert.deepEqual(empty.all("SELECT name FROM sqlite_schema"), []);
	empty.close();
	const db = new Database(path, 1);
	assert.equal(db.version, 1);
	changeSettings(db, { appName: "Ours" });
	db.close();
	const again = new Database(path);
	assert.equal(again.version, MIGRATIONS.length);
	assert.equal(readSettings(again).appName, "Ours");
	again.close();
});

test("migrations 2 and 3 let a batch have its adult and its other child, and leaves those from before as they were", () => {
	const path = join(dir, "adult.sqlite");
	const old = new Database(path, 1);
	old.run("INSERT INTO concepts (label, normal, kind, created_at) VALUES ('sauter', 'sauter', 'action', :NOW)", {
		NOW,
	});
	old.run("INSERT INTO batches (concept_id, wanted, created_by, created_at) VALUES (1, 3, 'a@example.org', :NOW)", {
		NOW,
	});
	old.close();
	const db = new Database(path, 3);
	assert.deepEqual(db.all("SELECT wanted, adult, sibling FROM batches"), [{ wanted: 3, adult: null, sibling: null }]);
	db.close();
});

test("migration 5 leaves a scene from before as it was, shown as it was written", () => {
	const path = join(dir, "wording.sqlite");
	const old = new Database(path, 4);
	old.run("INSERT INTO places (name, description, created_at) VALUES ('parc', 'a park', :NOW)", { NOW });
	old.close();
	const db = new Database(path);
	assert.equal(db.get<{ description: string }>("SELECT description FROM places")?.description, "a park");
	assert.equal(shownIn(db, "fr", "a park"), "a park");
	keepWording(db, "fr", "a park", "un parc");
	assert.equal(shownIn(db, "fr", "a park"), "un parc");
	db.close();
});

test("migration 6 keeps every batch and concept from before, with nothing asked for and no word to avoid", () => {
	const path = join(dir, "asked.sqlite");
	const old = new Database(path, 5);
	old.run("INSERT INTO concepts (label, normal, kind, created_at) VALUES ('sauter', 'sauter', 'action', :NOW)", {
		NOW,
	});
	old.run("INSERT INTO batches (concept_id, wanted, created_by, created_at) VALUES (1, 3, 'a@example.org', :NOW)", {
		NOW,
	});
	old.close();
	const db = new Database(path);
	assert.deepEqual(db.all("SELECT wanted, asked, model_id AS model FROM batches"), [
		{ wanted: 3, asked: null, model: null },
	]);
	assert.deepEqual(db.all("SELECT label, avoid FROM concepts"), [{ label: "sauter", avoid: "[]" }]);
	db.close();
});

test("migration 7 leaves what waited waiting, and an abstract word where a person was told to leave it", () => {
	const path = join(dir, "aside.sqlite");
	const old = new Database(path, 6);
	old.run("INSERT INTO concepts (label, normal, kind, created_at) VALUES ('sauter', 'sauter', 'action', :NOW)", {
		NOW,
	});
	for (const problem of [null, "costReached", "abstractWord"]) {
		old.run(
			`INSERT INTO batches (concept_id, wanted, state, problem, created_by, created_at)
			 VALUES (1, 3, 'paused', :problem, 'a@example.org', :NOW)`,
			{ problem, NOW },
		);
	}
	old.close();
	const db = new Database(path);
	const dropped = db.all<{ at: string | null }>("SELECT dropped_at AS at FROM batches ORDER BY id");
	assert.deepEqual(
		dropped.map(({ at }) => at),
		[null, null, NOW],
	);
	db.close();
});

test("migration 8 keeps every batch from before, none of whose scenes say a change", () => {
	const path = join(dir, "revised.sqlite");
	const old = new Database(path, 7);
	old.run("INSERT INTO concepts (label, normal, kind, created_at) VALUES ('sauter', 'sauter', 'action', :NOW)", {
		NOW,
	});
	old.run("INSERT INTO batches (concept_id, wanted, created_by, created_at) VALUES (1, 3, 'a@example.org', :NOW)", {
		NOW,
	});
	old.close();
	const db = new Database(path);
	assert.deepEqual(db.all("SELECT wanted, revised FROM batches"), [{ wanted: 3, revised: 0 }]);
	assert.throws(() => db.run("UPDATE batches SET revised = 2"), /CHECK constraint/);
	db.close();
});

test("migration 9 makes the bath and the toilet places, and leaves the other objects and what a person chose", () => {
	const path = join(dir, "bath.sqlite");
	const old = new Database(path, 8);
	const words = [
		"toilettes",
		"Prendre le bain",
		"prendre une douche",
		"maillot de bain",
		"vélo",
		"aller aux toilettes",
	];
	for (const label of words) {
		old.run("INSERT INTO concepts (label, normal, kind, created_at) VALUES (:label, :normal, :kind, :NOW)", {
			label,
			normal: compared(label, "fr"),
			kind: label === "aller aux toilettes" ? "action" : "object",
			NOW,
		});
	}
	old.close();
	const db = new Database(path);
	assert.deepEqual(
		db.all<{ label: string; kind: string }>("SELECT label, kind FROM concepts").map(({ label, kind }) => [label, kind]),
		[
			["toilettes", "place"],
			["Prendre le bain", "place"],
			["prendre une douche", "place"],
			["maillot de bain", "object"],
			["vélo", "object"],
			["aller aux toilettes", "action"],
		],
	);
	db.close();
});

test("migration 10 keeps whom a person chose for a batch, now one of several", () => {
	const path = join(dir, "company.sqlite");
	const old = new Database(path, 9);
	old.run("INSERT INTO concepts (label, normal, kind, created_at) VALUES ('sauter', 'sauter', 'action', :NOW)", {
		NOW,
	});
	for (const [adult, sibling] of [
		[2, 1],
		[null, 3],
		[null, null],
	]) {
		old.run(
			`INSERT INTO batches (concept_id, wanted, adult, sibling, created_by, created_at)
			 VALUES (1, 3, :adult, :sibling, 'a@example.org', :NOW)`,
			{ adult: adult ?? null, sibling: sibling ?? null, NOW },
		);
	}
	old.close();
	const db = new Database(path);
	assert.deepEqual(
		batchesOf(db, 1).map(({ company }) => company),
		[{}, { sibling: [3] }, { adult: [2], sibling: [1] }],
	);
	db.close();
});

test("migration 11 leaves the places, the portraits and the pictures of before with nothing of what is new", () => {
	const path = join(dir, "portraits.sqlite");
	const old = new Database(path, 10);
	old.run("INSERT INTO places (name, description, created_at) VALUES ('salon', 'a yellow sofa', :NOW)", { NOW });
	const { character } = starterRecipe();
	old.run(
		`INSERT INTO drafts (character, style, created_by, created_at)
		 VALUES (:character, 'Watercolour.', 'a@example.org', :NOW)`,
		{ character: JSON.stringify(character), NOW },
	);
	old.run(
		`INSERT INTO batches (draft_id, wanted, state, created_by, created_at)
		 VALUES (1, 1, 'done', 'a@example.org', :NOW)`,
		{ NOW },
	);
	old.run("INSERT INTO candidates (batch_id, round, place, state) VALUES (1, 1, 1, 'failed')");
	old.close();
	const db = new Database(path);
	assert.deepEqual(places(db), [{ id: 1, name: "salon", description: "a yellow sofa", pictureId: null }]);
	assert.deepEqual(draftOf(db, 1), {
		character,
		style: "Watercolour.",
		drawingId: null,
		about: undefined,
		modelId: null,
	});
	assert.deepEqual(candidatesOf(db, 1)[0]?.sent, {});
	assert.throws(() => db.run("UPDATE drafts SET subject = 'dog' WHERE id = 1", {}));
	db.close();
});

test("migration 12 keeps every concept and card from before, none of which was used yet", () => {
	const path = join(dir, "uses.sqlite");
	const old = new Database(path, 11);
	old.run(
		"INSERT INTO pictures (origin, type, width, height, data, created_at) VALUES ('starter', 'image/png', 1, 1, x'00', :NOW)",
		{ NOW },
	);
	addCard(old, "piscine", "piscine");
	old.close();
	const db = new Database(path);
	const cards = activeCards(db);
	assert.deepEqual(
		cards.map(({ label }) => label),
		["piscine"],
	);
	assert.deepEqual(mostUsed(db, cards, 12), []);
	countUse(db, cards);
	assert.deepEqual(mostUsed(db, cards, 12), cards);
	db.close();
});

test("migration 13 finds what a picture was drawn for without reading everything that was drawn", () => {
	const path = join(dir, "by-picture.sqlite");
	const old = new Database(path, 12);
	old.run(
		"INSERT INTO pictures (origin, type, width, height, data, created_at) VALUES ('generated', 'image/png', 1, 1, x'00', :NOW)",
		{ NOW },
	);
	old.run("INSERT INTO concepts (label, normal, kind, created_at) VALUES ('sauter', 'sauter', 'action', :NOW)", {
		NOW,
	});
	old.run("INSERT INTO batches (concept_id, wanted, created_by, created_at) VALUES (1, 1, 'a@example.org', :NOW)", {
		NOW,
	});
	old.run("INSERT INTO candidates (batch_id, round, place, state, picture_id) VALUES (1, 1, 1, 'ready', 1)");
	old.close();
	const db = new Database(path);
	assert.equal(candidateOfPicture(db, 1)?.batchId, 1);
	const plan = db.all<{ detail: string }>("EXPLAIN QUERY PLAN SELECT id FROM candidates WHERE picture_id = 1");
	assert.match(plan[0]?.detail ?? "", /^SEARCH candidates USING .*candidates_by_picture/);
	db.close();
});

test("a database from a newer Pipelette is refused and left as it is", () => {
	const path = join(dir, "newer.sqlite");
	const db = new Database(path);
	db.run(`PRAGMA user_version = ${MIGRATIONS.length + 1}`);
	db.close();
	assert.throws(() => new Database(path), /run a newer one/);
});

test("two active cards never share an alias, whatever writes them, and an archived card gives its own back", () => {
	const db = withPicture();
	const pool = addCard(db, "pool", "piscine");
	assert.throws(() => addCard(db, "swimming", "piscine"), /UNIQUE/);
	db.run("UPDATE cards SET archived_at = :NOW WHERE id = :pool", { NOW, pool });
	const other = addCard(db, "other", "piscine");
	assert.throws(() => db.run("UPDATE cards SET archived_at = NULL WHERE id = :pool", { pool }), /UNIQUE/);
	assert.throws(() => db.run("UPDATE aliases SET active = 0 WHERE card_id = :other", { other }), /as its card is/);
});

test("a concept has one active card, and no card is without the person who approved it", () => {
	const db = withPicture();
	addCard(db, "pool", "piscine");
	const add = (by: string) =>
		db.run(
			"INSERT INTO cards (concept_id, picture_id, source, approved_by, approved_at) VALUES (1, 1, 'starter', :by, :NOW)",
			{ by, NOW },
		);
	assert.throws(() => add("a@example.org"), /UNIQUE/);
	assert.throws(() => add(""), /CHECK/);
});

test("a picture never changes once it is kept", () => {
	const db = withPicture();
	assert.throws(() => db.run("UPDATE pictures SET data = x'01'"), /never changes/);
});

test("a change that fails half way leaves nothing behind", () => {
	const db = withPicture();
	assert.throws(() =>
		db.transaction(() => {
			db.run("DELETE FROM pictures");
			throw new Error("stop");
		}),
	);
	assert.equal(db.all("SELECT id FROM pictures").length, 1);
});

test("what is asked again is read as it is now, with nothing left of what was asked before", () => {
	const db = new Database(":memory:");
	const asked = "SELECT :one AS one, :other AS other";
	assert.deepEqual(db.get(asked, { one: 1, other: 2 }), { one: 1, other: 2 });
	assert.deepEqual(db.get(asked, { one: 3 }), { one: 3, other: null });
	const places = () => db.all<{ name: string }>("SELECT name FROM places").map(({ name }) => name);
	assert.deepEqual(places(), []);
	db.run("INSERT INTO places (name, description, created_at) VALUES ('parc', 'a park', :NOW)", { NOW });
	assert.deepEqual(places(), ["parc"]);
});

test("one process at a time holds the data folder", () => {
	const unlock = lockData(dir);
	assert.throws(() => lockData(dir), DataInUse);
	unlock();
	lockData(dir)();
});

test("a backup is one whole file, taken while the app runs", () => {
	const db = new Database(join(dir, "live.sqlite"));
	changeSettings(db, { appName: "Kept" });
	backUp(join(dir, "live.sqlite"), join(dir, "copy.sqlite"));
	const copy = new Database(join(dir, "copy.sqlite"));
	assert.equal(readSettings(copy).appName, "Kept");
	copy.close();
	db.close();
});

test("the family's settings start at their defaults, change one by one, and refuse a value they do not take", () => {
	const db = new Database(":memory:");
	assert.deepEqual(readSettings(db), DEFAULT_SETTINGS);
	changeSettings(db, { dailyLimit: 5, interfaceLanguage: "fr" });
	assert.deepEqual(readSettings(db), { ...DEFAULT_SETTINGS, dailyLimit: 5, interfaceLanguage: "fr" });
	changeSettings(db, { interfaceLanguage: undefined });
	assert.equal(readSettings(db).interfaceLanguage, undefined);
	assert.throws(() => changeSettings(db, { appName: "Other", dailyLimit: -1 }), /dailyLimit/);
	assert.equal(readSettings(db).appName, "Pipelette", "none of a refused change is kept");
});
