// The bank: the concepts, and the cards a person approved for them. The live display shows an active card and nothing
// else. The rule that one word leads to one picture is the database's own (`db/migrations.ts`); what is here says it
// in words before the database refuses.

import type { Database } from "../db/database.ts";
import { compared, comparedName, isCalled, type SpokenLanguage, speech } from "../shared/speech/index.ts";
import { NameTaken, Refused } from "./refused.ts";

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

type ConceptRow = Omit<Concept, "aliases"> & { aliases: string };
const CONCEPT = "SELECT id, label, kind, aliases FROM concepts";
const concept = (row: ConceptRow): Concept => ({ ...row, aliases: JSON.parse(row.aliases) as string[] });

export function conceptOf(db: Database, id: number): Concept | undefined {
	const row = db.get<ConceptRow>(`${CONCEPT} WHERE id = :id`, { id });
	return row === undefined ? undefined : concept(row);
}

// A name is the same with its article or without it: "la gare" is "gare".
const FORMS = "(SELECT value FROM json_each(:forms))";
/** The forms of `name`, as `FORMS` reads them. */
function formsOf(name: string, language: SpokenLanguage): string {
	const bare = comparedName(name, language);
	return JSON.stringify([bare, ...[...speech(language).articles].map((article) => `${article} ${bare}`)]);
}

/**
 * The concept called `label`, however it is spelt: the one that has a card, if there are two. One that only has it among its
 * other words is another.
 */
export function findConcept(db: Database, label: string, language: SpokenLanguage): Concept | undefined {
	const row = db.get<ConceptRow>(
		`${CONCEPT} WHERE normal IN ${FORMS} ORDER BY
			EXISTS (SELECT 1 FROM cards WHERE concept_id = concepts.id AND archived_at IS NULL) DESC, normal = :normal DESC`,
		{ forms: formsOf(label, language), normal: compared(label, language) },
	);
	return row === undefined ? undefined : concept(row);
}

