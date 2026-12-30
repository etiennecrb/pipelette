// What the studio's routes share: what every page is drawn with, and what a page shows of the pictures being made.

import { createHash } from "node:crypto";
import { activeCards, type Card, type Crop, cardsTakenOut } from "../../bank/bank.ts";
import { Refused } from "../../bank/refused.ts";
import {
	type Batch,
	type Candidate,
	type Company,
	candidatesOf,
	openBatches,
	suggestionOf,
	toChoose,
	toReview,
} from "../../generate/batches.ts";
import type { Order } from "../../generate/harness.ts";
import { starterFits } from "../../generate/likeness.ts";
import { type Slot, slotsOf } from "../../generate/slots.ts";
import { neverWithAChild, takesClothesOff } from "../../recipe/decency.ts";
import { knownPlaces, type Place, placeNamed } from "../../recipe/places.ts";
import { currentRecipe, type Recipe, ROLES, starterConcepts } from "../../recipe/recipes.ts";
import { keptFrom, sceneRead, shownIn } from "../../recipe/wording.ts";
import type { Language } from "../../shared/language.ts";
import { compared } from "../../shared/speech/index.ts";
import type { Shown } from "../../ui/picture.tsx";
import type { Choices } from "../../ui/studio/company.tsx";
import type { Frame } from "../../ui/studio/layout.tsx";
import type { BatchView, Idea } from "../../ui/studio/review.tsx";
import type { StarterView } from "../../ui/studio/starter.tsx";
import { type Context, field, idOf } from "../http.ts";
import type { Services } from "../services.ts";

/** The form of a request, with every value of a name that comes several times. */
export const formOf = (c: Context): Promise<Record<string, unknown>> => c.req.parseBody({ all: true });

/** Every value a form gives `name`, the empty ones left out. */
export function listOf(form: Record<string, unknown>, name: string): string[] {
	const value = form[name];
	return (Array.isArray(value) ? value : [value]).filter((one) => typeof one === "string" && one !== "");
}

/** Every value a form gives `name`, the empty ones too: at one place in several names, they are about one thing. */
export const allOf = (form: Record<string, unknown>, name: string): string[] =>
	[form[name] ?? []].flat().map((one) => (typeof one === "string" ? one : ""));

/** The ids a form gives `name`. */
export const idsOf = (form: Record<string, unknown>, name: string): number[] =>
	listOf(form, name).flatMap((id) => idOf(id) ?? []);

/** The square a form keeps of a picture, or `undefined` when it chose none. */
export function cropFrom(form: Record<string, unknown>): Crop | undefined {
	const [x, y, size] = [field(form, "x"), field(form, "y"), field(form, "size")];
	const chosen = field(form, "whole") !== "1" && size !== "";
	return chosen ? { x: Number(x), y: Number(y), size: Number(size) } : undefined;
}

/** A few characters that change whenever `value` does. */
export const short = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 10);

/** Changes whenever what a page shows of `slot` does. */
export const versionOf = ({ step, shot, earlier }: Slot): string =>
	short([step, [shot, ...earlier].map((one) => [one?.id, one?.state, one?.decision, one?.reason, one?.problem])]);

