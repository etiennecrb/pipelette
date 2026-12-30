// Where a person decides on the new pictures of a word: what the page shows, and what each click on it does. A decision
// and a request both lead on, to the next word that waits or to the bank, and a decision can be taken back from there.

import type { Hono } from "hono";
import { type Concept, cardToReplace, closestCards, conceptOf } from "../../bank/bank.ts";
import { Refused } from "../../bank/refused.ts";
import {
	approve,
	batchesOf,
	batchOf,
	candidateOf,
	dropPhotos,
	leaveAside,
	openBatches,
	toChoose,
	toReview,
} from "../../generate/batches.ts";
import { isDefect } from "../../generate/checks.ts";
import { choicesFrom } from "../../generate/company.ts";
import { t } from "../../i18n.ts";
import { bankAddress, type Show } from "../../ui/studio/bank.tsx";
import {
	ChoosePage,
	type ChooseView,
	IdeaView,
	Poller,
	proposalsOf,
	Thumbs,
	Top,
	versionsOf,
	Ways,
} from "../../ui/studio/choose.tsx";
import { Counts } from "../../ui/studio/layout.tsx";
import { type Context, type Env, type Events, field, goTo, idOf, page, pathId, reload } from "../http.ts";
import type { Services } from "../services.ts";
import type { Importing } from "./import.tsx";
import { formOf, listOf, pagesOf } from "./pages.ts";

