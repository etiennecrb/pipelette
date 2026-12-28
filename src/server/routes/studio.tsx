// The studio's routes: the bank, the pictures to make and to decide on, printing and the settings. Who and what the
// pictures show is in `family.tsx`. What a person may not do is thrown as `Refused`, and the app answers it in their
// language (`app.tsx`).

import type { Hono } from "hono";
import {
	activeCard,
	activeCards,
	addCard,
	archiveCard,
	type Card,
	type Concept,
	type Crop,
	cardOf,
	changeAliases,
	changeAvoid,
	changeCrop,
	changeKind,
	closestCards,
	conceptOf,
	earlierCards,
	findConcept,
	hasNoWords,
	isKind,
	keepConcept,
	restoreCard,
} from "../../bank/bank.ts";
import { keepPicture, pictureOf, withoutMetadata } from "../../bank/pictures.ts";
import { Refused } from "../../bank/refused.ts";
import { changeSettings, QUICK_BUTTONS_MAX } from "../../bank/settings.ts";
import type { ImagesSetting, Provider } from "../../config.ts";
import {
	approve,
	batchesOf,
	batchOf,
	candidateOf,
	dropPhotos,
	openBatches,
	reconsider,
	reject,
	sceneById,
	toReview,
} from "../../generate/batches.ts";
import { type Defect, isDefect } from "../../generate/checks.ts";
import { isOutcome, type Outcome, pastPicture, pastPictures } from "../../generate/history.ts";
import { canRefresh, cardFits, originOf, outdatedCards } from "../../generate/likeness.ts";
import { slotsOf } from "../../generate/slots.ts";
import { t } from "../../i18n.ts";
import type { Unmatched } from "../../live/unmatched.ts";
import { addRecipe, currentRecipe, styleOf } from "../../recipe/recipes.ts";
import { sceneRead } from "../../recipe/wording.ts";
import { isLanguage } from "../../shared/language.ts";
import { compared, isSpokenLanguage } from "../../shared/speech/index.ts";
import { BankPage, CardPage, type CardWays } from "../../ui/studio/bank.tsx";
import { HistoryPage, PastPage } from "../../ui/studio/history.tsx";
import { Waiting as WaitingCount } from "../../ui/studio/layout.tsx";
import { Known, NewPage, UploadPage } from "../../ui/studio/new.tsx";
import { PrintPage, PrintSheet, type ProviderLine, SettingsPage } from "../../ui/studio/others.tsx";
import {
	Actions,
	Around,
	Batches,
	BatchHead,
	type Idea,
	ReviewPage,
	SlotView,
	ToReviewPage,
	type Waiting,
	WaitingList,
} from "../../ui/studio/review.tsx";
import { type Context, type Env, field, fileOf, goTo, idOf, ownerOnly, page, reload, sendPicture } from "../http.ts";
import type { Services } from "../services.ts";
import { familyRoutes } from "./family.tsx";
import { formOf, listOf, pagesOf, short, versionOf } from "./pages.ts";

/** Where a provider's requests go, as a person reads it. */
const hostOf = (provider: { baseUrl: string }) => new URL(provider.baseUrl).host;
const imagesHost = (images: Provider<ImagesSetting>) => (typeof images === "object" ? hostOf(images) : "localhost");

/** The cards the bank shows before someone asks for the rest. */
const CARDS_FIRST = 60;
/** The same for every picture drawn, each with what was said of it. */
const HISTORY_FIRST = 30;

const NOBODY = { adults: [], siblings: [] };

/** The id a route names, or the refusal of what is not there. */
function pathId(c: Context): number {
	const id = idOf(c.req.param("id"));
	if (id === undefined) {
		throw new Refused("gone");
	}
	return id;
}

/** The square a form keeps of a picture, or `undefined` when it chose none, or the whole of a square one. */
function cropFrom(form: Record<string, unknown>, shown: { width: number; height: number }): Crop | undefined {
	const [x, y, size] = [field(form, "x"), field(form, "y"), field(form, "size")];
	if (field(form, "whole") === "1" || size === "") {
		return undefined;
	}
	const crop = { x: Number(x), y: Number(y), size: Number(size) };
	return crop.size === 1 && shown.width === shown.height ? undefined : crop;
}

