// The bank's routes: its page, what one does to its cards, one or several, and taking back what was just done. What
// waits for a person and the words that come with the app are two other parts of that one page.

import type { Hono } from "hono";
import {
	activeCards,
	type Card,
	cardOf,
	cardsTakenOut,
	cardToReplace,
	changeAliases,
	changeCrop,
	changeKind,
	earlierCards,
	isKind,
	KINDS,
	renameCard,
	restoreCard,
	takeName,
	takeOutCards,
} from "../../bank/bank.ts";
import { pictureOf } from "../../bank/pictures.ts";
import { Refused } from "../../bank/refused.ts";
import { takeBack, takeUpAgain, toReview } from "../../generate/batches.ts";
import { cardFits, originOf, outdatedCards, placeShown } from "../../generate/likeness.ts";
import { t } from "../../i18n.ts";
import { familyPlace } from "../../recipe/places.ts";
import { compared, finder } from "../../shared/speech/index.ts";
import {
	BankPage,
	type BankView,
	bankAddress,
	isEmpty,
	isShow,
	type Show,
	type Task,
	type Waiting,
} from "../../ui/studio/bank.tsx";
import { CardPanel, type CardWays } from "../../ui/studio/card.tsx";
import { starterCount } from "../../ui/studio/starter.tsx";
import {
	type Context,
	type Env,
	field,
	goTo,
	idOf,
	page,
	pathId,
	reload,
	saved,
	sendPicture,
	tell,
	type Undo,
} from "../http.ts";
import type { Services } from "../services.ts";
import type { Adding } from "./add.tsx";
import { cropFrom, formOf, idsOf, listOf, pagesOf, short, versionOf } from "./pages.ts";

/** How long a card is new: long enough to find it again at the top once it was added. */
const FRESH_MS = 60 * 60 * 1000;