export function chooseRoutes(app: Hono<Env>, services: Services, importing: Importing): void {
	const { db, harness, spending, providers } = services;
	const { spoken, frameOf, batchView, companyIn } = pagesOf(services);

	function conceptAt(c: Context): Concept {
		const concept = conceptOf(db, pathId(c));
		if (concept === undefined) {
			throw new Refused("gone");
		}
		return concept;
	}

	/** Where a word is among those that wait, in the order the bank has them, or `undefined` when it is alone. */
	function placeOf(conceptId: number): ChooseView["place"] {
		const ids = toReview(db).map(({ id }) => id);
		const at = ids.indexOf(conceptId);
		const beside = (step: number) => ids[(at + step + ids.length) % ids.length] ?? conceptId;
		return at < 0 || ids.length < 2
			? undefined
			: { at: at + 1, count: ids.length, before: beside(-1), after: beside(1) };
	}

	function viewOf(c: Context, concept: Concept): ChooseView {
		return {
			concept,
			card: cardToReplace(db, concept, spoken(c)),
			batches: openBatches(db, concept.id).map((batch) => batchView(batch, c.get("language"))),
			place: placeOf(concept.id),
			more: harness.moreFor(concept.id),
			canDraw: harness.images !== undefined,
			speaks: providers.transcription !== undefined,
			limit: spending.limit,
		};
	}

	app.get("/studio/concepts/:id", (c) => {
		const concept = conceptOf(db, idOf(c.req.param("id")) ?? 0);
		if (concept === undefined) {
			return c.notFound();
		}
		const view = viewOf(c, concept);
		if (view.batches.length === 0) {
			// All is decided: what is left of it is its card.
			return c.redirect(view.card === undefined ? "/studio" : `/studio/cards/${view.card.id}`);
		}
		return page(
			c,
			<ChoosePage
				frame={frameOf(c)}
				view={view}
				closest={closestCards(db, concept, spoken(c))}
				choices={choicesFrom(db, spoken(c))(concept)}
				importing={importing(c, { many: false })}
			/>,
		);
	});

	/** What changed on the page since its parts were as it says: each part by itself, or the page when they are others. */
	app.get("/studio/concepts/:id/changes", (c) => {
		const language = c.get("language");
		const view = viewOf(c, conceptAt(c));
		c.header("Cache-Control", "no-store");
		const parts = (c.req.query("seen") ?? "").split(",").map((one) => one.split(".") as [string, string]);
		const seen = new Map(parts);
		const versions = versionsOf(view, language);
		if (versions.size !== seen.size || [...versions.keys()].some((id) => !seen.has(id))) {
			return reload(c);
		}
		const changed = new Set([...versions].filter(([id, version]) => seen.get(id) !== version).map(([id]) => id));
		if (changed.size === 0) {
			return c.body(null, 204);
		}
		return c.html(
			<>
				{proposalsOf(view, language)
					.filter(({ slot }) => changed.has(slot.id))
					.map((proposal) => (
						<IdeaView proposal={proposal} view={view} language={language} oob />
					))}
				<Thumbs view={view} language={language} oob />
				<Top view={view} language={language} oob />
				<Ways view={view} language={language} oob />
				<Poller view={view} language={language} oob />
				<Counts frame={frameOf(c)} />
			</>,
		);
	});

	/** The word to choose for after this one, in the order the bank has them: the next, or the first. */
	function nextAfter(conceptId: number): number | undefined {
		const waiting = toChoose(db).map(({ id }) => id);
		const at = waiting.indexOf(conceptId);
		return [...waiting.slice(at + 1), ...waiting.slice(0, Math.max(at, 0))][0];
	}

	/** Does `act`, then leads to the next word that waits, or to the bank `at` the end: `act` changes what waits. */
	function onward(c: Context, conceptId: number, act: () => Events, at: Show = "all"): Response {
		const next = nextAfter(conceptId);
		const events = act();
		return goTo(c, next === undefined ? bankAddress({ show: at }) : `/studio/concepts/${next}`, events);
	}

	/**
	 * Asks for pictures of a concept, which take a while, and says so with `told`, or that they are new ones. Someone who
	 * is choosing goes on with the next word, and anyone else is where the pictures will show.
	 */
	function ask(
		c: Context,
		form: Record<string, unknown>,
		concept: Concept,
		order: () => void,
		told?: "toldRedrawing" | "toldEditing",
	): Response {
		const act = () => {
			order();
			const text = told ?? (cardToReplace(db, concept, spoken(c)) === undefined ? "toldDrawing" : "toldPictures");
			return { tell: { text: t(c.get("language"), text, { label: concept.label }) } };
		};
		return field(form, "onward") === "1"
			? onward(c, concept.id, act, "waiting")
			: goTo(c, bankAddress({ show: "waiting" }), act());
	}

	app.post("/studio/concepts/:id/retry", async (c) => {
		const concept = conceptAt(c);
		const { id, label } = concept;
		return ask(c, await formOf(c), concept, () => {
			if (batchesOf(db, id).length > 0) {
				harness.retry(id, c.get("person"));
			} else {
				harness.order({ label, conceptId: id, by: c.get("person") });
			}
		});
	});

	app.post("/studio/concepts/:id/imagine", async (c) => {
		const [concept, form] = [conceptAt(c), await formOf(c)];
		return ask(c, form, concept, () => {
			harness.imagine(concept.id, c.get("person"), field(form, "wish"), companyIn(form));
		});
	});

	app.post("/studio/concepts/:id/restage", async (c) => {
		const concept = conceptAt(c);
		const again = () => {
			harness.restage(concept.id, c.get("person"));
		};
		return ask(c, await formOf(c), concept, again, "toldRedrawing");
	});

	app.post("/studio/concepts/:id/change", async (c) => {
		const [concept, form] = [conceptAt(c), await formOf(c)];
		const change = () => {
			harness.changeCard(concept.id, c.get("person"), field(form, "asked"));
		};
		return ask(c, form, concept, change, "toldEditing");
	});

	/** The concept a batch or a candidate is for. A new character's portraits are for none. */
	function conceptOfBatch(batchId: number | undefined): Concept | undefined {
		const conceptId = batchOf(db, batchId ?? 0)?.conceptId ?? null;
		return conceptId === null ? undefined : conceptOf(db, conceptId);
	}
	function conceptOfCandidate(id: number): Concept {
		const concept = conceptOfBatch(candidateOf(db, id)?.batchId);
		if (concept === undefined) {
			throw new Refused("gone");
		}
		return concept;
	}

	app.post("/studio/candidates/:id/fix", async (c) => {
		const [id, form] = [pathId(c), await formOf(c)];
		const concept = conceptOfCandidate(id);
		const fix = () => {
			harness.fix(id, c.get("person"), listOf(form, "defect").filter(isDefect), field(form, "asked"));
		};
		return ask(c, form, concept, fix, "toldEditing");
	});

	app.post("/studio/batches/:id/continue", async (c) => {
		const id = pathId(c);
		const concept = conceptOfBatch(id);
		if (concept === undefined) {
			harness.goOn(id);
			return reload(c);
		}
		return ask(c, await formOf(c), concept, () => harness.goOn(id));
	});

	app.post("/studio/candidates/:id/approve", async (c) => {
		const [id, form] = [pathId(c), await formOf(c)];
		const concept = conceptOfCandidate(id);
		const add = () => approve(db, id, { by: c.get("person"), replace: field(form, "replace") === "1" }, spoken(c));
		const said = ({ cardId, replaced }: ReturnType<typeof approve>): Events => {
			const text = replaced === undefined ? "toldAdded" : "toldReplaced";
			return {
				tell: {
					text: t(c.get("language"), text, { label: replaced?.label ?? concept.label }),
					undo: { added: [cardId], ...(replaced && { removed: [replaced.id] }) },
				},
			};
		};
		if (field(form, "onward") === "1") {
			return onward(c, concept.id, () => said(add()));
		}
		const added = add();
		return goTo(c, `/studio/cards/${added.cardId}`, said(added));
	});

	app.post("/studio/concepts/:id/drop", (c) => {
		const concept = conceptAt(c);
		const { id, label } = concept;
		const text = cardToReplace(db, concept, spoken(c)) === undefined ? "toldDropped" : "toldStays";
		return onward(c, id, () => {
			leaveAside(db, id);
			return { tell: { text: t(c.get("language"), text, { label }), undo: { dropped: [id] } } };
		});
	});

	app.post("/studio/concepts/:id/forget-photo", (c) => {
		dropPhotos(db, conceptAt(c).id);
		return reload(c);
	});
}
