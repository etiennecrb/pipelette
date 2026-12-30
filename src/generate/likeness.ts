// Whether a picture still shows the family and its places as they are described today. One drawn before the child, an
// adult or a place changed shows another: it is offered again with the same scene, drawn anew (`Harness.restage`).

import { activeCards, type Card } from "../bank/bank.ts";
import { pictureOf } from "../bank/pictures.ts";
import { Refused } from "../bank/refused.ts";
import type { Database } from "../db/database.ts";
import { englishOf, saysTheSame } from "../recipe/english.ts";
import { meantBy } from "../recipe/kin.ts";
import { familyPlace, hasPlace, type KeptPlace, knownPlace, type Place, placeIn } from "../recipe/places.ts";
import { type CheckedScene, clothesIn, peopleIn, relativesIn, sceneOf } from "../recipe/prompt.ts";
import {
	type Character,
	currentRecipe,
	hasStarterPortrait,
	type Recipe,
	type Relative,
	ROLES,
	type Role,
	recipes,
	recipeVersion,
	type StarterConcept,
	starterConcepts,
	starterFamily,
	starterPicture,
	starterRecipe,
} from "../recipe/recipes.ts";
import { generic } from "../recipe/wording.ts";
import { onOneLine } from "../shared/language.ts";
import { compared, comparedName, type SpokenLanguage } from "../shared/speech/index.ts";
import {
	batchOf,
	type Candidate,
	candidateOf,
	candidatesOf,
	isEdit,
	isFromGiven,
	openBatches,
	sceneById,
} from "./batches.ts";

const line = (text: string) => onOneLine(text).toLowerCase();

/** The starter's concepts that one of `words` is the name of, in the order of the words. */
function named(words: readonly string[], language: SpokenLanguage, same: typeof compared): StarterConcept[] {
	const byName = new Map(starterConcepts(language).map((starter) => [same(starter.label, language), starter]));
	return words.flatMap((word) => byName.get(same(word, language)) ?? []);
}

/** The concept that ships for the first of `words` that is the name of one of the starter's. */
export const starterFor = (words: readonly string[], language: SpokenLanguage): StarterConcept | undefined =>
	named(words, language, compared)[0];

/** Those whose own picture may be for what has `words`: a name may have another article there, or none. */
export const startersOf = (words: readonly string[], language: SpokenLanguage): StarterConcept[] => [
	...new Set(named(words, language, comparedName)),
];

/** The adult of `character` who looks like the one a starter's picture shows. */
export function starterAdultIn(db: Database, character: Character, { adult }: StarterConcept): Relative | undefined {
	const shown = starterFamily("en").find(({ id }) => id === adult);
	return shown && character.adults.find(({ description }) => saysTheSame(db, description, shown.description));
}

/** The adult of `character` who takes their place when the picture is drawn again: a mother for a mother, if there is one. */
export function adultInsteadOf(db: Database, character: Character, concept: StarterConcept): number | undefined {
	const shown = starterFamily("en").find(({ id }) => id === concept.adult);
	return (starterAdultIn(db, character, concept) ?? (shown && meantBy(shown.name, "adult", character.adults)[0]))?.id;
}

const sameChild = (db: Database, scene: CheckedScene, one: Character, other: Character) =>
	saysTheSame(db, one.description, other.description) &&
	one.pronoun === other.pronoun &&
	line(clothesIn(scene, one)) === line(clothesIn(scene, other));

/** Whether `one` has a picture drawn from what the family gave: whatever showed them by the same words shows another. */
const hasOwnLook = (db: Database, one: { pictureId?: number | null | undefined }): boolean =>
	one.pictureId != null && isFromGiven(db, one.pictureId);

/** The place of each of the starter's scenes, by what it says whoever is in it. It describes that place in full. */
const SCENE_PLACES = new Map<SpokenLanguage, ReadonlyMap<string, Place>>();

function scenePlaces(language: SpokenLanguage): ReadonlyMap<string, Place> {
	const known = SCENE_PLACES.get(language);
	if (known !== undefined) {
		return known;
	}
	const starters = starterConcepts(language);
	const found = starters.flatMap((starter) => {
		const { label, at = label, former = [] } = starter;
		const look = starters.find((one) => one.label === at)?.place;
		return [...former, starter].flatMap(({ scene, place: description = look }): [string, Place][] =>
			description === undefined ? [] : [[generic(scene), { name: at, description }]],
		);
	});
	const all = new Map(found);
	SCENE_PLACES.set(language, all);
	return all;
}

/** The place where `scene` happens when it is one of the starter's, which names none. */
export const starterPlace = (scene: string, language: SpokenLanguage): Place | undefined =>
	scenePlaces(language).get(generic(scene));

/** The place where `scene` happens: the one it names, or describes when it is one of the starter's. */
export const placeOfScene = (db: Database, scene: string, language: SpokenLanguage): Place | undefined =>
	placeIn(db, scene) ?? starterPlace(scene, language);