export function bankRoutes(app: Hono<Env>, services: Services, adding: Adding): void {
	const { db, harness } = services;
	const { spoken, frameOf, openIdeas, starterView, choicesOf, cardsNamed } = pagesOf(services);

	function cardAt(c: Context): Card {
		const card = cardOf(db, pathId(c));
		if (card === undefined) {
			throw new Refused("gone");
		}
		return card;
	}

	/** What waits for a person, each with its pictures. */
	function waitingFor(c: Context): Waiting[] {
		return toReview(db).map(({ id, label, drawing }) => {
			const { ideas, abstract } = openIdeas(c, id);
			// A drawing that failed says nothing once another came.
			const slots = ideas.filter(({ step, shot }) => step !== "done" || shot?.shown !== undefined);
			return {
				id,
				label,
				drawing,
				card: cardToReplace(db, { id, label }, spoken(c)),
				slots: slots.length > 0 ? slots : ideas.slice(0, 1),
				abstract,
			};
		});
	}

	/**
	 * The cards someone added in the last hour, each with what to say of it. Those that come with the app are added many
	 * at a time: they are where one looks for them.
	 */
	function freshCards(cards: readonly Card[]): Map<number, "tagNew" | "tagReplaced"> {
		const since = Date.now() - FRESH_MS;
		return new Map(
			cards
				.filter(({ source, approvedAt }) => source !== "starter" && Date.parse(approvedAt) > since)
				.map(({ id, conceptId, approvedAt }) => {
					// The one it replaced was put away in the same moment.
					const replaced = earlierCards(db, conceptId)[0]?.archivedAt === approvedAt;
					return [id, replaced ? "tagReplaced" : "tagNew"];
				}),
		);
	}

	/** What the bank shows for what is asked: a search looks in everything, whatever part of the page one is in. */
	function bankOf(c: Context, waiting: readonly Waiting[], version: string, task: Task | undefined): BankView {
		const language = spoken(c);
		const query = (c.req.query("q") ?? "").trim();
		const all = activeCards(db);
		// Before there is any card, one comes to choose the first.
		const asked = c.req.query("show") ?? (all.length === 0 && waiting.length > 0 ? "waiting" : "all");
		const show: Show = query === "" && isShow(asked) ? asked : "all";
		const finds = finder(query, language);
		type Named = { label: string; aliases?: readonly string[] };
		const found = ({ label, aliases = [] }: Named) => finds([label, ...aliases]);
		const out = cardsTakenOut(db);
		// The other two parts of the page have no card of the bank, and no filter to count them. Cards to tick have both.
		const hasCards = task !== undefined || (show !== "waiting" && show !== "ready");
		const outdated = new Set(hasCards ? outdatedCards(db, language, all).map(({ id }) => id) : []);
		const offered = starterView(c, all);
		// What nothing here can draw is not worth offering.
		const starter = offered.canDraw ? offered : { ...offered, redraw: [], draw: [] };
		const fresh = freshCards(all);
		const waits = new Set(waiting.map(({ id }) => id));
		const shown = all.filter(
			(card) =>
				found(card) &&
				// In a search, the tile of its new pictures shows the card too.
				(show === "all"
					? query === "" || !waits.has(card.conceptId)
					: card.kind === show || (show === "outdated" && outdated.has(card.id))),
		);
		// What was just added comes first, the latest before the others.
		const latest = task === undefined ? shown.filter(({ id }) => fresh.has(id)).sort((a, b) => b.id - a.id) : [];
		/** What of `some`, none of which is in the bank as it is, a search finds, or its own part of the page shows. */
		const aside = <One extends Named>(one: "ready" | "out", some: readonly One[]) =>
			query !== "" || show === one ? some.filter(found) : [];
		return {
			task,
			ticked: new Set(cardsNamed(c, all).map(({ id }) => id)),
			show,
			query,
			counts: {
				all: all.length,
				waiting: waiting.length,
				outdated: outdated.size,
				ready: starterCount(starter),
				...(Object.fromEntries(KINDS.map((kind) => [kind, all.filter((card) => card.kind === kind).length])) as Record<
					(typeof KINDS)[number],
					number
				>),
				out: out.length,
			},
			// The words of a card find the tile that shows it with its new pictures.
			waiting: query !== "" || show === "waiting" ? waiting.filter((one) => found(one.card ?? one)) : [],
			// What asks by itself takes the new pictures and the counts, and leaves the cards.
			cards: c.req.query("seen") === undefined ? [...latest, ...shown.filter((card) => !latest.includes(card))] : [],
			starter: {
				...starter,
				ready: aside("ready", starter.ready),
				redraw: aside("ready", starter.redraw),
				draw: aside("ready", starter.draw),
			},
			out: aside("out", out),
			choosing: waiting.some(({ drawing }) => !drawing),
			drawing: waiting.some(({ drawing }) => drawing),
			outdated,
			fresh,
			version,
		};
	}

	/**
	 * The bank's page, with a `card` open beside it, or the dialog that adds some open over it with these `words`, or its
	 * cards to tick for a `task`. While something is drawn it asks whether anything changed.
	 */
	function bankPage(
		c: Context,
		{ card, words, task }: { card?: Card; words?: string; task?: Task } = {},
	): Response | Promise<Response> {
		// One ticks cards, and none of what waits.
		const waiting = task === undefined ? waitingFor(c) : [];
		const seen = waiting.map(({ id, drawing, slots }) => [
			id,
			drawing,
			slots.map((slot) => [slot.id, versionOf(slot)]),
		]);
		const version = short(seen);
		if (c.req.query("seen") === version) {
			c.header("Cache-Control", "no-store");
			return c.body(null, 204);
		}
		// A search, and what changes by itself, take the cards of the page and leave its dialogs.
		const whole = c.req.header("hx-target") === undefined;
		const view = bankOf(c, waiting, version, task);
		if (!whole && isEmpty(view)) {
			// The page of an empty bank is another one, with no place for cards.
			return reload(c);
		}
		return page(
			c,
			<BankPage frame={frameOf(c)} view={view} adding={whole && adding(c, words)}>
				{card !== undefined && panelOf(c, card)}
			</BankPage>,
		);
	}

	app.get("/studio", (c) => bankPage(c, c.req.query("select") === "1" ? { task: "manage" } : {}));

	app.get("/studio/print", (c) => bankPage(c, { task: "print" }));

	app.get("/studio/new", (c) => bankPage(c, { words: c.req.query("label") ?? "" }));

	app.get("/studio/pictures/:id", (c) => {
		const id = idOf(c.req.param("id"));
		return sendPicture(c, id === undefined ? undefined : pictureOf(db, id));
	});

	// One card, open beside the bank.

	/** What can be done about the picture of a card. */
	function waysOf(c: Context, card: Card): CardWays {
		const origin = originOf(db, card, spoken(c));
		const shown = placeShown(db, card, spoken(c));
		const place = shown && familyPlace(db, spoken(c), shown.name);
		const undecided = openIdeas(c, card.conceptId).ideas.filter(({ shot }) => shot?.shown !== undefined).length;
		return {
			known: origin !== undefined,
			outdated: !cardFits(db, card, spoken(c)),
			waiting: toReview(db).some(({ id }) => id === card.conceptId) ? undecided : 0,
			more: harness.moreFor(card.conceptId),
			canDraw: harness.images !== undefined,
			speaks: services.providers.transcription !== undefined,
			choices: choicesOf(c, { id: card.conceptId, label: card.label }),
			// Only the owner opens one of them: the others see them all.
			place: place && { name: place.name, href: c.get("owner") ? `/studio/places/${place.id}` : "/studio/places" },
		};
	}

	const panelOf = (c: Context, card: Card) => (
		<CardPanel
			card={card}
			earlier={earlierCards(db, card.conceptId).filter(({ id }) => id !== card.id)}
			ways={waysOf(c, card)}
			word={c.get("settings").showWord}
			language={c.get("language")}
		/>
	);

	app.get("/studio/cards/:id", (c) => {
		const card = cardOf(db, idOf(c.req.param("id")) ?? 0);
		if (card === undefined) {
			return c.notFound();
		}
		if (c.req.header("hx-target") === "panel") {
			c.header("Cache-Control", "no-store");
			return c.html(panelOf(c, card));
		}
		return bankPage(c, { card });
	});

	app.post("/studio/cards/:id/name", async (c) => {
		const { id } = cardAt(c);
		const form = await formOf(c);
		const name = field(form, "label");
		if (field(form, "replace") !== "1") {
			renameCard(db, id, name, spoken(c));
			return tell(c, { ...saved(c), bank: true, card: { was: id, now: id } });
		}
		// Another card has that name, and they said to give it this picture.
		const { added, label, removed } = takeName(db, id, name, c.get("person"), spoken(c));
		const text = t(c.get("language"), "toldReplaced", { label });
		const undo = { added: [added], removed };
		return tell(c, { tell: { text, undo }, bank: true, card: { was: id, now: added } });
	});

	app.post("/studio/cards/:id/kind", async (c) => {
		const kind = field(await formOf(c), "kind");
		if (isKind(kind)) {
			changeKind(db, cardAt(c).conceptId, kind);
		}
		return tell(c, { ...saved(c), bank: true });
	});

	app.post("/studio/cards/:id/words", async (c) => {
		const card = cardAt(c);
		const form = await formOf(c);
		const language = spoken(c);
		// The form says which words go. One it does not know of stays, such as the name the card had a moment ago.
		const gone = new Set(listOf(form, "aliasGone").map((word) => compared(word, language)));
		const stay = card.aliases.filter((word) => !gone.has(compared(word, language)));
		const taken = changeAliases(db, card.id, [...stay, ...listOf(form, "alias")], language, { mine: true });
		const moved = taken.map((one) => t(c.get("language"), "toldMoved", one)).join(" · ");
		return tell(c, moved === "" ? saved(c) : { tell: { text: moved } });
	});

	app.post("/studio/cards/:id/crop", async (c) => {
		const card = cardAt(c);
		changeCrop(db, card.id, cropFrom(await formOf(c)));
		return tell(c, { ...saved(c), bank: true, card: { was: card.id, now: card.id } });
	});

	/** Puts a card back: one that was taken out, or an earlier picture in the place of today's. */
	app.post("/studio/cards/:id/restore", (c) => {
		const { id, conceptId, label } = cardAt(c);
		const current = cardToReplace(db, { id: conceptId, label }, spoken(c));
		restoreCard(db, id, spoken(c), { replace: true });
		const text = t(c.get("language"), current === undefined ? "toldBack" : "toldPicture", { label });
		const undo = { restored: [id], removed: current === undefined ? [] : [current.id] };
		return tell(c, { tell: { text, undo }, bank: true, card: { was: current?.id ?? id, now: id } });
	});

	/** Takes cards out of the bank: what to say of it, and the way back. */
	function takeOut(c: Context, cards: readonly Card[]): { text: string; undo: Undo } {
		const [first] = cards;
		if (first === undefined) {
			throw new Refused("starterNone");
		}
		const removed = cards.map(({ id }) => id);
		takeOutCards(db, removed, spoken(c));
		const count = cards.length;
		const text =
			count === 1
				? t(c.get("language"), "toldOut", { label: first.label })
				: t(c.get("language"), "toldOutMany", { count });
		return { text, undo: { removed } };
	}

	app.post("/studio/cards/:id/archive", (c) => {
		const card = cardAt(c);
		return tell(c, { tell: takeOut(c, [card]), bank: true, card: { was: card.id, now: null } });
	});

	// Several cards at once.

	/** The cards a form ticked, those of them that are still in the bank. */
	async function ticked(c: Context): Promise<Card[]> {
		const ids = new Set(idsOf(await formOf(c), "card"));
		return activeCards(db).filter(({ id }) => ids.has(id));
	}

	app.post("/studio/cards/archive", async (c) => goTo(c, "/studio", { tell: takeOut(c, await ticked(c)) }));

	app.post("/studio/cards/redraw", async (c) => {
		const cards = await ticked(c);
		const drawn = cards.filter(({ conceptId }) => {
			try {
				harness.restage(conceptId, c.get("person"));
				return true;
			} catch (error) {
				// Nobody of the family is in that one, or nobody knows what it shows: it stays as it is.
				if (error instanceof Refused && (error.text === "nobodyToChange" || error.text === "noScene")) {
					return false;
				}
				throw error;
			}
		});
		const [first] = drawn;
		if (first === undefined) {
			throw new Refused("redrawNobody");
		}
		const language = c.get("language");
		const count = drawn.length;
		const same = cards.length - count;
		const said = [t(language, count === 1 ? "toldRedrawing" : "toldRedrawingMany", { count, label: first.label })];
		if (same > 0) {
			said.push(t(language, same === 1 ? "toldSameOne" : "toldSameMany", { count: same }));
		}
		return goTo(c, bankAddress({ show: "waiting" }), { tell: { text: said.join(" · ") } });
	});

	// Taking back.

	app.post("/studio/undo", async (c) => {
		const form = await formOf(c);
		const undo = {
			added: idsOf(form, "added"),
			removed: idsOf(form, "removed"),
			restored: idsOf(form, "restored"),
			dropped: idsOf(form, "dropped"),
		} satisfies Required<Undo>;
		const again = db.transaction(() => {
			const waiting = undo.added.flatMap((id) => takeBack(db, id, spoken(c)) ?? []);
			takeOutCards(db, undo.restored, spoken(c));
			for (const id of undo.removed) {
				restoreCard(db, id, spoken(c));
			}
			for (const id of undo.dropped) {
				takeUpAgain(db, id);
			}
			return [...waiting, ...undo.dropped];
		});
		if (again[0] !== undefined) {
			// What one chose among several is chosen again there.
			return goTo(c, `/studio/concepts/${again[0]}`);
		}
		const was = undo.restored[0] ?? undo.added[0];
		return tell(c, { bank: true, ...(was === undefined ? {} : { card: { was, now: undo.removed[0] ?? null } }) });
	});
}
