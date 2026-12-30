// The picture of each person of the family and of each place, which goes with every request that shows them: from words
// alone, a model gives them another face, and another sofa, each time.

import { activeCards } from "../bank/bank.ts";
import { keepPicture } from "../bank/pictures.ts";
import type { Database } from "../db/database.ts";
import { type KeptPlace, placeIn, places } from "../recipe/places.ts";
import { castOf, peopleIn, type Scene } from "../recipe/prompt.ts";
import {
	type Character,
	currentRecipe,
	type StarterConcept,
	starterConcepts,
	starterPicture,
} from "../recipe/recipes.ts";
import { isCalled, type SpokenLanguage } from "../shared/speech/index.ts";
import { type About, wasProposed } from "./batches.ts";
import { cardFits, originOf, ownPlaceOf, starterAdultIn, starterPlace } from "./likeness.ts";

/**
 * The picture of `place` that goes with what is drawn there: the one its family chose, or else that of its own card when
 * nobody is on it. `drawn` is the card one draws: the place's own does not start from itself, or its scene would be copied.
 */
export function placePicture(
	db: Database,
	language: SpokenLanguage,
	place: KeptPlace,
	drawn?: string,
): number | undefined {
	const isIt = isCalled(place.name, language);
	if (place.pictureId !== null || (drawn !== undefined && isIt(drawn))) {
		return place.pictureId ?? undefined;
	}
	return activeCards(db, "place").find((card) => {
		const origin = isIt(card.label) ? originOf(db, card, language) : undefined;
		if (origin === undefined || origin.scene.withCharacter) {
			return false;
		}
		const { text } = origin.scene;
		const named = placeIn(db, text);
		// A scene that comes with the app names no place, and its card may have been given the name of another one.
		const isOfIt = named === undefined ? isIt(starterPlace(text, language)?.name ?? "") : named.id === place.id;
		return isOfIt && cardFits(db, card, language);
	})?.pictureId;
}

/**
 * The pictures of the family and of the place that go with the request for `scene`, by the words it has for them, at
 * most as many as there is `room` for. Whoever is left out is still described. `label` is that of the card one draws.
 */
export function portraitsIn(
	db: Database,
	language: SpokenLanguage,
	{ text, withCharacter }: Scene,
	{ character, label, room }: { character: Character; label: string; room: number },
): Map<string, number> {
	const place = placeIn(db, text);
	const there = place && placePicture(db, language, place, label);
	const people = withCharacter ? [...peopleIn(text, character)] : [];
	const theirs = people.flatMap(([word, { pictureId }]): [string, number][] =>
		pictureId === undefined ? [] : [[word, pictureId]],
	);
	return new Map(there === undefined ? theirs.slice(0, room) : [...theirs.slice(0, room - 1), ["place", there]]);
}

/**
 * A page that shows whom or what one looks for: a picture that comes with the app, which has the same person or the same
 * place as its others, or else the last one that was drawn here.
 */
function pageThat(
	db: Database,
	language: SpokenLanguage,
	shows: { ready: (concept: StarterConcept) => boolean; drawn: (scene: Scene) => boolean },
): number | undefined {
	const { picture } = starterConcepts(language).find((one) => one.picture !== undefined && shows.ready(one)) ?? {};
	if (picture !== undefined) {
		return keepPicture(db, "starter", starterPicture(picture));
	}
	const latest = activeCards(db).sort((one, other) => other.id - one.id);
	return latest.find((card) => {
		const { scene, starter } = originOf(db, card, language) ?? {};
		return scene !== undefined && starter === undefined && shows.drawn(scene) && cardFits(db, card, language);
	})?.pictureId;
}

function pageOfPlace(db: Database, language: SpokenLanguage, id: number): number | undefined {
	const place = places(db).find((one) => one.id === id);
	if (place === undefined || placePicture(db, language, place) !== undefined) {
		return undefined;
	}
	const isIt = isCalled(place.name, language);
	return pageThat(db, language, {
		ready: (concept) =>
			concept.place !== undefined && isIt(concept.label) && !ownPlaceOf(db, concept.scene, language)?.isOther,
		drawn: ({ text }) => placeIn(db, text)?.id === id,
	});
}

function pageOfPerson(
	db: Database,
	language: SpokenLanguage,
	role: Exclude<About["subject"], "place">,
	id: number,
): number | undefined {
	const character = currentRecipe(db)?.character;
	const person = character?.[`${role}s`].find((one) => one.id === id);
	if (character === undefined || person === undefined || person.pictureId !== undefined) {
		return undefined;
	}
	return pageThat(db, language, {
		ready: (concept) => role === "adult" && starterAdultIn(db, character, concept)?.id === id,
		// Nobody else of the family is there with the child, who could be taken for them.
		drawn: ({ text, withCharacter }) => {
			const { adult, sibling } = castOf(text);
			const [one] = role === "adult" ? adult : sibling;
			return withCharacter && adult.length + sibling.length === 1 && one === id;
		},
	});
}

/**
 * A page that shows `about` already, for the first pictures proposed to be of whom, and of where, the child knows. The
 * next ones are drawn from the words alone, or they would be the same again.
 */
export function pageWith(db: Database, language: SpokenLanguage, about: About): number | undefined {
	const { subject, id } = about;
	if (wasProposed(db, about)) {
		return undefined;
	}
	return subject === "place" ? pageOfPlace(db, language, id) : pageOfPerson(db, language, subject, id);
}
