// How something enters the bank: at once when a person already chose its picture, or drawn first, for them to choose. And
// what the page then says of it, with the way to take it back.

import { addCard, type Card, cardOf, conceptOf, keepConcept } from "../../bank/bank.ts";
import { keepPicture } from "../../bank/pictures.ts";
import { Refused } from "../../bank/refused.ts";
import { batchOf, keepScene } from "../../generate/batches.ts";
import { t } from "../../i18n.ts";
import { sceneOf } from "../../recipe/prompt.ts";
import { currentRecipe, type StarterConcept, starterPicture } from "../../recipe/recipes.ts";
import { bankAddress } from "../../ui/studio/bank.tsx";
import type { StarterView } from "../../ui/studio/starter.tsx";
import type { Context, Undo } from "../http.ts";
import type { Services } from "../services.ts";
import { pagesOf } from "./pages.ts";

/** What came of one click: the cards that are in the bank now, new or put back, and the concepts being drawn. */
export type Brought = { added: readonly number[]; restored: readonly number[]; drawing: readonly number[] };

/** Where the bank shows what came of it. */
export const whereIs = ({ drawing }: Pick<Brought, "drawing">): string =>
	bankAddress({ show: drawing.length > 0 ? "waiting" : "all" });

export function bringOf(services: Services) {
	const { db, harness } = services;
	const { spoken } = pagesOf(services);

	/** Makes cards of pictures that come with the app, as they are, and gives their ids. */
	function addReady(c: Context, concepts: readonly StarterConcept[]): number[] {
		const recipeVersion = currentRecipe(db)?.version;
		const language = spoken(c);
		return db.transaction(() =>
			concepts.flatMap(({ label, kind, aliases, scene, child, picture, crop }) => {
				if (picture === undefined) {
					return [];
				}
				const { id } = keepConcept(db, { label, kind, aliases }, language);
				keepScene(db, id, sceneOf(label, scene, child), "starter");
				const pictureId = keepPicture(db, "starter", starterPicture(picture));
				const by = c.get("person");
				return addCard(
					db,
					{ conceptId: id, pictureId, source: "starter", recipeVersion, by, replace: false, crop },
					language,
				);
			}),
		);
	}

	/** What comes with the app for `labels`: a card at once, the same picture with this family, or new ones. */
	function bringStarter(c: Context, { ready, redraw, draw }: StarterView, labels: ReadonlySet<string>): Brought {
		const chosen = (concepts: readonly StarterConcept[]) => concepts.filter(({ label }) => labels.has(label));
		if (chosen([...ready, ...redraw, ...draw]).length === 0) {
			throw new Refused("starterNone");
		}
		const by = c.get("person");
		const again = ({ label, kind, aliases }: StarterConcept) =>
			harness.restage(keepConcept(db, { label, kind, aliases }, spoken(c)).id, by);
		const added = addReady(c, chosen(ready));
		const batches = [...chosen(redraw).map(again), ...chosen(draw).map(({ label }) => harness.order({ label, by }))];
		return { added, restored: [], drawing: batches.flatMap((id) => batchOf(db, id)?.conceptId ?? []) };
	}

	/** What to say of it, and what a click takes back: all of it, unless something is being drawn. */
	function said(c: Context, { added, restored, drawing }: Brought): { text: string; undo: Undo } {
		const language = c.get("language");
		const cards = [...added, ...restored].flatMap((id): Card | [] => cardOf(db, id) ?? []);
		const [card] = cards;
		const texts: string[] = [];
		if (card !== undefined) {
			const one = t(language, restored.length > 0 ? "toldBack" : "toldAdded", { label: card.label });
			texts.push(cards.length === 1 ? one : t(language, "toldAddedMany", { count: cards.length }));
		}
		if (drawing.length > 0) {
			const label = conceptOf(db, drawing[0] ?? 0)?.label ?? "";
			const one = t(language, "toldDrawing", { label });
			texts.push(drawing.length === 1 ? one : t(language, "toldDrawingMany", { count: drawing.length }));
		}
		return { text: texts.join(" · "), undo: drawing.length > 0 ? {} : { added, restored } };
	}

	return { addReady, bringStarter, said };
}
