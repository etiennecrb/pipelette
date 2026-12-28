// What the studio's routes share: what every page is drawn with, and what a page shows of the pictures being made.

import { createHash } from "node:crypto";
import { activeCard, activeCards, type Concept, type Crop, cardsTakenOut } from "../../bank/bank.ts";
import { Refused } from "../../bank/refused.ts";
import {
	type Batch,
	batchesOf,
	type Candidate,
	candidateOf,
	candidatesOf,
	openBatches,
	toChoose,
	toReview,
} from "../../generate/batches.ts";
import { starterFits } from "../../generate/likeness.ts";
import { type Slot, slotsOf } from "../../generate/slots.ts";
import { currentRecipe, type Recipe, starterConcepts } from "../../recipe/recipes.ts";
import { keptFrom, sceneRead, shownIn } from "../../recipe/wording.ts";
import type { Language } from "../../shared/language.ts";
import { compared } from "../../shared/speech/index.ts";
import type { Shown } from "../../ui/picture.tsx";
import type { Frame } from "../../ui/studio/layout.tsx";
import type { StarterView } from "../../ui/studio/others.tsx";
import type { BatchView, Idea, ReviewView } from "../../ui/studio/review.tsx";
import { type Context, field, idOf } from "../http.ts";
import type { Services } from "../services.ts";

/** The form of a request, with every value of a name that comes several times. */
export const formOf = (c: Context): Promise<Record<string, unknown>> => c.req.parseBody({ all: true });

/** Every value a form gives `name`, the empty ones left out. */
export function listOf(form: Record<string, unknown>, name: string): string[] {
	const value = form[name];
	return (Array.isArray(value) ? value : [value]).filter((one) => typeof one === "string" && one !== "");
}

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

	function shownPicture(id: number | null | undefined): Shown | undefined {
		if (id == null) {
			return undefined;
		}
		return db.get<Shown>("SELECT id AS pictureId, width, height FROM pictures WHERE id = :id", { id });
	}

	function batchView(batch: Batch, language: Language): BatchView {
		const from = batch.modelId ?? (batch.parentId === null ? null : candidateOf(db, batch.parentId)?.pictureId);
		return {
			batch,
			candidates: candidatesOf(db, batch.id).map((candidate: Candidate) => ({
				...candidate,
				shown: shownPicture(candidate.pictureId),
			})),
			asked: batch.asked === null ? undefined : sceneRead(db, language, batch.asked),
			before: shownPicture(from),
		};
	}

	/** The ideas for a concept that nobody decided on, whatever they are at, since a person was last done with it. */
	function openSlots(c: Context, conceptId: number): Idea[] {
		return openBatches(db, conceptId)
			.flatMap((batch) => slotsOf(batchView(batch, c.get("language"))))
			.filter(({ shot }) => shot?.decision == null);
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

	function reviewOf(concept: Concept, language: Language): ReviewView {
		const batches = batchesOf(db, concept.id).map((batch) => batchView(batch, language));
		const versions = new Map<string, string>();
		for (const view of batches) {
			versions.set(`head-${view.batch.id}`, short([view.batch.state, view.batch.problem]));
			for (const slot of slotsOf(view)) {
				versions.set(slot.id, versionOf(slot));
			}
		}
		return {
			concept,
			card: activeCard(db, concept.id),
			batches,
			more: harness.moreFor(concept.id),
			hasPhoto: batches.some(({ batch }) => batch.photoId !== null),
			canDraw: harness.images !== undefined && isStarted(),
			waiting: toReview(db).some(({ id }) => id === concept.id),
			limit: spending.limit,
			versions,
		};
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
		};
	}

	/** The people a form chose to be with the child. */
	const companyIn = (form: Record<string, unknown>) => ({
		adult: idOf(listOf(form, "adult")[0]),
		sibling: idOf(listOf(form, "sibling")[0]),
	});

	return {
		spoken,
		shown,
		kept,
		frameOf,
		shownPicture,
		batchView,
		openSlots,
		isStarted,
		recipeNow,
		reviewOf,
		starterView,
		companyIn,
	};
}