/**
 * The concept called `label`, made if there is none. One that is there keeps its kind and its aliases. Without a `kind`, it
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
	return { id, label: clean, kind: kind ?? "action", aliases: list };
}

const CARD = `
	SELECT cards.id, concept_id AS conceptId, concepts.label, concepts.kind, picture_id AS pictureId, width, height,
		crop, source, candidate_id AS candidateId, recipe_version AS recipeVersion, credit, approved_by AS approvedBy,
		approved_at AS approvedAt, archived_at AS archivedAt,
		(SELECT json_group_array(text) FROM (SELECT text FROM aliases WHERE card_id = cards.id ORDER BY text)) AS aliases
	FROM cards JOIN concepts ON concepts.id = concept_id JOIN pictures ON pictures.id = picture_id`;

type CardRow = Omit<Card, "aliases" | "crop"> & { aliases: string; crop: string | null };
const card = (row: CardRow): Card => ({
	...row,
	aliases: JSON.parse(row.aliases) as string[],
	crop: row.crop === null ? undefined : (JSON.parse(row.crop) as Crop),
});

/** Every active card, or those of one `kind`, by its label. */
export function activeCards(db: Database, kind?: Kind): Card[] {
	return db
		.all<CardRow>(`${CARD} WHERE archived_at IS NULL ${kind === undefined ? "" : "AND kind = :kind"}`, kind && { kind })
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

// A word leads to one card. The name of a card is its own: given it, a card takes it from those that had it among their
// other words. Any other word stays where it is, unless a person gives it to another card themselves.

/** Another card in the bank that is called `name`. */
function namesake(db: Database, name: string, conceptId: number, language: SpokenLanguage): Card | undefined {
	const row = db.get<CardRow>(
		`${CARD} WHERE archived_at IS NULL AND concept_id <> :conceptId AND concepts.normal IN ${FORMS}`,
		{ conceptId, forms: formsOf(name, language) },
	);
	return row === undefined ? undefined : card(row);
}

/** The card a new picture of the concept `of` takes the place of: its own, or another that was given its name since. */
export const cardToReplace = (
	db: Database,
	{ id, label }: Pick<Concept, "id" | "label">,
	language: SpokenLanguage,
): Card | undefined => activeCard(db, id) ?? namesake(db, label, id, language);

/** Those of `words` that no other card answers to, nor is called by. */
const freeOf = (db: Database, words: readonly string[], conceptId: number, language: SpokenLanguage): string[] =>
	words.filter(
		(word) =>
			namesake(db, word, conceptId, language) === undefined &&
			db.get(
				`SELECT 1 FROM aliases JOIN cards ON cards.id = card_id
				 WHERE active = 1 AND normal = :normal AND concept_id <> :conceptId`,
				{ conceptId, normal: compared(word, language) },
			) === undefined,
	);

/**
 * Takes `word` from the cards that have it among their other words, and gives those with what they have left. Their
 * concepts still have it, for the day it is free again: see `giveBack`.
 */
function claim(db: Database, word: string, conceptId: number, language: SpokenLanguage): Card[] {
	const holders = db
		.all<CardRow>(
			`${CARD} WHERE concept_id <> :conceptId AND concepts.normal NOT IN ${FORMS}
				AND cards.id IN (SELECT card_id FROM aliases WHERE active = 1 AND normal IN ${FORMS})`,
			{ conceptId, forms: formsOf(word, language) },
		)
		.map(card);
	const isIt = isCalled(word, language);
	return holders.map((holder) => {
		const aliases = holder.aliases.filter((one) => !isIt(one));
		writeAliases(db, holder.id, aliases, language);
		return { ...holder, aliases };
	});
}

/** Gives each of `names` back to the card it was last taken from, once the one that was called so is gone. */
function giveBack(db: Database, names: readonly string[], language: SpokenLanguage): void {
	const isFree = new Set(names.map((name) => comparedName(name, language)));
	const missing = db.all<{ id: number; conceptId: number; word: string }>(
		`SELECT cards.id, concept_id AS conceptId, value AS word
		 FROM cards JOIN concepts ON concepts.id = concept_id JOIN json_each(concepts.aliases)
		 WHERE archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM aliases WHERE card_id = cards.id AND text = value)
		 ORDER BY cards.id DESC`,
	);
	for (const { id, conceptId, word } of missing) {
		if (isFree.has(comparedName(word, language)) && freeOf(db, [word], conceptId, language).length > 0) {
			writeAliases(db, id, aliasesOf([...(cardOf(db, id)?.aliases ?? []), word], language), language);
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
 * Makes room for a card of the concept `of`, at that moment: the one it takes the place of is put away, when a person said
 * to `replace` it. Gives the words the new one answers to. No word ever refuses it: only those that are free come with it.
 */
function makeRoom(
	db: Database,
	of: Concept,
	{ replace, at }: { replace: boolean; at: string },
	language: SpokenLanguage,
): string[] {
	const current = cardToReplace(db, of, language);
	if (current !== undefined && !replace) {
		throw new Refused("alreadyInBank", { label: current.label });
	}
	if (current !== undefined) {
		archiveCard(db, current.id, at);
	}
	callConcept(db, of.id, of.label, language);
	// What led to the card it replaces leads to it.
	const words = [...of.aliases, ...(current?.aliases ?? [])];
	return aliasesOf([of.label, ...freeOf(db, words, of.id, language)], language);
}

/** Adds a card, archives the one it replaces in the same moment, and gives its id. */
export function addCard(db: Database, added: NewCard, language: SpokenLanguage): number {
	return db.transaction(() => {
		const asked = conceptOf(db, added.conceptId);
		// When another card was given its name since, the picture is for that one, beside the earlier ones it has.
		const of = asked && conceptOf(db, cardToReplace(db, asked, language)?.conceptId ?? asked.id);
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
		changeConceptAliases(db, of.id, aliases, language);
	});
}

/** Puts cards away as a person asks, with none in their place: a card that one of them had taken its name from has it back. */
export function takeOutCards(db: Database, ids: readonly number[], language: SpokenLanguage): void {
	db.transaction(() => {
		const cards = ids.flatMap((id) => cardOf(db, id) ?? []).filter(({ archivedAt }) => archivedAt === null);
		for (const { id } of cards) {
			archiveCard(db, id);
		}
		giveBack(
			db,
			cards.map(({ label }) => label),
			language,
		);
	});
}

/** How long after a card was added it can be taken back: long enough for a click on what says so. */
const TAKE_BACK_MS = 60 * 60 * 1000;

/**
 * Takes away a card that was just added, as if nobody had added it, and gives it as it was. A picture the family brought
 * for it goes too. The card it replaced stays archived: `restoreCard` puts it back.
 */
export function takeBackCard(db: Database, id: number, language: SpokenLanguage, at: number = Date.now()): Card {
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
		giveBack(db, [added.label], language);
		return added;
	});
}

/** The card `id` while it is in the bank, or the refusal of what is not there. */
export function cardInBank(db: Database, id: number): Card {
	const card = cardOf(db, id);
	if (card === undefined || card.archivedAt !== null) {
		throw new Refused("gone");
	}
	return card;
}

/**
 * Changes what an active card answers to. Its own label always does. `mine`: a person chose the words themselves, and one
 * that another card answered to is this one's from then on. Gives each of those, with the card that had it.
 */
export function changeAliases(
	db: Database,
	id: number,
	texts: readonly string[],
	language: SpokenLanguage,
	{ mine = false }: { mine?: boolean } = {},
): { word: string; label: string }[] {
	return db.transaction(() => {
		const { conceptId, label, aliases: had } = cardInBank(db, id);
		const has = new Set([label, ...had].map((word) => compared(word, language)));
		const isNew = (word: string) => !has.has(compared(word, language));
		const asked = aliasesOf([label, ...texts], language);
		const added = asked.filter(isNew);
		const taken = (mine ? added : []).flatMap((word) => {
			const other = namesake(db, word, conceptId, language);
			if (other !== undefined) {
				throw new Refused("alreadyInBank", { label: other.label });
			}
			return claim(db, word, conceptId, language).map((holder) => {
				// A person moved it: it is no word of the other card any more.
				changeConceptAliases(db, holder.conceptId, holder.aliases, language);
				return { word, label: holder.label };
			});
		});
		const free = new Set(freeOf(db, added, conceptId, language));
		const aliases = asked.filter((word) => !isNew(word) || free.has(word));
		writeAliases(db, id, aliases, language);
		changeConceptAliases(db, conceptId, aliases, language);
		return taken;
	});
}

/**
 * Calls a concept `label`, and takes that name from the cards that had it among their other words. A concept of that name
 * without a card gives it up: no word has a "#", so nothing said ever leads there again.
 */
function callConcept(db: Database, id: number, label: string, language: SpokenLanguage): void {
	claim(db, label, id, language);
	const values = { id, normal: compared(label, language) };
	db.run("UPDATE concepts SET normal = normal || '#' || id WHERE normal = :normal AND id <> :id", values);
	db.run("UPDATE concepts SET label = :label, normal = :normal WHERE id = :id", { ...values, label });
}

/**
 * Changes what one says for a card, and so the word under its picture. What was said before still shows it, so that a
 * habit or a favourite goes on working. The name of another card is refused: see `takeName`.
 */
export function renameCard(db: Database, id: number, text: string, language: SpokenLanguage): void {
	db.transaction(() => {
		const { conceptId, aliases, source } = cardInBank(db, id);
		const label = labelOf(text, language);
		const other = namesake(db, label, conceptId, language);
		if (other !== undefined) {
			// The credit of a pictogram goes with its own card.
			throw source === "arasaac" ? new Refused("alreadyInBank", { label: other.label }) : new NameTaken(other.label);
		}
		callConcept(db, conceptId, label, language);
		changeAliases(db, id, aliases, language);
	});
}

/**
 * Puts the picture of card `id` in the place of the one of the card called `text`: a person gives the first the name of
 * the second. One card is left of the two, and what led to either leads to it. Gives it, its `label`, and those it
 * replaces: put back in that order, each has its own words again.
 */
export function takeName(
	db: Database,
	id: number,
	text: string,
	by: string,
	language: SpokenLanguage,
): { added: number; label: string; removed: number[] } {
	return db.transaction(() => {
		const { conceptId, aliases, pictureId, crop, source, candidateId, recipeVersion } = cardInBank(db, id);
		const other = namesake(db, text, conceptId, language);
		if (other === undefined || source === "arasaac") {
			throw new Refused("gone");
		}
		archiveCard(db, id);
		changeConceptAliases(db, other.conceptId, [...other.aliases, ...aliases], language);
		const added = addCard(
			db,
			{
				conceptId: other.conceptId,
				pictureId,
				crop,
				source,
				candidateId: candidateId ?? undefined,
				recipeVersion: recipeVersion ?? undefined,
				by,
				replace: true,
			},
			language,
		);
		return { added, label: other.label, removed: [id, other.id] };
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
		changeConceptAliases(db, id, freeOf(db, aliases, id, language), language);
	}
}
