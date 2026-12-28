// The studio's routes: the bank, the pictures to make and to decide on, printing and the settings. Who and what the
// pictures show is in `family.tsx`. What a person may not do is thrown as `Refused`, and the app answers it in their
// language (`app.tsx`).

import type { Hono } from "hono";
import { activeCard, activeCards, addCard, conceptOf, findConcept, hasNoWords, keepConcept } from "../../bank/bank.ts";
import { keepPicture, withoutMetadata } from "../../bank/pictures.ts";
import { Refused } from "../../bank/refused.ts";
import { changeSettings, QUICK_BUTTONS_MAX } from "../../bank/settings.ts";
import type { ImagesSetting, Provider } from "../../config.ts";
import { batchOf, sceneById, toReview } from "../../generate/batches.ts";
import { type Defect, isDefect } from "../../generate/checks.ts";
import { isOutcome, type Outcome, pastPicture, pastPictures } from "../../generate/history.ts";
import { t } from "../../i18n.ts";
import type { Unmatched } from "../../live/unmatched.ts";
import { addRecipe, currentRecipe, styleOf } from "../../recipe/recipes.ts";
import { sceneRead } from "../../recipe/wording.ts";
import { isLanguage } from "../../shared/language.ts";
import { isSpokenLanguage } from "../../shared/speech/index.ts";
import { HistoryPage, PastPage } from "../../ui/studio/history.tsx";
import { Known, NewPage, UploadPage } from "../../ui/studio/new.tsx";
import { PrintSheet, type ProviderLine, SettingsPage } from "../../ui/studio/others.tsx";
import { type Context, type Env, field, fileOf, goTo, idOf, ownerOnly, page, pathId, reload } from "../http.ts";
import type { Services } from "../services.ts";
import { bankRoutes } from "./bank.tsx";
import { chooseRoutes } from "./choose.tsx";
import { familyRoutes } from "./family.tsx";
import { formOf, listOf, pagesOf } from "./pages.ts";

/** Where a provider's requests go, as a person reads it. */
const hostOf = (provider: { baseUrl: string }) => new URL(provider.baseUrl).host;
const imagesHost = (images: Provider<ImagesSetting>) => (typeof images === "object" ? hostOf(images) : "localhost");

/** The pictures ever drawn that their page shows before someone asks for the rest, each with what was said of it. */
const HISTORY_FIRST = 30;

const NOBODY = { adults: [], siblings: [] };

/** Where the bank shows what had a page of its own. */
const MOVED = {
	"/studio/review": "/studio?show=waiting",
	"/studio/starter": "/studio?show=ready",
	"/studio/print": "/studio?select=1",
	"/studio/family/pictures": "/studio?show=outdated",
};

export function studioRoutes(app: Hono<Env>, services: Services, unmatched: Unmatched): void {
	const { db, harness, spending, providers } = services;
	const { spoken, shown, kept, frameOf, shownPicture, companyIn } = pagesOf(services);

	// First: it leads to the first steps from anywhere until they are done.
	familyRoutes(app, services, imagesHost(providers.images));
	for (const [before, now] of Object.entries(MOVED)) {
		app.get(before, (c) => c.redirect(now));
	}
	bankRoutes(app, services);
	chooseRoutes(app, services);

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

	// Every picture drawn.

	app.get("/studio/history", (c) => {
		const concept = conceptOf(db, idOf(c.req.query("concept")) ?? 0);
		const all = pastPictures(db).filter((past) => concept === undefined || past.concept?.id === concept.id);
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
		const address = new URLSearchParams({
			...(concept === undefined ? {} : { concept: String(concept.id) }),
			outcome: chosen.outcome ?? "",
			defect: chosen.defect ?? "",
			all: "1",
		});
		return page(
			c,
			<HistoryPage
				frame={frameOf(c)}
				pictures={(whole ? found : found.slice(0, HISTORY_FIRST)).map((past) => ({
					...past,
					shown: shownPicture(past.pictureId),
				}))}
				total={all.length}
				concept={concept}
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
				card={activeCard(db, past.concept?.id ?? 0)}
			/>,
		);
	});

	app.get("/studio/print/sheet", (c) => {
		const ids = new Set((c.req.queries("card") ?? []).map(idOf));
		const cards = activeCards(db).filter(({ id }) => ids.has(id));
		const word = c.req.query("word") === "1";
		return cards.length === 0
			? c.redirect("/studio?select=1")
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