/**
 * The family's own place where a starter's scene happens, when it has one of that name. `isOther`: it looks otherwise
 * than the scene says.
 */
export function ownPlaceOf(
	db: Database,
	scene: string,
	language: SpokenLanguage,
): { place: KeptPlace; isOther: boolean } | undefined {
	const said = starterPlace(scene, language);
	const place = said && familyPlace(db, language, said.name);
	return place && { place, isOther: !saysTheSame(db, place.description, said.description) || hasOwnLook(db, place) };
}

/** Whether the ready picture of a starter's concept shows this family: its own child and place, and an adult it still has. */
export function starterFits(db: Database, concept: StarterConcept, language: SpokenLanguage): boolean {
	const character = currentRecipe(db)?.character;
	if (concept.picture === undefined || character === undefined || ownPlaceOf(db, concept.scene, language)?.isOther) {
		return false;
	}
	if (!concept.child) {
		return true;
	}
	const scene = sceneOf(concept.label, concept.scene, true);
	const adult = starterAdultIn(db, character, concept);
	return (
		hasStarterPortrait(db) &&
		sameChild(db, scene, starterRecipe().character, character) &&
		(concept.adult === undefined || (adult !== undefined && !hasOwnLook(db, adult)))
	);
}

/** Where a card's picture comes from, when it is known: the scene it can be drawn from again. */
export type Origin = { scene: CheckedScene; starter?: StarterConcept; candidate?: Candidate };

/** `scene` as it may be drawn for `label`, or `undefined`: a card may have been given a word a child is never drawn for. */
function drawableAs(label: string, text: string, withCharacter: boolean): CheckedScene | undefined {
	try {
		return sceneOf(label, text, withCharacter);
	} catch (error) {
		if (error instanceof Refused) {
			return undefined;
		}
		throw error;
	}
}

/**
 * What `card` came with, from the app: of the concepts its words name, as it may have the name of another one by now, that
 * whose picture it has. An update may have brought that one another picture and another scene: it is then as it was.
 */
function starterOn(db: Database, card: Card, language: SpokenLanguage): StarterConcept | undefined {
	const all = startersOf([card.label, ...card.aliases], language);
	const [first] = all;
	if (all.length < 2 && first?.former === undefined) {
		return first;
	}
	const data = pictureOf(db, card.pictureId)?.data ?? new Uint8Array();
	const isOn = ({ picture }: StarterConcept) =>
		picture !== undefined && Buffer.compare(data, starterPicture(picture)) === 0;
	// A bank from before an update has the scene of then.
	const isKept = ({ scene }: { scene: string }) =>
		db.get("SELECT 1 FROM scenes WHERE text = :scene", { scene }) !== undefined;
	const [before] = all.flatMap((one) => (one.former ?? []).filter(isKept).map((then) => ({ ...one, ...then })));
	return all.find(isOn) ?? before ?? first;
}

export function originOf(db: Database, card: Card, language: SpokenLanguage): Origin | undefined {
	if (card.source === "starter") {
		const starter = starterOn(db, card, language);
		const scene = starter && drawableAs(card.label, starter.scene, starter.child);
		return scene && { scene, starter };
	}
	const candidate = card.candidateId === null ? undefined : candidateOf(db, card.candidateId);
	const row = candidate === undefined || candidate.sceneId === null ? undefined : sceneById(db, candidate.sceneId);
	const scene = row && drawableAs(card.label, row.text, row.withCharacter);
	return scene && { scene, candidate };
}

/** The place `card` shows, as it is known today. */
export function placeShown(db: Database, card: Card, language: SpokenLanguage): Place | undefined {
	const place = placeOfScene(db, originOf(db, card, language)?.scene.text ?? "", language);
	return place && knownPlace(db, language, place.name);
}

/**
 * What a card's picture, which is `first`'s, was first drawn from. A change to one thing keeps everyone as they were,
 * whatever the family is by then: it is the picture it started from, `pictureId`, that says who is in it. `people` has the
 * requests of its changes too, for whom one of them brought in. Both are on one `line`, for `said`.
 */
function drawnFrom(
	db: Database,
	card: Card,
	first: Candidate | undefined,
): Pick<Candidate, "prompt" | "sent" | "pictureId"> & { people: string; version: number | null } {
	const changes: string[] = [];
	let candidate = first;
	let batch = candidate === undefined ? undefined : batchOf(db, candidate.batchId);
	while (batch !== undefined && isEdit(batch) && batch.parentId !== null) {
		changes.push(candidate?.prompt ?? "");
		candidate = candidateOf(db, batch.parentId);
		batch = candidate === undefined ? undefined : batchOf(db, candidate.batchId);
	}
	// A change to a picture that came with the app says nothing of who is in it.
	const { prompt: asked = null, sent = {} } = batch === undefined || isEdit(batch) ? {} : (candidate ?? {});
	const prompt = asked === null ? null : line(asked);
	const people = [prompt, ...changes.map(line)].join(" ");
	const pictureId = candidate?.pictureId ?? null;
	return { prompt, people, sent, pictureId, version: batch?.recipeVersion ?? card.recipeVersion };
}

