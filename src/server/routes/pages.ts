// What the studio's routes share: what every page is drawn with, and what a page shows of the pictures being made.

import { createHash } from "node:crypto";
import { activeCard, activeCards, type Concept } from "../../bank/bank.ts";
import {
	type Batch,
	batchesOf,
	type Candidate,
	candidateOf,
	candidatesOf,
	sceneById,
	toReview,
} from "../../generate/batches.ts";
import { starterFits } from "../../generate/likeness.ts";
import { type Slot, slotsOf } from "../../generate/slots.ts";
import { currentRecipe, starterConcepts } from "../../recipe/recipes.ts";
import { sceneRead } from "../../recipe/wording.ts";
import type { Language } from "../../shared/language.ts";
import { compared } from "../../shared/speech/index.ts";
import type { Shown } from "../../ui/picture.tsx";
import type { Frame } from "../../ui/studio/layout.tsx";
import type { StarterView } from "../../ui/studio/others.tsx";
import type { BatchView, ReviewView } from "../../ui/studio/review.tsx";
import { type Context, idOf } from "../http.ts";
import type { Services } from "../services.ts";

/** The form of a request, with every value of a name that comes several times. */
export const formOf = (c: Context): Promise<Record<string, unknown>> => c.req.parseBody({ all: true });

/** Every value a form gives `name`, the empty ones left out. */
export function listOf(form: Record<string, unknown>, name: string): string[] {
	const value = form[name];
	return (Array.isArray(value) ? value : [value]).filter((one) => typeof one === "string" && one !== "");
}

/** A few characters that change whenever `value` does. */
export const short = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 10);

/** Changes whenever what a page shows of `slot` does. */
export const versionOf = ({ step, shot, earlier }: Slot): string =>
	short([step, [shot, ...earlier].map((one) => [one?.id, one?.state, one?.decision, one?.reason, one?.problem])]);

export function pagesOf({ db, harness, spending, providers }: Services) {
	const spoken = (c: Context) => c.get("settings").spokenLanguage;

	const frameOf = (c: Context): Frame => ({
		language: c.get("language"),
		appName: c.get("settings").appName,
		owner: c.get("owner"),
		toReview: toReview(db).length,
		spent: { today: spending.today(), limit: spending.limit },
		fakes: Object.values(providers).includes("fake"),
	});

	function shownPicture(id: number | null | undefined): Shown | undefined {
		if (id == null) {
			return undefined;
		}
		return db.get<Shown>("SELECT id AS pictureId, width, height FROM pictures WHERE id = :id", { id });
	}

	const sceneWords = (sceneId: number | null, language: Language): string | undefined => {
		const scene = sceneId === null ? undefined : sceneById(db, sceneId);
		return scene === undefined ? undefined : sceneRead(db, language, scene.text);
	};

	function batchView(batch: Batch, language: Language): BatchView {
		const from = batch.modelId ?? (batch.parentId === null ? null : candidateOf(db, batch.parentId)?.pictureId);
		return {
			batch,
			candidates: candidatesOf(db, batch.id).map((candidate: Candidate) => ({
				...candidate,
				shown: shownPicture(candidate.pictureId),
				// Only when the page shows it: a list that asks every two seconds does not.
				get words() {
					return sceneWords(candidate.sceneId, language);
				},
			})),
			asked: batch.asked === null ? undefined : sceneRead(db, language, batch.asked),
			before: shownPicture(from),
		};
	}

	/** Whether the family has said who the child and the adults are: nothing is drawn before. */
	const isStarted = (): boolean => (currentRecipe(db)?.character.adults.length ?? 0) > 0;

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
			otherIdeas: harness.hasOtherIdeas(concept.id),
			hasPhoto: batches.some(({ batch }) => batch.photoId !== null),
			canDraw: harness.images !== undefined && isStarted(),
			waiting: toReview(db).some(({ id }) => id === concept.id),
			limit: spending.limit,
			versions,
		};
	}

	/** The concepts that come with the app and wait for nothing: neither in the bank, nor being drawn. */
	function starterView(c: Context): StarterView {
		const language = spoken(c);
		const had = new Set([...activeCards(db), ...toReview(db)].map(({ label }) => compared(label, language)));
		const left = starterConcepts(language).filter(({ label }) => !had.has(compared(label, language)));
		const fits = new Set(left.filter((concept) => starterFits(db, concept, language)));
		return {
			ready: left.filter((concept) => fits.has(concept)),
			redraw: left.filter((concept) => concept.picture !== undefined && !fits.has(concept)),
			draw: left.filter(({ picture }) => picture === undefined),
			canDraw: harness.images !== undefined && isStarted(),
		};
	}

	/** The people a form chose to be with the child. */
	const companyIn = (form: Record<string, unknown>) => ({
		adult: idOf(listOf(form, "adult")[0]),
		sibling: idOf(listOf(form, "sibling")[0]),
	});

	return { spoken, frameOf, shownPicture, sceneWords, batchView, isStarted, reviewOf, starterView, companyIn };
}