export function pagesOf({ db, harness, spending, providers }: Services) {
	const spoken = (c: Context) => c.get("settings").spokenLanguage;

	/** A text the app keeps, as the person reads it, and what they sent, as the app keeps it. */
	const shown = (c: Context, text: string) => shownIn(db, c.get("language"), text);
	const kept = (c: Context, text: string) => keptFrom(db, c.get("language"), text);

	const frameOf = (c: Context): Frame => ({
		language: c.get("language"),
		appName: c.get("settings").appName,
		owner: c.get("owner"),
		toReview: toChoose(db).length,
		spent: { today: spending.today(), limit: spending.limit },
		fakes: Object.values(providers).includes("fake"),
	});

	/** The cards an address names, such as those to print, without those that have left the bank since. */
	function cardsNamed(c: Context): Card[] {
		const ids = new Set((c.req.queries("card") ?? []).map(idOf));
		return activeCards(db).filter(({ id }) => ids.has(id));
	}

	function shownPicture(id: number | null | undefined): Shown | undefined {
		if (id == null) {
			return undefined;
		}
		return db.get<Shown>("SELECT id AS pictureId, width, height FROM pictures WHERE id = :id", { id });
	}

	function batchView(batch: Batch, language: Language): BatchView {
		return {
			batch,
			candidates: candidatesOf(db, batch.id).map((candidate: Candidate) => ({
				...candidate,
				shown: shownPicture(candidate.pictureId),
			})),
			asked: batch.asked === null ? undefined : sceneRead(db, language, batch.asked),
		};
	}

	/**
	 * The ideas for a concept that nobody decided on, whatever they are at, since a person was last done with it.
	 * `abstract`: a sign may say it better, and nothing is drawn until a person says so.
	 */
	function openIdeas(c: Context, conceptId: number): { ideas: Idea[]; abstract: boolean } {
		const batches = openBatches(db, conceptId);
		const ideas = batches
			.flatMap((batch) => slotsOf(batchView(batch, c.get("language"))))
			.filter(({ shot }) => shot?.decision == null);
		return { ideas, abstract: suggestionOf(batches) !== undefined };
	}

	/** Whether the family has said who the child and the adults are: nothing is drawn before. */
	const isStarted = (): boolean => (currentRecipe(db)?.character.adults.length ?? 0) > 0;

	/** Who the pictures show today. Nothing but the first steps opens before there is someone (`family.tsx`). */
	function recipeNow(): Recipe {
		const recipe = currentRecipe(db);
		if (recipe === undefined) {
			throw new Refused("noRecipe");
		}
		return recipe;
	}

	/** The concepts that come with the app and that nobody had yet: neither in the bank or out of it, nor being drawn. */
	function starterView(c: Context): StarterView {
		const language = spoken(c);
		const cards = [...activeCards(db), ...cardsTakenOut(db)];
		const words = [...cards.flatMap(({ aliases }) => aliases), ...toReview(db).map(({ label }) => label)];
		const had = new Set(words.map((word) => compared(word, language)));
		const left = starterConcepts(language).filter(({ label }) => !had.has(compared(label, language)));
		const fits = new Set(left.filter((concept) => starterFits(db, concept, language)));
		return {
			ready: left.filter((concept) => fits.has(concept)),
			redraw: left.filter((concept) => concept.picture !== undefined && !fits.has(concept)),
			draw: left.filter(({ picture }) => picture === undefined),
			canDraw: harness.images !== undefined,
			costs: { redraw: harness.usualCost(1), draw: harness.usualCost(harness.ideas) },
		};
	}

	/** Whom a form chose to be with the child, and where. `at` tells the fields of one card of a list from the others'. */
	const companyIn = (form: Record<string, unknown>, at = ""): Company => ({
		adult: idsOf(form, `adult${at}`),
		sibling: idsOf(form, `sibling${at}`),
		place: field(form, `place${at}`),
	});

	/** Whom and where a picture may show, for `companyIn` to read: nothing that is refused whatever one says. */
	function choicesFor(c: Context, asked: Pick<Order, "label" | "wish" | "company">): Choices {
		const { label } = asked;
		const { character } = recipeNow();
		const named = harness.namedIn(asked);
		// A bath is in a place that has one, and nothing else is.
		const isThere = ({ name, description }: Place) =>
			neverWithAChild(`${name}, ${description}`) === neverWithAChild(label);
		// The picture of a place is of that place.
		const isAPlace = placeNamed(db, spoken(c), { name: label, description: "" }) !== undefined;
		return {
			// At the water the child is alone, and in a bath there is nobody.
			people: takesClothesOff(label)
				? []
				: ROLES.flatMap((role) =>
						character[`${role}s`].map(({ id, name }) => ({ role, id, name, named: named[role].includes(id) })),
					),
			places: isAPlace
				? []
				: knownPlaces(db, spoken(c))
						.filter(isThere)
						.map(({ name }) => name),
		};
	}

	return {
		spoken,
		shown,
		kept,
		frameOf,
		cardsNamed,
		shownPicture,
		batchView,
		openIdeas,
		isStarted,
		recipeNow,
		starterView,
		companyIn,
		choicesFor,
	};
}