export function studioRoutes(app: Hono<Env>, services: Services, unmatched: Unmatched): void {
	const { db, harness, spending, providers } = services;
	const { spoken, shown, kept, frameOf, shownPicture, batchView, reviewOf, companyIn } = pagesOf(services);

	familyRoutes(app, services, imagesHost(providers.images));

	function conceptAt(c: Context): Concept {
		const concept = conceptOf(db, pathId(c));
		if (concept === undefined) {
			throw new Refused("gone");
		}
		return concept;
	}

	function cardAt(c: Context): Card {
		const card = cardOf(db, pathId(c));
		if (card === undefined) {
			throw new Refused("gone");
		}
		return card;
	}

	// The bank.

	app.get("/studio", (c) => {
		const cards = activeCards(db);
		const query = (c.req.query("q") ?? "").trim();
		const asked = c.req.query("kind");
		const kind = isKind(asked) ? asked : undefined;
		const words = compared(query, spoken(c));
		const found = cards.filter(
			(card) =>
				(kind === undefined || card.kind === kind) &&
				(words === "" || card.aliases.some((alias) => compared(alias, spoken(c)).includes(words))),
		);
		const all = c.req.query("all") === "1" || found.length <= CARDS_FIRST;
		const address = new URLSearchParams({ q: query, kind: kind ?? "", all: "1" });
		return page(
			c,
			<BankPage
				frame={frameOf(c)}
				cards={all ? found : found.slice(0, CARDS_FIRST)}
				total={cards.length}
				more={all ? undefined : { count: found.length - CARDS_FIRST, href: `/studio?${address}` }}
				query={query}
				kind={kind}
				// A search takes only the cards from this answer.
				outdated={c.req.header("hx-target") === "cards" ? 0 : outdatedCards(db, spoken(c)).length}
			/>,
		);
	});

	app.get("/studio/pictures/:id", (c) => {
		const id = idOf(c.req.param("id"));
		return sendPicture(c, id === undefined ? undefined : pictureOf(db, id));
	});

	/** What can be done about the picture of a card. */
	function waysOf(c: Context, card: Card): CardWays {
		const origin = originOf(db, card, spoken(c));
		const undecided = openSlots(c, card.conceptId).filter(({ shot }) => shot?.shown !== undefined).length;
		const today = origin !== undefined && canRefresh(origin.scene) ? "today" : "nobody";
		return {
			known: origin !== undefined,
			shows: cardFits(db, card, spoken(c)) ? today : "before",
			waiting: toReview(db).some(({ id }) => id === card.conceptId) ? undecided : 0,
			more: harness.moreFor(card.conceptId),
			canDraw: harness.images !== undefined,
			family: currentRecipe(db)?.character ?? NOBODY,
		};
	}

	app.get("/studio/cards/:id", (c) => {
		const card = cardOf(db, idOf(c.req.param("id")) ?? 0);
		if (card === undefined) {
			return c.notFound();
		}
		const earlier = earlierCards(db, card.conceptId).filter(({ id }) => id !== card.id);
		return page(c, <CardPage frame={frameOf(c)} card={card} earlier={earlier} ways={waysOf(c, card)} />);
	});

	app.post("/studio/cards/:id/words", async (c) => {
		const card = cardAt(c);
		const form = await formOf(c);
		const kind = field(form, "kind");
		db.transaction(() => {
			changeAliases(db, card.id, listOf(form, "alias"), spoken(c));
			changeAvoid(db, card.conceptId, listOf(form, "avoid"), spoken(c));
			if (isKind(kind)) {
				changeKind(db, card.conceptId, kind);
			}
		});
		return reload(c);
	});

	app.post("/studio/cards/:id/crop", async (c) => {
		const card = cardAt(c);
		changeCrop(db, card.id, cropFrom(await formOf(c), card));
		return reload(c);
	});

	app.post("/studio/cards/:id/archive", (c) => {
		archiveCard(db, cardAt(c).id);
		return goTo(c, "/studio");
	});

	app.post("/studio/cards/:id/restore", (c) => {
		restoreCard(db, cardAt(c).id, spoken(c));
		return reload(c);
	});

	// A new picture.

	/** What is said under the words someone types, when they are those of a card or of pictures that wait. */
	function knownAt(c: Context, label: string, replace: boolean) {
		const concept = label === "" ? undefined : findConcept(db, label, spoken(c));
		const waits = concept !== undefined && toReview(db).some(({ id }) => id === concept.id);
		return (
			<Known
				card={concept === undefined ? undefined : activeCard(db, concept.id)}
				waitingAt={waits ? concept.id : undefined}
				replace={replace}
				language={c.get("language")}
			/>
		);
	}

	app.get("/studio/new", (c) => {
		const label = (c.req.query("label") ?? "").trim();
		return page(
			c,
			<NewPage
				frame={frameOf(c)}
				label={label}
				known={knownAt(c, label, false)}
				canDraw={harness.images !== undefined}
				imagesHost={imagesHost(providers.images)}
				family={currentRecipe(db)?.character ?? NOBODY}
				unmatched={unmatched.all()}
			/>,
		);
	});

	app.get("/studio/new/known", (c) => {
		c.header("Cache-Control", "no-store");
		return c.html(knownAt(c, (c.req.query("label") ?? "").trim(), c.req.query("replace") === "1"));
	});

	app.post("/studio/upload/order", async (c) => {
		const form = await formOf(c);
		const wish = field(form, "wish");
		const id = harness.order({
			label: field(form, "label"),
			by: c.get("person"),
			wish: wish === "" ? undefined : wish,
			photo: await fileOf(form, "photo"),
			company: companyIn(form),
		});
		return goTo(c, `/studio/concepts/${batchOf(db, id)?.conceptId}`);
	});

	app.post("/studio/unmatched/:id/forget", (c) => {
		unmatched.forget(pathId(c));
		return c.body("", 200);
	});

	app.get("/studio/upload", (c) => {
		const label = (c.req.query("label") ?? "").trim();
		return page(c, <UploadPage frame={frameOf(c)} label={label} known={knownAt(c, label, true)} />);
	});

	// A family's own picture becomes a card as it is. `modelPicture` refuses to send one to any provider: only its words
	// go to the assistant, which finds the other ways one says them.
	app.post("/studio/upload/card", async (c) => {
		const form = await formOf(c);
		const bytes = await fileOf(form, "picture");
		if (bytes === undefined) {
			throw new Refused("notAPicture");
		}
		const language = spoken(c);
		const { cardId, concept } = db.transaction(() => {
			const concept = keepConcept(db, { label: field(form, "label"), kind: undefined, aliases: [] }, language);
			const cardId = addCard(
				db,
				{
					conceptId: concept.id,
					pictureId: keepPicture(db, "upload", withoutMetadata(bytes)),
					source: "upload",
					by: c.get("person"),
					replace: field(form, "replace") === "1",
				},
				language,
			);
			return { cardId, concept };
		});
		if (hasNoWords(concept, language)) {
			await harness.findWords(concept.id);
		}
		return goTo(c, `/studio/cards/${cardId}`);
	});

	// The review.

	/** The ideas for a concept that nobody decided on, whatever they are at, since the last picture someone chose. */
	function openSlots(c: Context, conceptId: number): Idea[] {
		return openBatches(db, conceptId)
			.flatMap((batch) => slotsOf(batchView(batch, c.get("language"))))
			.filter(({ shot }) => shot?.decision == null);
	}

	/** What waits for a person, each with what is left to decide. */
	function waitingList(c: Context): { concepts: Waiting[]; version: string } {
		const concepts = toReview(db).map(({ id, label }) => {
			const open = openSlots(c, id);
			// A drawing that failed says nothing once another came.
			const slots = open.filter(({ step, shot }) => step !== "done" || shot?.shown !== undefined);
			return { id, label, card: activeCard(db, id), slots: slots.length > 0 ? slots : open.slice(0, 1) };
		});
		const seen = concepts.map(({ id, slots }) => [id, slots.map((slot) => [slot.id, versionOf(slot)])]);
		return { concepts, version: short(seen) };
	}

	app.get("/studio/review", (c) => page(c, <ToReviewPage frame={frameOf(c)} {...waitingList(c)} />));

	const listAnswer = (c: Context, list = waitingList(c)) =>
		c.html(
			<>
				<WaitingList {...list} language={c.get("language")} />
				<WaitingCount count={list.concepts.length} oob />
			</>,
		);

	app.get("/studio/review/list", (c) => {
		c.header("Cache-Control", "no-store");
		const list = waitingList(c);
		return c.req.query("seen") === list.version ? c.body(null, 204) : listAnswer(c, list);
	});

	app.get("/studio/history", (c) => {
		const all = pastPictures(db);
		const [outcome, defect] = [c.req.query("outcome"), c.req.query("defect")];
		const chosen = { outcome: isOutcome(outcome) ? outcome : undefined, defect: isDefect(defect) ? defect : undefined };
		const found = all.filter(
			(past) =>
				(chosen.outcome === undefined || past.outcome === chosen.outcome) &&
				(chosen.defect === undefined || past.defects.includes(chosen.defect)),
		);
		const counts = new Map<Outcome | Defect, number>();
		for (const one of all.flatMap((past) => [past.outcome, ...past.defects])) {
			counts.set(one, (counts.get(one) ?? 0) + 1);
		}
		const whole = c.req.query("all") === "1" || found.length <= HISTORY_FIRST;
		const address = new URLSearchParams({ outcome: chosen.outcome ?? "", defect: chosen.defect ?? "", all: "1" });
		return page(
			c,
			<HistoryPage
				frame={frameOf(c)}
				pictures={(whole ? found : found.slice(0, HISTORY_FIRST)).map((past) => ({
					...past,
					shown: shownPicture(past.pictureId),
				}))}
				total={all.length}
				{...chosen}
				counts={counts}
				more={whole ? undefined : { count: found.length - HISTORY_FIRST, href: `/studio/history?${address}` }}
			/>,
		);
	});

	app.get("/studio/history/:id", (c) => {
		const past = pastPicture(db, idOf(c.req.param("id")) ?? 0);
		if (past === undefined) {
			return c.notFound();
		}
		const scene = sceneById(db, past.sceneId ?? 0);
		return page(
			c,
			<PastPage
				frame={frameOf(c)}
				past={{ ...past, shown: shownPicture(past.pictureId) }}
				scene={scene && sceneRead(db, c.get("language"), scene.text)}
			/>,
		);
	});

	app.get("/studio/concepts/:id", (c) => {
		const concept = conceptOf(db, idOf(c.req.param("id")) ?? 0);
		if (concept === undefined) {
			return c.notFound();
		}
		const view = reviewOf(concept, c.get("language"));
		return page(
			c,
			<ReviewPage
				frame={frameOf(c)}
				view={view}
				closest={closestCards(db, concept, spoken(c))}
				family={currentRecipe(db)?.character ?? NOBODY}
				added={c.req.query("added") === "1"}
				next={toReview(db).find(({ id }) => id !== concept.id)}
			/>,
		);
	});

	/** What changed on the page since its parts were at the versions it names: each part by itself, or all of them. */
	app.get("/studio/concepts/:id/changes", (c) => {
		const language = c.get("language");
		const view = reviewOf(conceptAt(c), language);
		c.header("Cache-Control", "no-store");
		const seen = new Map(
			(c.req.query("seen") ?? "")
				.split(",")
				.filter((one) => one !== "")
				.map((one) => one.split(".") as [string, string]),
		);
		const open = view.batches.filter(({ batch }) => seen.has(`head-${batch.id}`));
		const slots = open.flatMap(slotsOf);
		const parts = [...open.map(({ batch }) => `head-${batch.id}`), ...slots.map(({ id }) => id)];
		const same = parts.length === seen.size && parts.every((id) => seen.has(id));
		if (!same || c.req.query("last") !== String(view.batches[0]?.batch.id ?? 0)) {
			return c.html(
				<>
					<Batches view={view} language={language} oob />
					<Around frame={frameOf(c)} view={view} />
				</>,
			);
		}
		const changed = new Set(parts.filter((id) => seen.get(id) !== view.versions.get(id)));
		if (changed.size === 0) {
			return c.body(null, 204);
		}
		return c.html(
			<>
				{open
					.filter(({ batch }) => changed.has(`head-${batch.id}`))
					.map((one) => (
						<BatchHead view={one} limit={view.limit} language={language} oob />
					))}
				{slots
					.filter(({ id }) => changed.has(id))
					.map((slot) => (
						<SlotView slot={slot} view={view} language={language} oob />
					))}
				<Actions view={view} language={language} oob />
				<Around frame={frameOf(c)} view={view} />
			</>,
		);
	});

	/** After a request for pictures: they show where they were asked for, or on the page where they are decided on. */
	function onItsWay(c: Context, conceptId: number): Response | Promise<Response> {
		const concept = conceptOf(db, conceptId);
		if (concept === undefined || c.req.header("hx-target") !== "batches") {
			return goTo(c, `/studio/concepts/${conceptId}`);
		}
		const view = reviewOf(concept, c.get("language"));
		return c.html(
			<>
				<Batches view={view} language={c.get("language")} />
				<Around frame={frameOf(c)} view={view} />
			</>,
		);
	}

	app.post("/studio/concepts/:id/retry", (c) => {
		const { id, label } = conceptAt(c);
		const drawn = batchesOf(db, id).length > 0;
		if (drawn) {
			harness.retry(id, c.get("person"));
		} else {
			harness.order({ label, by: c.get("person") });
		}
		return onItsWay(c, id);
	});

	app.post("/studio/concepts/:id/imagine", async (c) => {
		const { id } = conceptAt(c);
		const form = await formOf(c);
		harness.imagine(id, c.get("person"), field(form, "wish"), companyIn(form));
		return onItsWay(c, id);
	});

	app.post("/studio/concepts/:id/restage", (c) => {
		const { id } = conceptAt(c);
		harness.restage(id, c.get("person"));
		return onItsWay(c, id);
	});

	app.post("/studio/concepts/:id/change", async (c) => {
		const { id } = conceptAt(c);
		harness.changeCard(id, c.get("person"), field(await formOf(c), "asked"));
		return onItsWay(c, id);
	});

	app.post("/studio/concepts/:id/forget-photo", (c) => {
		dropPhotos(db, conceptAt(c).id);
		return reload(c);
	});

	app.post("/studio/batches/:id/continue", (c) => {
		const id = pathId(c);
		harness.goOn(id);
		const conceptId = batchOf(db, id)?.conceptId ?? null;
		return conceptId === null ? reload(c) : onItsWay(c, conceptId);
	});

	app.post("/studio/candidates/:id/approve", async (c) => {
		const id = pathId(c);
		const form = await formOf(c);
		const candidate = candidateOf(db, id);
		const shown = shownPicture(candidate?.pictureId);
		const crop = shown === undefined ? undefined : cropFrom(form, shown);
		const replace = field(form, "replace") === "1";
		approve(db, id, { by: c.get("person"), replace, crop }, spoken(c));
		if (field(form, "list") === "1") {
			c.header("HX-Retarget", "#waiting");
			c.header("HX-Reswap", "outerHTML");
			c.header("HX-Trigger", "saved");
			return listAnswer(c);
		}
		return goTo(c, `/studio/concepts/${batchOf(db, candidate?.batchId ?? 0)?.conceptId}?added=1`);
	});

	/** One idea of the page as it is after a click on it, with how many concepts still wait. */
	function slotOf(c: Context, candidateId: number): Response | Promise<Response> {
		const batch = batchOf(db, candidateOf(db, candidateId)?.batchId ?? 0);
		const concept = batch?.conceptId == null ? undefined : conceptOf(db, batch.conceptId);
		if (batch === undefined || concept === undefined) {
			throw new Refused("gone");
		}
		const language = c.get("language");
		const slot = slotsOf(batchView(batch, language)).find(({ shot, earlier }) =>
			[shot, ...earlier].some((one) => one?.id === candidateId),
		);
		return slot === undefined
			? reload(c)
			: c.html(
					<>
						<SlotView slot={slot} view={reviewOf(concept, language)} language={language} />
						<WaitingCount count={toReview(db).length} oob />
					</>,
				);
	}

	app.post("/studio/candidates/:id/reject", async (c) => {
		const reason = field(await formOf(c), "reason");
		reject(db, pathId(c), c.get("person"), isDefect(reason) ? reason : undefined);
		return slotOf(c, pathId(c));
	});

	app.post("/studio/candidates/:id/reconsider", (c) => {
		reconsider(db, pathId(c));
		return slotOf(c, pathId(c));
	});

	app.post("/studio/candidates/:id/fix", async (c) => {
		const form = await formOf(c);
		const batchId = harness.fix(
			pathId(c),
			c.get("person"),
			listOf(form, "defect").filter(isDefect),
			field(form, "asked"),
		);
		return onItsWay(c, batchOf(db, batchId)?.conceptId ?? 0);
	});

	// Printing.

	app.get("/studio/print", (c) => page(c, <PrintPage frame={frameOf(c)} cards={activeCards(db)} />));

	app.get("/studio/print/sheet", (c) => {
		const ids = new Set((c.req.queries("card") ?? []).map(idOf));
		const cards = activeCards(db).filter(({ id }) => ids.has(id));
		const word = c.req.query("word") === "1";
		return cards.length === 0
			? c.redirect("/studio/print")
			: page(c, <PrintSheet frame={frameOf(c)} cards={cards} word={word} />);
	});

	// The settings.

	app.get("/studio/settings", (c) => {
		const language = c.get("language");
		const { images, writer, reviewer, transcription, matcher } = providers;
		const recipe = currentRecipe(db);
		const line = (name: ProviderLine["name"], provider: Provider<{ baseUrl: string; model: string }>): ProviderLine => {
			if (provider === undefined || provider === "fake") {
				return { name, text: t(language, provider === "fake" ? "providerFake" : "providerNone") };
			}
			return { name, text: `${provider.model}, ${hostOf(provider)}` };
		};
		return page(
			c,
			<SettingsPage
				frame={frameOf(c)}
				settings={c.get("settings")}
				style={recipe && shown(c, recipe.style)}
				providers={[
					line("serviceImages", images),
					line("serviceWriter", writer),
					line("serviceReviewer", reviewer),
					line("serviceTranscription", transcription),
					line("serviceMatcher", matcher),
				]}
				hearsAt={typeof transcription === "object" ? hostOf(transcription) : undefined}
				meansAt={typeof matcher === "object" ? hostOf(matcher) : undefined}
				days={spending.days(7)}
			/>,
		);
	});

	app.post("/studio/settings", async (c) => {
		ownerOnly(c);
		const form = await formOf(c);
		const interfaceLanguage = field(form, "interfaceLanguage");
		const spokenLanguage = field(form, "spokenLanguage");
		const limit = field(form, "dailyLimit").replace(",", ".");
		const quickButtons = listOf(form, "quickButtons")
			.map((word) => word.trim())
			.filter((word) => word !== "")
			.slice(0, QUICK_BUTTONS_MAX);
		const style = form.style === undefined ? undefined : styleOf(kept(c, field(form, "style")));
		try {
			db.transaction(() => {
				changeSettings(db, {
					appName: field(form, "appName"),
					interfaceLanguage: isLanguage(interfaceLanguage) ? interfaceLanguage : undefined,
					...(isSpokenLanguage(spokenLanguage) ? { spokenLanguage } : {}),
					quickButtons,
					showWord: field(form, "showWord") === "1",
					listening: field(form, "continuous") === "1" ? "continuous" : "hold",
					dailyLimit: limit === "" ? Number.NaN : Number(limit),
				});
				if (style !== undefined && style !== currentRecipe(db)?.style) {
					addRecipe(db, { style, by: c.get("person") });
				}
			});
		} catch (error) {
			throw error instanceof RangeError ? new Refused("settingWrong") : error;
		}
		return reload(c);
	});
}
