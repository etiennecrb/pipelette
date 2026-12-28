// The bank: the concepts, and the cards a person approved for them. The live display shows an active card and nothing
// else. The rule that one word leads to one picture is the database's own (`db/migrations.ts`); what is here says it
// in words before the database refuses.

import type { Database } from "../db/database.ts";
import { compared, type SpokenLanguage, speech } from "../shared/speech/index.ts";
import { Refused } from "./refused.ts";

export const KINDS = ["action", "place", "object", "core"] as const;
export type Kind = (typeof KINDS)[number];
export const isKind = (value: unknown): value is Kind => (KINDS as readonly unknown[]).includes(value);

/** The part of a picture a card shows, a square: its corner and its side, as parts of the picture's shorter side. */
export type Crop = { x: number; y: number; size: number };

export type Concept = {
	id: number;
	label: string;
	kind: Kind;
	aliases: string[];
	/** The words that keep its card off the display: "voiture" does not show for "voiture de police". */
	avoid: string[];
};
/** Where a card came from. `arasaac` is a pictogram from when the studio took them: none is added any more. */
export type Source = "candidate" | "starter" | "upload" | "arasaac";

export type Card = {
	id: number;
	conceptId: number;
	label: string;
	kind: Kind;
	pictureId: number;
	width: number;
	height: number;
	crop: Crop | undefined;
	source: Source;
	candidateId: number | null;
	recipeVersion: number | null;
	credit: string | null;
	approvedBy: string;
	approvedAt: string;
	archivedAt: string | null;
	aliases: string[];
	avoid: string[];
};

export const LABEL_MAX = 60;
export const ALIAS_MAX = 60;
export const ALIASES_MAX = 30;
/** The smallest square a crop keeps, as a part of the picture's shorter side. */
export const CROP_MIN = 0.3;

const now = () => new Date().toISOString();
const oneLine = (text: string) => text.normalize("NFC").replaceAll(/\s+/g, " ").trim();

/** `text` as a label, or a refusal. */
export function labelOf(text: string, language: SpokenLanguage): string {
	const label = oneLine(text);
	if (compared(label, language) === "") {
		throw new Refused("labelMissing");
	}
	if (label.length > LABEL_MAX) {
		throw new Refused("labelTooLong", { max: LABEL_MAX });
	}
	return label;
}

/** `texts` as aliases, each once, however it is spelt. One that says nothing is left out. */
export function aliasesOf(texts: readonly string[], language: SpokenLanguage): string[] {
	const found = new Map<string, string>();
	for (const text of texts) {
		const alias = oneLine(text);
		const normal = compared(alias, language);
		if (normal !== "" && alias.length <= ALIAS_MAX && !found.has(normal)) {
			found.set(normal, alias);
		}
	}
	return [...found.values()].slice(0, ALIASES_MAX);
}

type ConceptRow = Omit<Concept, "aliases" | "avoid"> & { aliases: string; avoid: string };
const CONCEPT = "SELECT id, label, kind, aliases, avoid FROM concepts";
const concept = (row: ConceptRow): Concept => ({
	...row,
	aliases: JSON.parse(row.aliases) as string[],
	avoid: JSON.parse(row.avoid) as string[],
});

export function conceptOf(db: Database, id: number): Concept | undefined {
	const row = db.get<ConceptRow>(`${CONCEPT} WHERE id = :id`, { id });
	return row === undefined ? undefined : concept(row);
}

/**
 * The concept `label` leads to, however it is spelt: the one whose card answers to it, or else the one of that name. One
 * word leads to one card, so a picture asked for with another word of a card is a picture for that card.
 */
export function findConcept(db: Database, label: string, language: SpokenLanguage): Concept | undefined {
	const normal = compared(label, language);
	const row =
		db.get<ConceptRow>(
			`${CONCEPT} WHERE id = (SELECT concept_id FROM aliases JOIN cards ON cards.id = card_id
				WHERE active = 1 AND aliases.normal = :normal)`,
			{ normal },
		) ?? db.get<ConceptRow>(`${CONCEPT} WHERE normal = :normal`, { normal });
	return row === undefined ? undefined : concept(row);
}

