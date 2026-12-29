// The pictures a family has: each becomes a card as it is, or is the model of one that is drawn. The page sends them one by
// one, so that one the app refuses keeps none of the others back, and then asks what to say of them all.

import type { Hono } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import { activeCard, addCard, findConcept, hasNoWords, keepConcept } from "../../bank/bank.ts";
import { keepPicture, withoutMetadata } from "../../bank/pictures.ts";
import { Refused } from "../../bank/refused.ts";
import { batchOf } from "../../generate/batches.ts";
import { t } from "../../i18n.ts";
import { ImportDialog, Replaced } from "../../ui/studio/import.tsx";
import { type Context, type Env, field, fileOf, goTo, idOf } from "../http.ts";
import type { Services } from "../services.ts";
import { bringOf, whereIs } from "./bring.ts";
import { cropFrom, formOf, idsOf, pagesOf } from "./pages.ts";

/** Draws the dialog of the import, for a page that has a button for it. `many`: the page takes several pictures at once. */
export type Importing = (c: Context, options: { many: boolean }) => JSX.Element;

/** What came of a picture, as the page keeps it until all of them are sent. */
type Came = { added?: readonly number[]; removed?: readonly number[]; drawing?: readonly number[] };

/** `goesTo` is where a photo to draw from is sent. */
export function importRoutes(app: Hono<Env>, services: Services, goesTo: string): Importing {
	const { db, harness } = services;
	const { spoken } = pagesOf(services);
	const { said } = bringOf(services);

	async function pictureIn(form: Record<string, unknown>) {
		const bytes = await fileOf(form, "picture");
		if (bytes === undefined) {
			throw new Refused("notAPicture");
		}
		return bytes;
	}

	// What the page says under a name as one types it: the picture that this one takes the place of.
	app.get("/studio/upload/known", (c) => {
		const label = (c.req.query("label") ?? "").trim();
		const concept = label === "" ? undefined : findConcept(db, label, spoken(c));
		const card = concept === undefined ? undefined : activeCard(db, concept.id);
		c.header("Cache-Control", "no-store");
		return c.html(card === undefined ? "" : <Replaced card={card} language={c.get("language")} />);
	});

	// A family's own picture becomes a card as it is. `modelPicture` refuses to send one to any provider: only its words
	// go to the assistant, which finds the other ways one says them.
	app.post("/studio/upload/card", async (c) => {
		const form = await formOf(c);
		const bytes = await pictureIn(form);
		const language = spoken(c);
		const { concept, came } = db.transaction(() => {
			const concept = keepConcept(db, { label: field(form, "label"), kind: undefined, aliases: [] }, language);
			const before = activeCard(db, concept.id);
			const pictureId = keepPicture(db, "upload", withoutMetadata(bytes));
			const id = addCard(
				db,
				{
					conceptId: concept.id,
					pictureId,
					crop: cropFrom(form),
					source: "upload",
					by: c.get("person"),
					// Only the card whose picture the person was told would go.
					replace: idOf(field(form, "replace")) === before?.id,
				},
				language,
			);
			return { concept, came: { added: [id], removed: before === undefined ? [] : [before.id] } satisfies Came };
		});
		if (hasNoWords(concept, language)) {
			harness.findWordsLater(concept.id);
		}
		return c.json(came);
	});

	app.post("/studio/upload/order", async (c) => {
		const form = await formOf(c);
		const photo = await pictureIn(form);
		const id = harness.order({ label: field(form, "label"), by: c.get("person"), photo });
		return c.json({ drawing: [batchOf(db, id)?.conceptId ?? 0] } satisfies Came);
	});

	// All of them are sent: the bank says so. The one picture for a given card leads to that card, or to its drawing.
	app.post("/studio/upload/done", async (c) => {
		const form = await formOf(c);
		const [added, removed, drawing] = [idsOf(form, "added"), idsOf(form, "removed"), idsOf(form, "drawing")];
		const language = c.get("language");
		const count = added.length;
		const texts = [
			...(count === 0 ? [] : [t(language, count === 1 ? "toldImported" : "toldImportedMany", { count })]),
			...(drawing.length === 0 ? [] : [said(c, { added: [], restored: [], drawing }).text]),
		];
		const undo = drawing.length > 0 ? {} : { added, removed };
		const alone = field(form, "alone") === "1";
		const its = drawing.length > 0 ? `/studio/concepts/${drawing[0]}` : `/studio/cards/${added[0]}`;
		return goTo(c, alone ? its : whereIs({ drawing }), { tell: { text: texts.join(" · "), undo } });
	});

	return (c, { many }) => (
		<ImportDialog
			many={many}
			draws={harness.images === undefined ? undefined : { goesTo, cost: harness.usualCost(1) }}
			language={c.get("language")}
		/>
	);
}
