// The places of a family's pictures. A place looks the same each time, as the clothes and the people do: the forest one
// walks in is the forest of the card "la forêt". The writer describes a place once, then only names it.

import { Refused } from "../bank/refused.ts";
import type { Database } from "../db/database.ts";
import { onOneLine } from "../shared/language.ts";
import { isCalled, type SpokenLanguage } from "../shared/speech/index.ts";
import { starterConcepts } from "./recipes.ts";

export type Place = { name: string; description: string };
/** `pictureId` is the picture of it that whatever happens there is drawn from, once one was chosen. */
export type KeptPlace = Place & { id: number; pictureId: number | null };

/** More would be a long read for the writer, who is told them all. */
export const PLACES_MAX = 40;
export const PLACE_NAME_MAX = 40;
export const PLACE_LOOKS_MAX = 300;

const PLACE = /\{(p)lace(?:_(\d+))?\}/gi;

const PLACES = "SELECT id, name, description, picture_id AS pictureId FROM places";

export function places(db: Database): KeptPlace[] {
	return db.all<KeptPlace>(`${PLACES} WHERE removed_at IS NULL ORDER BY id`);
}

/** The one of `all` that has that name, when there is one. */
function named<One extends Place>(all: readonly One[], name: string, language: SpokenLanguage): One | undefined {
	const isIt = isCalled(name, language);
	return all.find((place) => isIt(place.name));
}

/** The family's own place of that name, when it has one. */
export const familyPlace = (db: Database, language: SpokenLanguage, name: string): KeptPlace | undefined =>
	named(places(db), name, language);

/** Every place whose look is known: the family's, then those of the starter's scenes. */
export function knownPlaces(db: Database, language: SpokenLanguage): Place[] {
	const kept: Place[] = places(db).map(({ name, description }) => ({ name, description }));
	const ofTheStarter = starterConcepts(language).flatMap(({ label, place }) =>
		place === undefined || named(kept, label, language) !== undefined ? [] : [{ name: label, description: place }],
	);
	return [...kept, ...ofTheStarter];
}

/** The place of that name whose look is known, when there is one. */
export const knownPlace = (db: Database, language: SpokenLanguage, name: string): Place | undefined =>
	onOneLine(name) === "" ? undefined : named(knownPlaces(db, language), name, language);

/** The place a writer named, as it is known, or as it was just described. None when it says too little, or too much. */
export function placeNamed(db: Database, language: SpokenLanguage, given: Place | undefined): Place | undefined {
	const [name, description] = [onOneLine(given?.name ?? ""), onOneLine(given?.description ?? "")];
	const known = knownPlace(db, language, name);
	if (known !== undefined) {
		return known;
	}
	const fits = name.length <= PLACE_NAME_MAX && description.length <= PLACE_LOOKS_MAX;
	return name !== "" && description !== "" && fits ? { name, description } : undefined;
}

/** Remembers a place, or finds it, and gives its number. */
export function keepPlace(db: Database, language: SpokenLanguage, place: Place): number {
	const { name, description } = place;
	return familyPlace(db, language, name)?.id ?? insert(db, { name, description });
}

const insert = (db: Database, place: Place) =>
	db.insert("INSERT INTO places (name, description, created_at) VALUES (:name, :description, :now)", {
		...place,
		now: new Date().toISOString(),
	});

/**
 * Writes one place of the family, a new one when it has no `id`, and gives its number. Its picture stays when none is
 * given, and goes when that is `null`.
 */
export function changePlace(
	db: Database,
	id: number | undefined,
	given: Place & { pictureId?: number | null | undefined },
): number {
	const place = { name: onOneLine(given.name), description: onOneLine(given.description) };
	const said =
		place.name !== "" &&
		place.name.length <= PLACE_NAME_MAX &&
		place.description !== "" &&
		place.description.length <= PLACE_LOOKS_MAX;
	if (!said) {
		throw new Refused("placeMissing", { max: PLACE_LOOKS_MAX });
	}
	if (id === undefined) {
		if (places(db).length >= PLACES_MAX) {
			throw new Refused("placesMany", { max: PLACES_MAX });
		}
		return insert(db, place);
	}
	const { pictureId = places(db).find((one) => one.id === id)?.pictureId ?? null } = given;
	db.run("UPDATE places SET name = :name, description = :description, picture_id = :pictureId WHERE id = :id", {
		id,
		...place,
		pictureId,
	});
	return id;
}

/** Forgets a place. The scenes that have it keep its look. */
export function removePlace(db: Database, id: number): void {
	db.run("UPDATE places SET removed_at = :now WHERE id = :id AND removed_at IS NULL", {
		id,
		now: new Date().toISOString(),
	});
}

/** `scene` with `description` where it names its place. */
export const describePlace = (scene: string, description: string): string =>
	scene.replaceAll(PLACE, (_, first: string) =>
		first === "P" ? description.charAt(0).toUpperCase() + description.slice(1) : description,
	);

export const hasPlace = (scene: string): boolean => scene.search(PLACE) >= 0;

/** `scene` with place `id` in it. */
export const withPlace = (scene: string, id: number): string => scene.replaceAll(PLACE, `{$1lace_${id}}`);

/** `scene` with no place chosen, as the writer writes it. */
export const withAnyPlace = (scene: string): string => scene.replaceAll(PLACE, "{$1lace}");

/** The same, and the place it had. */
export function withoutPlace(db: Database, scene: string): { scene: string; place?: Place } {
	const place = placeIn(db, scene);
	return { scene: withAnyPlace(scene), ...(place === undefined ? {} : { place }) };
}

/** The number of the place a scene has, once it is known. */
export function placeNumber(scene: string): number | undefined {
	const id = [...scene.matchAll(PLACE)].find(([, , number]) => number !== undefined)?.[2];
	return id === undefined ? undefined : Number(id);
}

/** The place a scene has, one the family has since removed included. */
export function placeIn(db: Database, scene: string): KeptPlace | undefined {
	const id = placeNumber(scene);
	return id === undefined ? undefined : db.get<KeptPlace>(`${PLACES} WHERE id = :id`, { id });
}

/** `text`, which a writer wrote again from `scene`, with the place that one has, or `somewhere` when it has none. */
export function withPlaceOf(scene: string, text: string, somewhere = "the place"): string {
	const id = placeNumber(scene);
	return id === undefined ? describePlace(text, somewhere) : withPlace(text, id);
}

/** `scene` as it is drawn and checked, its place described, in the words `told` makes of what a person typed. */
export const placed = (db: Database, scene: string, told = (text: string) => text): string =>
	describePlace(scene, told(placeIn(db, scene)?.description ?? "the place"));