/**
 * The concept `label` leads to, made if there is none. One that is there keeps its kind and its aliases. Without a `kind`, it
 * is an action until someone or the writer says better.
 */
export function keepConcept(
	db: Database,
	{ label, kind, aliases }: { label: string; kind: Kind | undefined; aliases: readonly string[] },
	language: SpokenLanguage,
): Concept {
	const clean = labelOf(label, language);
	const known = findConcept(db, clean, language);
	if (known !== undefined) {
		return known;
	}
	const list = aliasesOf([clean, ...aliases], language);
	const id = db.insert(
		`INSERT INTO concepts (label, normal, kind, kind_chosen, aliases, created_at)
		 VALUES (:label, :normal, :kind, :chosen, :aliases, :now)`,
		{
			label: clean,
			normal: compared(clean, language),
			kind: kind ?? "action",
			chosen: kind === undefined ? 0 : 1,
			aliases: JSON.stringify(list),
			now: now(),
		},
	);
	return { id, label: clean, kind: kind ?? "action", aliases: list, avoid: [] };
}

const CARD = `
	SELECT cards.id, concept_id AS conceptId, concepts.label, concepts.kind, picture_id AS pictureId, width, height,
		crop, source, candidate_id AS candidateId, recipe_version AS recipeVersion, credit, approved_by AS approvedBy,
		approved_at AS approvedAt, archived_at AS archivedAt,
		(SELECT json_group_array(text) FROM (SELECT text FROM aliases WHERE card_id = cards.id ORDER BY text)) AS aliases,
		avoid
	FROM cards JOIN concepts ON concepts.id = concept_id JOIN pictures ON pictures.id = picture_id`;

type CardRow = Omit<Card, "aliases" | "avoid" | "crop"> & { aliases: string; avoid: string; crop: string | null };
const card = (row: CardRow): Card => ({
	...row,
	aliases: JSON.parse(row.aliases) as string[],
	avoid: JSON.parse(row.avoid) as string[],
	crop: row.crop === null ? undefined : (JSON.parse(row.crop) as Crop),
});