/** Whether `prompt` described someone or a place in today's words, as they were typed or in English. */
const said = (db: Database, prompt: string, description: string): boolean =>
	prompt.includes(line(description)) || prompt.includes(line(englishOf(db, description)));

/**
 * Whether `card` shows the family and its place as they are. An uploaded picture does: the family chose what is in it.
 * `now` and `versionAt` are for who asks about many cards: every recipe is read once.
 */
export function cardFits(
	db: Database,
	card: Card,
	language: SpokenLanguage,
	now: Recipe | undefined = currentRecipe(db),
	versionAt = (version: number) => recipeVersion(db, version),
): boolean {
	const origin = originOf(db, card, language);
	if (origin === undefined || now === undefined) {
		return true;
	}
	const { scene, starter } = origin;
	if (starter !== undefined) {
		return starterFits(db, starter, language);
	}
	const { prompt, people: described, sent, pictureId, version } = drawnFrom(db, card, origin.candidate);
	const place = placeIn(db, scene.text);
	if (prompt !== null && place !== undefined && !said(db, prompt, place.description)) {
		return false;
	}
	// Drawn here from a scene that comes with the app: it shows the place the app describes.
	if (ownPlaceOf(db, scene.text, language)?.isOther) {
		return false;
	}
	// Another picture was chosen since the one it was drawn from, be it the one a place's own card lent. A first one, of
	// the same words, is no change, unless the family gave what it was drawn from: these words did not say all of it.
	const chosen = [["place", place] as const, ...(scene.withCharacter ? peopleIn(scene.text, now.character) : [])];
	const isOther = (word: string, id: number) =>
		sent[word] === undefined ? pictureId !== null && pictureId < id && isFromGiven(db, id) : sent[word] !== id;
	if (chosen.some(([word, one]) => one?.pictureId != null && isOther(word, one.pictureId))) {
		return false;
	}
	const then = version === null ? undefined : versionAt(version);
	/** Whether the picture shows `person` as they are: its request says so, or else the family it was made for. */
	const shows = (role: Role, { id, description }: Relative) =>
		prompt === null
			? then?.character[`${role}s`].some((one) => one.id === id && saysTheSame(db, one.description, description))
			: said(db, described, description);
	return (
		!scene.withCharacter ||
		then === undefined ||
		(then.referenceId === now.referenceId &&
			sameChild(db, scene, then.character, now.character) &&
			ROLES.every((role) => {
				const people = now.character[`${role}s`];
				const there = relativesIn(role, scene.text);
				const isAlone = people.every(({ id }) => there.includes(id));
				// One who left the family is in no new picture, unless there is nobody to take their place. One nobody ever
				// described may look like anybody.
				return there.every((id) => {
					const person = people.find((one) => one.id === id || id === undefined);
					return person === undefined ? id === undefined || isAlone : shows(role, person);
				});
			}))
	);
}

/** Whether there is anything of the family's in `scene` that another drawing would show as it is today. */
export const canRefresh = ({ text, withCharacter }: Pick<CheckedScene, "text" | "withCharacter">): boolean =>
	withCharacter || hasPlace(text);

/**
 * Whether the picture of `card` was drawn again, or is being, as the family and its place are today, and waits for a
 * person: another would be paid for twice. It is told as it will be once it is the card's.
 */
function isUpdated(
	db: Database,
	card: Card,
	language: SpokenLanguage,
	now: Recipe | undefined,
	versionAt: (version: number) => Recipe | undefined,
): boolean {
	return openBatches(db, card.conceptId)
		.filter((batch) => batch.modelId !== null && !isEdit(batch))
		.some(({ id, state, recipeVersion }) => {
			const candidates = candidatesOf(db, id);
			const waiting = candidates.filter(
				({ decision, pictureId }) => decision === null && (pictureId !== null || state !== "done"),
			);
			const drawn = { ...card, source: "candidate", recipeVersion } as const;
			// One that has just begun has none yet.
			return (
				candidates.length === 0 ||
				waiting.some((one) => cardFits(db, { ...drawn, candidateId: one.id }, language, now, versionAt))
			);
		});
}

/** The cards that show the family, or a place, as it was before, and whose new picture is not there yet. */
export function outdatedCards(db: Database, language: SpokenLanguage, cards = activeCards(db)): Card[] {
	const now = currentRecipe(db);
	const versions = new Map(recipes(db).map((one) => [one.version, one]));
	const versionAt = (version: number) => versions.get(version);
	return cards.filter(
		(card) => !cardFits(db, card, language, now, versionAt) && !isUpdated(db, card, language, now, versionAt),
	);
}
