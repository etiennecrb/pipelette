// The places of a family's pictures. A place looks the same each time, as the clothes and the people do: the forest one
// walks in is the forest of the card "la forêt". The writer describes a place once, then only names it.

import { Refused } from "../bank/refused.ts";
import type { Database } from "../db/database.ts";
import { comparedName, type SpokenLanguage } from "../shared/speech/index.ts";
import { starterConcepts } from "./recipes.ts";

export type Place = { name: string; description: string };
export type KeptPlace = Place & { id: number };

/** More would be a long read for the writer, who is told them all. */
export const PLACES_MAX = 40;
export const PLACE_NAME_MAX = 40;
export const PLACE_LOOKS_MAX = 300;

const PLACE = /\{(p)lace(?:_(\d+))?\}/gi;

const line = (text: string) => text.replaceAll(/\s+/g, " ").trim();

export function places(db: Database): KeptPlace[] {
	return db.all<KeptPlace>("SELECT id, name, description FROM places WHERE removed_at IS NULL ORDER BY id");
}

const same = (language: SpokenLanguage, name: string) => {
	const normal = comparedName(name, language);
	return (place: Place) => comparedName(place.name, language) === normal;
};

/** Every place whose look is known: the family's, then those of the starter's scenes. */
export function knownPlaces(db: Database, language: SpokenLanguage): Place[] {
	const kept: Place[] = places(db).map(({ name, description }) => ({ name, description }));
	const ofTheStarter = starterConcepts(language).flatMap(({ label, place }) =>
		place === undefined || kept.some(same(language, label)) ? [] : [{ name: label, description: place }],
	);
	return [...kept, ...ofTheStarter];
}

/** The place a writer named, as it is known, or as it was just described. None when it says too little, or too much. */
export function placeNamed(db: Database, language: SpokenLanguage, given: Place | undefined): Place | undefined {
	const [name, description] = [line(given?.name ?? ""), line(given?.description ?? "")];
	const known = name === "" ? undefined : knownPlaces(db, language).find(same(language, name));
	if (known !== undefined) {
		return known;
	}
	const fits = name.length <= PLACE_NAME_MAX && description.length <= PLACE_LOOKS_MAX;
	return name !== "" && description !== "" && fits ? { name, description } : undefined;
}

/** Remembers a place, or finds it, and gives its number. */
export function keepPlace(db: Database, language: SpokenLanguage, place: Place): number {
	const { name, description } = place;
	return places(db).find(same(language, name))?.id ?? insert(db, { name, description });
}

const insert = (db: Database, place: Place) =>
	db.insert("INSERT INTO places (name, description, created_at) VALUES (:name, :description, :now)", {
		...place,
		now: new Date().toISOString(),
	});

/** Makes `given` the places of the family. One left out is forgotten, but the scenes that have it keep its look. */
export function changePlaces(db: Database, given: readonly (Place & { id: number | undefined })[]): void {
	const kept = given.map(({ id, name, description }) => ({ id, name: line(name), description: line(description) }));
	const said = kept.every(
		({ name, description }) =>
			name !== "" && name.length <= PLACE_NAME_MAX && description !== "" && description.length <= PLACE_LOOKS_MAX,
	);
	if (!said || kept.length > PLACES_MAX) {
		throw new Refused("placesMissing", { max: PLACES_MAX });
	}
	db.transaction(() => {
		for (const { id } of places(db).filter((place) => !kept.some((one) => one.id === place.id))) {
			db.run("UPDATE places SET removed_at = :now WHERE id = :id", { id, now: new Date().toISOString() });
		}
		for (const { id, ...place } of kept) {
			if (id !== undefined && places(db).some((one) => one.id === id)) {
				db.run("UPDATE places SET name = :name, description = :description WHERE id = :id", { id, ...place });
			} else {
				insert(db, place);
			}
		}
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

/** `scene` with no place chosen, as the writer writes it, and the place it had. */
export function withoutPlace(db: Database, scene: string): { scene: string; place?: Place } {
	const place = placeIn(db, scene);
	return { scene: scene.replaceAll(PLACE, "{$1lace}"), ...(place === undefined ? {} : { place }) };
}

/** The place a scene has, one the family has since removed included. */
export function placeIn(db: Database, scene: string): Place | undefined {
	const id = [...scene.matchAll(PLACE)].find(([, , number]) => number !== undefined)?.[2];
	return id === undefined
		? undefined
		: db.get<Place>("SELECT name, description FROM places WHERE id = :id", { id: Number(id) });
}

/** `scene` as it is drawn and checked, its place described. */
export const placed = (db: Database, scene: string): string =>
	describePlace(scene, placeIn(db, scene)?.description ?? "the place");