/** Every active card, by its label. */
export function activeCards(db: Database): Card[] {
	return db
		.all<CardRow>(`${CARD} WHERE archived_at IS NULL`)
		.map(card)
		.sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

/** Whether a card in the bank now shows picture `pictureId`. */
export const isInBank = (db: Database, pictureId: number): boolean =>
	db.get("SELECT 1 FROM cards WHERE picture_id = :pictureId AND archived_at IS NULL", { pictureId }) !== undefined;

export function cardOf(db: Database, id: number): Card | undefined {
	const row = db.get<CardRow>(`${CARD} WHERE cards.id = :id`, { id });
	return row === undefined ? undefined : card(row);
}

/** The active card of a concept, if it has one. */
export function activeCard(db: Database, conceptId: number): Card | undefined {
	const row = db.get<CardRow>(`${CARD} WHERE concept_id = :conceptId AND archived_at IS NULL`, { conceptId });
	return row === undefined ? undefined : card(row);
}

/** The cards a concept had before, the last one first. */
export function earlierCards(db: Database, conceptId: number): Card[] {
	return db
		.all<CardRow>(`${CARD} WHERE concept_id = :conceptId AND archived_at IS NOT NULL ORDER BY archived_at DESC`, {
			conceptId,
		})
		.map(card);
}

/** The last card of each concept that has none in the bank any more, by its label: what someone took out, to put back. */
export function cardsTakenOut(db: Database): Card[] {
	return db
		.all<CardRow>(
			`${CARD} WHERE archived_at IS NOT NULL AND NOT EXISTS (
				SELECT 1 FROM cards AS other WHERE other.concept_id = cards.concept_id
					AND (other.archived_at IS NULL OR (other.archived_at, other.id) > (cards.archived_at, cards.id)))`,
		)
		.map(card)
		.sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

/** The active cards that share the most words with `label` and `aliases`: the ones a new picture could be taken for. */
export function closestCards(db: Database, of: Concept, language: SpokenLanguage, count = 4): Card[] {
	const { common } = speech(language);
	const wordsOf = (texts: readonly string[]) =>
		new Set(texts.flatMap((text) => compared(text, language).split(" ")).filter((word) => !common.has(word)));
	const words = wordsOf([of.label, ...of.aliases]);
	const scored = activeCards(db)
		.filter((other) => other.conceptId !== of.id)
		.map((other) => {
			const shared = [...wordsOf([other.label, ...other.aliases])].filter((word) => words.has(word)).length;
			return { other, shared, score: shared * 2 + (other.kind === of.kind ? 1 : 0) };
		});
	return scored
		.filter(({ shared }) => shared > 0)
		.sort((a, b) => b.score - a.score)
		.slice(0, count)
		.map(({ other }) => other);
}

/** A crop the database may keep: a square inside the picture. The whole picture, when it is square, is none. */
function cropText(crop: Crop | undefined, picture: { width: number; height: number }): string | null {
	const side = Math.min(picture.width, picture.height);
	if (crop === undefined) {
		return null;
	}
	const { x, y, size } = crop;
	const inside =
		[x, y, size].every(Number.isFinite) &&
		x >= 0 &&
		y >= 0 &&
		size >= CROP_MIN &&
		size <= 1 &&
		(x + size) * side <= picture.width + 1 &&
		(y + size) * side <= picture.height + 1;
	if (!inside) {
		throw new Refused("cropOutside");
	}
	return size === 1 && picture.width === picture.height ? null : JSON.stringify({ x, y, size });
}

/** The label of the active card, but `conceptId`'s own, that already answers to `alias`. */
function takenBy(db: Database, alias: string, conceptId: number, language: SpokenLanguage): string | undefined {
	return db.get<{ label: string }>(
		`SELECT concepts.label FROM aliases JOIN cards ON cards.id = card_id JOIN concepts ON concepts.id = concept_id
		 WHERE active = 1 AND aliases.normal = :normal AND concept_id <> :conceptId`,
		{ normal: compared(alias, language), conceptId },
	)?.label;
}

/** Refuses the words another card answers to, and says which: a word leads to one card. */
function refuseTaken(db: Database, aliases: readonly string[], conceptId: number, language: SpokenLanguage): void {
	for (const alias of aliases) {
		const label = takenBy(db, alias, conceptId, language);
		if (label !== undefined) {
			throw compared(label, language) === compared(alias, language)
				? new Refused("alreadyInBank", { label })
				: new Refused("aliasTaken", { alias, label });
		}
	}
}

function writeAliases(db: Database, cardId: number, aliases: readonly string[], language: SpokenLanguage): void {
	db.run("DELETE FROM aliases WHERE card_id = :cardId", { cardId });
	for (const text of aliases) {
		db.run("INSERT INTO aliases (card_id, text, normal, active) VALUES (:cardId, :text, :normal, 1)", {
			cardId,
			text,
			normal: compared(text, language),
		});
	}
}

/**
 * What a person adds to the bank. `by` is that person: nothing else in the app calls `addCard`, and no model reaches
 * it. A concept that has a card keeps it unless they said to `replace` it: a picture a child has learned should not
 * change by accident.
 */
export type NewCard = {
	conceptId: number;
	pictureId: number;
	crop?: Crop;
	source: Exclude<Source, "arasaac">;
	candidateId?: number;
	recipeVersion?: number;
	by: string;
	replace: boolean;
};

/**
 * Makes room for a card of the concept `of`, at that moment: the one in the bank is put away, when a person said to
 * `replace` it. Gives the words the new one answers to.
 */
function makeRoom(
	db: Database,
	of: Concept,
	{ replace, at }: { replace: boolean; at: string },
	language: SpokenLanguage,
): string[] {
	const current = activeCard(db, of.id);
	if (current !== undefined && !replace) {
		throw new Refused("alreadyInBank", { label: of.label });
	}
	const aliases = aliasesOf([of.label, ...of.aliases], language);
	refuseTaken(db, aliases, of.id, language);
	if (current !== undefined) {
		archiveCard(db, current.id, at);
	}
	return aliases;
}

/** Adds a card, archives the one it replaces in the same moment, and gives its id. */
export function addCard(db: Database, added: NewCard, language: SpokenLanguage): number {
	return db.transaction(() => {
		const of = conceptOf(db, added.conceptId);
		const picture = db.get<{ width: number; height: number }>("SELECT width, height FROM pictures WHERE id = :id", {
			id: added.pictureId,
		});
		if (of === undefined || picture === undefined) {
			throw new Refused("gone");
		}
		const at = now();
		const aliases = makeRoom(db, of, { replace: added.replace, at }, language);
		const id = db.insert(
			`INSERT INTO cards (concept_id, picture_id, crop, source, candidate_id, recipe_version, approved_by,
				approved_at)
			 VALUES (:conceptId, :pictureId, :crop, :source, :candidateId, :recipeVersion, :by, :at)`,
			{
				conceptId: of.id,
				pictureId: added.pictureId,
				crop: cropText(added.crop, picture),
				source: added.source,
				candidateId: added.candidateId ?? null,
				recipeVersion: added.recipeVersion ?? null,
				by: added.by,
				at,
			},
		);
		writeAliases(db, id, aliases, language);
		changeConceptAliases(db, of.id, aliases, language);
		return id;
	});
}

/** Puts a card away: it stays in the database, and the live display no longer shows it. */
export function archiveCard(db: Database, id: number, at: string = now()): void {
	db.run("UPDATE cards SET archived_at = :at WHERE id = :id AND archived_at IS NULL", { id, at });
}

/**
 * Puts an archived card back, with the words its concept has now. `replace`: it takes the place of the one in the bank,
 * when a person goes back to an earlier picture.
 */
export function restoreCard(
	db: Database,
	id: number,
	language: SpokenLanguage,
	{ replace = false }: { replace?: boolean } = {},
): void {
	db.transaction(() => {
		const archived = cardOf(db, id);
		const of = archived === undefined ? undefined : conceptOf(db, archived.conceptId);
		if (archived === undefined || of === undefined) {
			throw new Refused("gone");
		}
		const aliases = makeRoom(db, of, { replace, at: now() }, language);
		// Its own old words go first: another card may answer to one of them by now.
		writeAliases(db, id, [], language);
		db.run("UPDATE cards SET archived_at = NULL WHERE id = :id", { id });
		writeAliases(db, id, aliases, language);
	});
}

/** How long after a card was added it can be taken back: long enough for a click on what says so. */
const TAKE_BACK_MS = 60 * 60 * 1000;

/**
 * Takes away a card that was just added, as if nobody had added it, and gives it as it was. A picture the family brought
 * for it goes too. The card it replaced stays archived: `restoreCard` puts it back.
 */
export function takeBackCard(db: Database, id: number, at: number = Date.now()): Card {
	return db.transaction(() => {
		const added = cardOf(db, id);
		if (added === undefined || added.archivedAt !== null || Date.parse(added.approvedAt) < at - TAKE_BACK_MS) {
			throw new Refused("gone");
		}
		db.run("DELETE FROM aliases WHERE card_id = :id", { id });
		db.run("DELETE FROM cards WHERE id = :id", { id });
		if (added.source === "upload") {
			const { pictureId } = added;
			db.run(
				"DELETE FROM pictures WHERE id = :pictureId AND NOT EXISTS (SELECT 1 FROM cards WHERE picture_id = :pictureId)",
				{ pictureId },
			);
		}
		return added;
	});
}

/** Changes what an active card answers to. Its own label always does. */
export function changeAliases(db: Database, id: number, texts: readonly string[], language: SpokenLanguage): void {
	db.transaction(() => {
		const changed = cardOf(db, id);
		if (changed === undefined || changed.archivedAt !== null) {
			throw new Refused("gone");
		}
		const aliases = aliasesOf([changed.label, ...texts], language);
		refuseTaken(db, aliases, changed.conceptId, language);
		writeAliases(db, id, aliases, language);
		changeConceptAliases(db, changed.conceptId, aliases, language);
	});
}

/**
 * Changes what one says for a card, and so the word under its picture. What was said before still shows it, so that a
 * habit or a quick button goes on working. A word that another card answers to is refused.
 */
export function renameCard(db: Database, id: number, text: string, language: SpokenLanguage): void {
	db.transaction(() => {
		const renamed = cardOf(db, id);
		if (renamed === undefined || renamed.archivedAt !== null) {
			throw new Refused("gone");
		}
		const { conceptId, aliases, avoid } = renamed;
		const label = labelOf(text, language);
		refuseTaken(db, [label], conceptId, language);
		const values = { conceptId, normal: compared(label, language) };
		// A concept of that name without a card gives it up. No word has a "#", so nothing said ever leads there again.
		db.run("UPDATE concepts SET normal = normal || '#' || id WHERE normal = :normal AND id <> :conceptId", values);
		db.run("UPDATE concepts SET label = :label, normal = :normal WHERE id = :conceptId", { ...values, label });
		changeAliases(db, id, aliases, language);
		changeAvoid(db, conceptId, avoid, language);
	});
}

/** Changes the aliases a concept's next card will have. */
function changeConceptAliases(db: Database, id: number, texts: readonly string[], language: SpokenLanguage): void {
	const changed = conceptOf(db, id);
	if (changed !== undefined) {
		const aliases = JSON.stringify(aliasesOf([changed.label, ...texts], language));
		db.run("UPDATE concepts SET aliases = :aliases WHERE id = :id", { id, aliases });
	}
}

/** Changes the words that keep a concept's card off the display. Its own words are never among them. */
export function changeAvoid(db: Database, id: number, texts: readonly string[], language: SpokenLanguage): void {
	const changed = conceptOf(db, id);
	if (changed === undefined) {
		throw new Refused("gone");
	}
	const own = new Set([changed.label, ...changed.aliases].map((alias) => compared(alias, language)));
	const avoid = aliasesOf(texts, language).filter((text) => !own.has(compared(text, language)));
	db.run("UPDATE concepts SET avoid = :avoid WHERE id = :id", { id, avoid: JSON.stringify(avoid) });
}

/** Whether `words` still are only the label: nobody and nothing has said another way yet. */
export const hasNoWords = ({ label, aliases }: Pick<Concept, "label" | "aliases">, language: SpokenLanguage): boolean =>
	aliases.every((alias) => compared(alias, language) === compared(label, language));

/** Changes what an active card shows of its picture, whose bytes stay as they are. */
export function changeCrop(db: Database, id: number, crop: Crop | undefined): void {
	const changed = cardOf(db, id);
	if (changed === undefined) {
		throw new Refused("gone");
	}
	db.run("UPDATE cards SET crop = :crop WHERE id = :id", { id, crop: cropText(crop, changed) });
}

/** What a person chose the concept to be, or `undefined` when nobody did. */
export const chosenKind = (db: Database, id: number): Kind | undefined =>
	db.get<{ kind: Kind }>("SELECT kind FROM concepts WHERE id = :id AND kind_chosen = 1", { id })?.kind;

/** Sets what a concept is, as a person chose it. */
export function changeKind(db: Database, conceptId: number, kind: Kind): void {
	db.run("UPDATE concepts SET kind = :kind, kind_chosen = 1 WHERE id = :conceptId", { conceptId, kind });
}

/** Fills in what the writer says of a concept: its kind if nobody chose it, and its aliases if it has none yet. */
export function describeConcept(
	db: Database,
	{ id, aliases: known }: Concept,
	{ kind, aliases }: { kind: Kind; aliases: readonly string[] },
	language: SpokenLanguage,
): void {
	db.run("UPDATE concepts SET kind = :kind WHERE id = :id AND kind_chosen = 0", { id, kind });
	if (known.length <= 1) {
		// A word that another card has would stop a picture nobody could then approve.
		const free = aliases.filter((alias) => takenBy(db, alias, id, language) === undefined);
		changeConceptAliases(db, id, free, language);
	}
}
