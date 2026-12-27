// The studio's routes: the bank, the pictures to make and to decide on, the character, and the settings. What a person
// may not do is thrown as `Refused`, and the app answers it in their language (`app.tsx`).

import { createHash } from "node:crypto";
import type { Hono } from "hono";
import { CREDIT, fetchPictogram, searchPictograms } from "../../bank/arasaac.ts";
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
	changeCrop,
	changeKind,
	closestCards,
	conceptOf,
	earlierCards,
	findConcept,
	isKind,
	keepConcept,
	labelOf,
	restoreCard,
	splitAliases,
} from "../../bank/bank.ts";
import { keepPicture, pictureOf, readPicture, withoutMetadata } from "../../bank/pictures.ts";
import { Refused } from "../../bank/refused.ts";
import { changeSettings, QUICK_BUTTONS_MAX } from "../../bank/settings.ts";
import type { ImagesSetting, Provider } from "../../config.ts";
import {
	approve,
	type Batch,
	batchesOf,
	batchOf,
	type Candidate,
	candidateOf,
	candidatesOf,
	chooseCharacter,
	currentScene,
	draftBatches,
	dropPhotos,
	keepScene,
	reject,
	sceneById,
	toReview,
} from "../../generate/batches.ts";
import { type Defect, isDefect } from "../../generate/checks.ts";
import { isOutcome, type Outcome, pastPictures } from "../../generate/history.ts";
import { t } from "../../i18n.ts";
import type { Unmatched } from "../../live/unmatched.ts";
import { changePlaces, places } from "../../recipe/places.ts";
import { relativeIn, sceneOf } from "../../recipe/prompt.ts";
import {
	addRecipe,
	type Character,
	characterOf,
	currentRecipe,
	type Relative,
	type Role,
	recipes,
	relativesOf,
	starterConcepts,
	starterPictograms,
	starterPicture,
	starterRecipe,
	styleOf,
	useStarterRecipe,
} from "../../recipe/recipes.ts";
import { keptFrom, sameScene, sceneShown, sceneTyped, shownIn } from "../../recipe/wording.ts";
import { isLanguage, type Language } from "../../shared/language.ts";
import type { Send } from "../../shared/request.ts";
import { compared, isSpokenLanguage } from "../../shared/speech/index.ts";
import type { Shown } from "../../ui/picture.tsx";
import { BankPage, CardPage } from "../../ui/studio/bank.tsx";
import { HistoryPage } from "../../ui/studio/history.tsx";
import type { Frame } from "../../ui/studio/layout.tsx";
import { type Filled, NewPage, SceneFields, UploadPage } from "../../ui/studio/new.tsx";
import {
	ArasaacPage,
	type Pictogram,
	PrintPage,
	PrintSheet,
	type ProviderLine,
	SettingsPage,
	StarterPage,
} from "../../ui/studio/others.tsx";
import { DraftPage, Proposals, RecipePage } from "../../ui/studio/recipe.tsx";
import { Again, Batches, type BatchView, ReviewPage, type ReviewView, ToReviewPage } from "../../ui/studio/review.tsx";
import {
	type Context,
	type Env,
	field,
	fileOf,
	goTo,
	idOf,
	ownerOnly,
	page,
	reload,
	saved,
	sendPicture,
} from "../http.ts";
import type { Services } from "../services.ts";

/** Where a provider's requests go, as a person reads it. */
const hostOf = (provider: { baseUrl: string }) => new URL(provider.baseUrl).host;
const imagesHost = (images: Provider<ImagesSetting>) => (typeof images === "object" ? hostOf(images) : "localhost");

/** The cards the bank shows before someone asks for the rest. */
const CARDS_FIRST = 60;
/** The same for every picture drawn, each with what was said of it. */
const HISTORY_FIRST = 30;

/** The form of a request, with every value of a name that comes several times. */
const formOf = (c: Context): Promise<Record<string, unknown>> => c.req.parseBody({ all: true });

function listOf(form: Record<string, unknown>, name: string): string[] {
	const value = form[name];
	return (Array.isArray(value) ? value : [value]).filter((one) => typeof one === "string" && one !== "");
}

/** The id a route names, or the refusal of what is not there. */
function pathId(c: Context): number {
	const id = idOf(c.req.param("id"));
	if (id === undefined) {
		throw new Refused("gone");
	}
	return id;
}

/** The square the ranges chose in a picture, or `undefined` while nobody moved them, or for the whole of a square. */
function cropFrom(
	form: Record<string, unknown>,
	{ width, height }: { width: number; height: number },
): Crop | undefined {
	if (field(form, "cropped") !== "1") {
		return undefined;
	}
	const size = Number(field(form, "size"));
	const side = Math.min(width, height);
	const crop = {
		x: Number(field(form, "x")) * (width / side - size),
		y: Number(field(form, "y")) * (height / side - size),
		size,
	};
	return size === 1 && width === height ? undefined : crop;
}

export function studioRoutes(
	app: Hono<Env>,
	{ db, harness, spending, providers }: Services,
	{ unmatched, send }: { unmatched: Unmatched; send?: Send | undefined },
): void {
	const canDraw = harness.images !== undefined;
	const canWrite = harness.writer !== undefined;
	const spoken = (c: Context) => c.get("settings").spokenLanguage;

	const frameOf = (c: Context): Frame => ({
		language: c.get("language"),
		appName: c.get("settings").appName,
		owner: c.get("owner"),
		toReview: toReview(db).length,
		fakes: Object.values(providers).includes("fake"),
	});

	function shownPicture(id: number | null): Shown | undefined {
		if (id === null) {
			return undefined;
		}
		return db.get<Shown>("SELECT id AS pictureId, width, height FROM pictures WHERE id = :id", { id });
	}

	/** A candidate's scene, with the words a person may change it from. */
	function sceneFor({ sceneId }: Candidate, language: Language) {
		const scene = sceneId === null ? undefined : sceneById(db, sceneId);
		return scene === undefined ? undefined : { ...scene, words: sceneShown(db, language, scene.text, true) };
	}

	function batchView(batch: Batch, language: Language): BatchView {
		return {
			batch,
			candidates: candidatesOf(db, batch.id).map((candidate) => ({
				...candidate,
				shown: shownPicture(candidate.pictureId),
				scene: sceneFor(candidate, language),
			})),
		};
	}

	/** Changes whenever what a page shows of its batches does. */
	const versionOf = (batches: readonly BatchView[]): string => {
		const states = batches.map(({ batch, candidates }) => [
			batch.id,
			batch.state,
			batch.sceneId,
			candidates.map(({ id, state, decision }: Candidate) => [id, state, decision]),
		]);
		return createHash("sha256").update(JSON.stringify(states)).digest("hex").slice(0, 12);
	};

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

	function reviewOf(concept: Concept, language: Language): ReviewView {
		const batches = batchesOf(db, concept.id).map((batch) => batchView(batch, language));
		return {
			concept,
			card: activeCard(db, concept.id),
			batches,
			hasScene: currentScene(db, concept.id) !== undefined,
			otherIdeas: harness.hasOtherIdeas(concept.id),
			hasPhoto: batches.some(({ batch }) => batch.photoId !== null),
			canDraw: canDraw && currentRecipe(db) !== undefined,
			cost: harness.highestCost(harness.hasOtherIdeas(concept.id) ? harness.ideas : 1),
			oneCost: harness.highestCost(1),
			family: currentRecipe(db)?.character ?? { adults: [], siblings: [] },
			fixCost: harness.fixCost(),
			limit: spending.limit,
			version: versionOf(batches),
		};
	}

	/** A text the app keeps, as the person reads it, and what they sent, as the app keeps it. */
	const shown = (c: Context, text: string) => shownIn(db, c.get("language"), text);
	const kept = (c: Context, text: string) => keptFrom(db, c.get("language"), text);

	const readable = (c: Context, filled: Filled | undefined): Filled | undefined =>
		filled === undefined ? undefined : { ...filled, scene: sceneShown(db, c.get("language"), filled.scene, true) };

	function readableRecipe<R extends { character: Character; style: string }>(c: Context, recipe: R): R {
		const { description, top, bottom, shoes, pyjamas, coat, hat, gloves } = recipe.character;
		const words = Object.entries({ description, top, bottom, shoes, pyjamas, coat, hat, gloves });
		const read = Object.fromEntries(words.map(([name, text]) => [name, shown(c, text)]));
		return { ...recipe, character: { ...recipe.character, ...read }, style: shown(c, recipe.style) };
	}

	/** What the app already knows of `label`: its last scene, or the starter's. */
	function filledFor(c: Context, label: string): Filled | undefined {
		if (label === "") {
			return undefined;
		}
		const concept = findConcept(db, label, spoken(c));
		const scene = concept === undefined ? undefined : currentScene(db, concept.id);
		const starter = harness.starterFor(label);
		const known = concept ?? starter;
		if (known === undefined) {
			return undefined;
		}
		return {
			label,
			kind: known.kind,
			aliases: known.aliases.filter((alias) => alias !== known.label),
			scene: scene?.text ?? starter?.scene ?? "",
			withCharacter: scene?.withCharacter ?? starter?.child ?? true,
			inBank: concept !== undefined && activeCard(db, concept.id) !== undefined,
		};
	}

	// The bank.

	app.get("/studio", (c) => {
		const cards = activeCards(db);
		if (cards.length === 0 && c.get("owner") && currentRecipe(db) === undefined) {
			return c.redirect("/studio/recipe");
		}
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
			/>,
		);
	});

	app.get("/studio/pictures/:id", (c) => {
		const id = idOf(c.req.param("id"));
		return sendPicture(c, id === undefined ? undefined : pictureOf(db, id));
	});

	app.get("/studio/cards/:id", (c) => {
		const card = cardOf(db, idOf(c.req.param("id")) ?? 0);
		if (card === undefined) {
			return c.notFound();
		}
		const made = card.candidateId === null ? undefined : candidateOf(db, card.candidateId);
		const origin =
			made === undefined
				? undefined
				: { provider: made.provider ?? "", model: made.model ?? "", prompt: made.prompt ?? "" };
		const earlier = earlierCards(db, card.conceptId).filter(({ id }) => id !== card.id);
		return page(c, <CardPage frame={frameOf(c)} card={card} earlier={earlier} origin={origin} />);
	});

	app.post("/studio/cards/:id/words", async (c) => {
		const card = cardAt(c);
		const form = await formOf(c);
		const kind = field(form, "kind");
		db.transaction(() => {
			changeAliases(db, card.id, splitAliases(field(form, "aliases")), spoken(c));
			if (isKind(kind)) {
				changeKind(db, card.conceptId, kind);
			}
		});
		return saved(c);
	});

	app.post("/studio/cards/:id/crop", async (c) => {
		const card = cardAt(c);
		const form = await formOf(c);
		if (field(form, "whole") === "1") {
			changeCrop(db, card.id, undefined);
			return reload(c);
		}
		if (field(form, "cropped") === "1") {
			changeCrop(db, card.id, cropFrom(form, card));
		}
		return saved(c);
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

	/** Nothing is drawn before the family has said who it is: another family would be in its pictures. */
	function described(): void {
		const recipe = currentRecipe(db);
		if (recipe !== undefined && recipe.character.adults.length === 0) {
			throw new Refused("adultsFirst");
		}
	}

	app.get("/studio/new", (c) => {
		if (c.get("owner") && currentRecipe(db)?.character.adults.length === 0) {
			return c.redirect("/studio/recipe");
		}
		const label = (c.req.query("label") ?? "").trim();
		return page(
			c,
			<NewPage
				frame={frameOf(c)}
				label={label}
				filled={filledFor(c, label)}
				cost={harness.highestCost()}
				wanted={harness.ideas}
				canDraw={canDraw}
				canWrite={canWrite}
				imagesHost={imagesHost(providers.images)}
				family={currentRecipe(db)?.character ?? { adults: [], siblings: [] }}
				unmatched={unmatched.all()}
			/>,
		);
	});

	// The fields for the concept just typed. One the app knows nothing of leaves alone what a person wrote.
	app.get("/studio/new/fields", (c) => {
		const filled = filledFor(c, (c.req.query("label") ?? "").trim());
		if (filled === undefined && (c.req.query("filledFor") ?? "") === "") {
			return c.body(null, 204);
		}
		return c.html(<SceneFields filled={readable(c, filled)} canWrite={canWrite} language={c.get("language")} />);
	});

	app.post("/studio/new/write", async (c) => {
		const label = labelOf(field(await formOf(c), "label"), spoken(c));
		const written = await harness.write(label);
		const inBank = filledFor(c, label)?.inBank ?? false;
		return c.html(
			<SceneFields
				filled={readable(c, { ...written, label, inBank })}
				canWrite={canWrite}
				language={c.get("language")}
			/>,
		);
	});

	app.post("/studio/upload/order", async (c) => {
		described();
		const form = await formOf(c);
		const label = field(form, "label");
		const photo = await fileOf(form, "photo");
		// The fields count when a person changed them, and only for the concept they were filled for.
		const typed = field(form, "filledFor");
		const theirs = typed === "" || compared(typed, spoken(c)) === compared(label, spoken(c));
		const known = filledFor(c, label);
		const text = sceneTyped(db, c.get("language"), field(form, "scene"));
		const withCharacter = field(form, "withCharacter") === "1";
		const changed = text !== "" && (!sameScene(text, known?.scene ?? "") || withCharacter !== known?.withCharacter);
		const aliases = splitAliases(field(form, "aliases")).filter((alias) => alias.trim() !== "");
		const kind = field(form, "kind");
		const id = harness.order({
			label,
			by: c.get("person"),
			scene: theirs && changed ? { text, withCharacter } : undefined,
			aliases: theirs && (aliases.length > 0 || typed !== "") ? aliases : undefined,
			kind: theirs && isKind(kind) ? kind : undefined,
			photo,
			company: companyFrom(form, theirs && changed ? text : "", known?.scene),
		});
		return goTo(c, `/studio/concepts/${batchOf(db, id)?.conceptId}`);
	});

	app.post("/studio/unmatched/:id/forget", (c) => {
		unmatched.forget(pathId(c));
		return c.body("", 200);
	});

	app.get("/studio/upload", (c) =>
		page(c, <UploadPage frame={frameOf(c)} label={(c.req.query("label") ?? "").trim()} />),
	);

	// A family's own picture becomes a card as it is. `modelPicture` refuses to send one to any provider.
	app.post("/studio/upload/card", async (c) => {
		const form = await formOf(c);
		const bytes = await fileOf(form, "picture");
		if (bytes === undefined) {
			throw new Refused("notAPicture");
		}
		const kind = field(form, "kind");
		const aliases = splitAliases(field(form, "aliases"));
		const language = spoken(c);
		const cardId = db.transaction(() => {
			const concept = keepConcept(
				db,
				{ label: field(form, "label"), kind: isKind(kind) ? kind : "object", aliases },
				language,
			);
			return addCard(
				db,
				{
					conceptId: concept.id,
					pictureId: keepPicture(db, "upload", withoutMetadata(bytes)),
					source: "upload",
					by: c.get("person"),
					replace: field(form, "replace") === "1",
					aliases: aliases.some((alias) => alias.trim() !== "") ? aliases : undefined,
				},
				language,
			);
		});
		return goTo(c, `/studio/cards/${cardId}`);
	});

	// The review.

	app.get("/studio/review", (c) => {
		const concepts = toReview(db).map(({ id, label }) => {
			const batches = batchesOf(db, id).map((batch) => batchView(batch, c.get("language")));
			const pictures = batches
				.flatMap(({ candidates }) => candidates.filter(({ replaced, decision }) => !replaced && decision === null))
				.flatMap(({ shown }) => shown ?? []);
			return {
				id,
				label,
				pictures: pictures.slice(0, 4),
				stopped: pictures.length === 0 && batches[0]?.batch.state !== "running",
			};
		});
		return page(c, <ToReviewPage frame={frameOf(c)} concepts={concepts} />);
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
					scene:
						past.sceneId === null
							? undefined
							: sceneShown(db, c.get("language"), sceneById(db, past.sceneId)?.text ?? ""),
				}))}
				total={all.length}
				{...chosen}
				counts={counts}
				more={whole ? undefined : { count: found.length - HISTORY_FIRST, href: `/studio/history?${address}` }}
			/>,
		);
	});

	app.get("/studio/concepts/:id", (c) => {
		const concept = conceptOf(db, idOf(c.req.param("id")) ?? 0);
		return concept === undefined
			? c.notFound()
			: page(
					c,
					<ReviewPage
						frame={frameOf(c)}
						view={reviewOf(concept, c.get("language"))}
						closest={closestCards(db, concept, spoken(c))}
					/>,
				);
	});

	app.get("/studio/concepts/:id/batches", (c) => {
		const view = reviewOf(conceptAt(c), c.get("language"));
		const language = c.get("language");
		c.header("Cache-Control", "no-store");
		if (c.req.query("seen") === view.version) {
			return c.body(null, 204);
		}
		return c.html(
			<>
				<Batches view={view} language={language} />
				<Again view={view} language={language} oob />
			</>,
		);
	});

	app.post("/studio/concepts/:id/retry", (c) => {
		described();
		harness.retry(conceptAt(c).id, c.get("person"));
		return reload(c);
	});

	app.post("/studio/concepts/:id/scene", async (c) => {
		described();
		const form = await formOf(c);
		const withCharacter = field(form, "withCharacter") === "1";
		const text = sceneTyped(db, c.get("language"), field(form, "scene"));
		harness.redraw(conceptAt(c).id, c.get("person"), text, withCharacter, companyFrom(form, text));
		return reload(c);
	});

	app.post("/studio/concepts/:id/forget-photo", (c) => {
		dropPhotos(db, conceptAt(c).id);
		return reload(c);
	});

	app.post("/studio/batches/:id/continue", (c) => {
		harness.goOn(pathId(c));
		return reload(c);
	});

	app.post("/studio/candidates/:id/approve", async (c) => {
		const id = pathId(c);
		const form = await formOf(c);
		const picture = shownPicture(candidateOf(db, id)?.pictureId ?? null);
		const crop = picture === undefined ? undefined : cropFrom(form, picture);
		const replace = field(form, "replace") === "1";
		const cardId = approve(db, id, { by: c.get("person"), replace, crop }, spoken(c));
		return goTo(c, `/studio/cards/${cardId}`);
	});

	app.post("/studio/candidates/:id/reject", async (c) => {
		const reason = field(await formOf(c), "reason");
		reject(db, pathId(c), c.get("person"), isDefect(reason) ? reason : undefined);
		return reload(c);
	});

	app.post("/studio/candidates/:id/fix", async (c) => {
		const defects = listOf(await formOf(c), "defect").filter(isDefect);
		harness.fix(pathId(c), c.get("person"), defects);
		return reload(c);
	});

	// The recipe.

	app.get("/studio/recipe", (c) => {
		const [recipe, ...earlier] = recipes(db);
		return page(
			c,
			<RecipePage
				frame={frameOf(c)}
				recipe={recipe === undefined ? undefined : readableRecipe(c, recipe)}
				places={places(db).map((place) => ({ ...place, description: shown(c, place.description) }))}
				earlier={earlier.map((one) => readableRecipe(c, one))}
				reference={shownPicture(recipe?.referenceId ?? null)}
				starter={readableRecipe(c, starterRecipe())}
				cost={harness.characterCost()}
				canDraw={canDraw}
				imagesHost={imagesHost(providers.images)}
			/>,
		);
	});

	/** Everyone of a role in a form. One the family already had keeps their number, and no number is given twice. */
	function relativesFrom(form: Record<string, unknown>, role: Role): Relative[] {
		const column = (name: string) => [form[`${role}${name}`] ?? []].flat().map(String);
		const [ids, names, looks] = [column("Id"), column("Name"), column("Looks")];
		const had = recipes(db).flatMap(({ character }) => character[`${role}s`].map(({ id }) => id));
		let last = Math.max(0, ...had);
		return names.map((name, index) => {
			const id = had.find((one) => String(one) === ids[index]) ?? ++last;
			return { id, name, description: looks[index] ?? "" };
		});
	}
	/** Who is with the child: whom the scene names, or was chosen beside it, or was in the scene before. */
	const companyFrom = (form: Record<string, unknown>, scene: string, before = "") => {
		const who = (role: Role) =>
			relativeIn(role, scene) ?? idOf(field(form, role)) ?? (scene === "" ? undefined : relativeIn(role, before));
		return { adult: who("adult"), sibling: who("sibling") };
	};

	const characterFrom = (c: Context, form: Record<string, unknown>): Parameters<typeof characterOf>[0] => ({
		adults: relativesFrom(form, "adult"),
		siblings: relativesFrom(form, "sibling"),
		description: kept(c, field(form, "description")),
		pronoun: field(form, "pronoun"),
		top: kept(c, field(form, "top")),
		bottom: kept(c, field(form, "bottom")),
		shoes: kept(c, field(form, "shoes")),
		pyjamas: kept(c, field(form, "pyjamas")),
		coat: kept(c, field(form, "coat")),
		hat: kept(c, field(form, "hat")),
		gloves: kept(c, field(form, "gloves")),
		swimsuit: field(form, "swimsuit"),
	});

	app.post("/studio/recipe/starter", async (c) => {
		ownerOnly(c);
		const form = await formOf(c);
		const adults = relativesOf("adult", relativesFrom(form, "adult"));
		const siblings = relativesOf("sibling", relativesFrom(form, "sibling"));
		if (currentRecipe(db) === undefined) {
			useStarterRecipe(db, c.get("person"), { adults, siblings });
		}
		return goTo(c, "/studio/starter");
	});

	app.post("/studio/recipe", async (c) => {
		ownerOnly(c);
		const current = currentRecipe(db);
		if (current === undefined) {
			throw new Refused("noRecipe");
		}
		const form = await formOf(c);
		const character = characterOf(characterFrom(c, form));
		const style = styleOf(kept(c, field(form, "style")));
		addRecipe(db, { character, style, referenceId: current.referenceId, by: c.get("person") });
		return reload(c);
	});

	app.post("/studio/recipe/places", async (c) => {
		ownerOnly(c);
		const form = await formOf(c);
		const column = (name: string) => [form[name] ?? []].flat().map(String);
		const [ids, looks] = [column("placeId"), column("placeLooks")];
		changePlaces(
			db,
			column("placeName").map((name, index) => ({
				id: idOf(ids[index] ?? ""),
				name,
				description: kept(c, looks[index] ?? ""),
			})),
		);
		return reload(c);
	});

	app.post("/studio/upload/character", async (c) => {
		ownerOnly(c);
		const form = await formOf(c);
		const drawing = await fileOf(form, "drawing");
		const draftId = harness.propose({
			character: characterOf(characterFrom(c, form)),
			style: kept(c, field(form, "style")),
			by: c.get("person"),
			drawing,
		});
		return goTo(c, `/studio/drafts/${draftId}`);
	});

	/** A draft's proposals, or nothing when there is no such draft. */
	function proposals(c: Context, draftId: number) {
		const [batch] = draftBatches(db, draftId);
		if (batch === undefined) {
			return undefined;
		}
		const view = batchView(batch, c.get("language"));
		const version = versionOf([view]);
		const language = c.get("language");
		return {
			version,
			html: <Proposals draftId={draftId} view={view} version={version} limit={spending.limit} language={language} />,
		};
	}

	app.get("/studio/drafts/:id", (c) => {
		const shown = proposals(c, idOf(c.req.param("id")) ?? 0);
		return shown === undefined ? c.notFound() : page(c, <DraftPage frame={frameOf(c)}>{shown.html}</DraftPage>);
	});

	app.get("/studio/drafts/:id/proposals", (c) => {
		const shown = proposals(c, pathId(c));
		c.header("Cache-Control", "no-store");
		return shown === undefined || shown.version === c.req.query("seen") ? c.body(null, 204) : c.html(shown.html);
	});

	app.post("/studio/drafts/:id/choose", async (c) => {
		ownerOnly(c);
		const candidateId = idOf(field(await formOf(c), "candidate")) ?? 0;
		chooseCharacter(db, pathId(c), candidateId, c.get("person"));
		return goTo(c, "/studio/starter");
	});

	// The starter list.

	/** Whether the recipe shows the starter's own character, whose pictures then fit. */
	function hasStarterCharacter(): boolean {
		const recipe = currentRecipe(db);
		const reference = db.get<{ origin: string }>("SELECT origin FROM pictures WHERE id = :id", {
			id: recipe?.referenceId ?? 0,
		});
		return reference?.origin === "starter";
	}

	app.get("/studio/starter", (c) => {
		const language = spoken(c);
		const inBank = new Set(activeCards(db).map(({ label }) => compared(label, language)));
		const concepts = starterConcepts(language);
		return page(
			c,
			<StarterPage
				frame={frameOf(c)}
				concepts={concepts}
				inBank={new Set(concepts.map(({ label }) => label).filter((label) => inBank.has(compared(label, language))))}
				withPictures={hasStarterCharacter()}
				canDraw={canDraw && currentRecipe(db) !== undefined}
				costEach={harness.highestCost()}
				left={Math.max(0, spending.limit - spending.today())}
			/>,
		);
	});

	app.get("/studio/starter-pictures/:name", (c) => {
		const known = starterConcepts(spoken(c)).find(({ picture }) => picture === c.req.param("name"));
		const picture = known?.picture === undefined ? undefined : readPicture(starterPicture(known.picture));
		if (picture === undefined) {
			return c.notFound();
		}
		c.header("Content-Type", picture.type);
		// Not for ever, as a bank's picture is: a release may draw one again under the same name.
		c.header("Cache-Control", "private, max-age=86400");
		return c.body(picture.data);
	});

	/** The starter's concepts a form ticked. */
	async function ticked(c: Context) {
		const labels = listOf(await formOf(c), "label");
		const chosen = starterConcepts(spoken(c)).filter(({ label }) => labels.includes(label));
		if (chosen.length === 0) {
			throw new Refused("starterNone");
		}
		return chosen;
	}

	app.post("/studio/starter/pictures", async (c) => {
		const chosen = await ticked(c);
		const recipe = currentRecipe(db);
		if (recipe === undefined || !hasStarterCharacter()) {
			throw new Refused("noRecipe");
		}
		const language = spoken(c);
		db.transaction(() => {
			for (const { label, kind, aliases, scene, child, picture, crop } of chosen) {
				if (picture === undefined) {
					continue;
				}
				const concept = keepConcept(db, { label, kind, aliases }, language);
				keepScene(db, concept.id, sceneOf(label, scene, child), "starter");
				const pictureId = keepPicture(db, "starter", starterPicture(picture));
				addCard(
					db,
					{
						conceptId: concept.id,
						pictureId,
						source: "starter",
						recipeVersion: recipe.version,
						by: c.get("person"),
						replace: false,
						crop,
					},
					language,
				);
			}
		});
		return goTo(c, "/studio");
	});

	app.post("/studio/starter/generate", async (c) => {
		described();
		const chosen = await ticked(c);
		for (const { label } of chosen) {
			harness.order({ label, by: c.get("person") });
		}
		return goTo(c, "/studio/review");
	});

	// ARASAAC.

	app.get("/studio/arasaac", async (c) => {
		const language = spoken(c);
		const query = (c.req.query("q") ?? "").trim().slice(0, 60);
		const taken = new Set(activeCards(db).flatMap(({ aliases }) => aliases.map((alias) => compared(alias, language))));
		const found: Pictogram[] | undefined =
			query === ""
				? undefined
				: (await searchPictograms(query, language, send)).map(({ id, label }) => ({ id, label, aliases: [] }));
		const suggested = starterPictograms(language)
			.filter(({ label }) => !taken.has(compared(label, language)))
			.map(({ label, aliases, ids }) => ({ label, pictograms: ids.map((id) => ({ id, label, aliases })) }));
		return page(
			c,
			<ArasaacPage frame={frameOf(c)} query={query} found={found} suggested={suggested} credit={CREDIT} />,
		);
	});

	// Through the app: the page loads from no other site, and ARASAAC sees no one's browser.
	app.get("/studio/arasaac/pictures/:id", async (c) => {
		const picture = readPicture(await fetchPictogram(pathId(c), send));
		return sendPicture(c, picture);
	});

	app.post("/studio/arasaac", async (c) => {
		const form = await formOf(c);
		const id = idOf(field(form, "id"));
		if (id === undefined) {
			throw new Refused("gone");
		}
		const language = spoken(c);
		const label = labelOf(field(form, "label"), language);
		const bytes = await fetchPictogram(id, send);
		const cardId = db.transaction(() => {
			const concept = keepConcept(db, { label, kind: "core", aliases: splitAliases(field(form, "aliases")) }, language);
			return addCard(
				db,
				{
					conceptId: concept.id,
					pictureId: keepPicture(db, "arasaac", bytes),
					source: "arasaac",
					credit: CREDIT,
					by: c.get("person"),
					replace: false,
				},
				language,
			);
		});
		return goTo(c, `/studio/cards/${cardId}`);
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
				providers={[
					line("serviceImages", images),
					line("serviceWriter", writer),
					line("serviceReviewer", reviewer),
					line("serviceTranscription", transcription),
					line("serviceMatcher", matcher),
				]}
				hearsAt={typeof transcription === "object" ? hostOf(transcription) : undefined}
				meansAt={typeof matcher === "object" ? hostOf(matcher) : undefined}
				today={spending.today()}
				days={spending.days(14)}
			/>,
		);
	});

	app.post("/studio/settings", async (c) => {
		ownerOnly(c);
		const form = await formOf(c);
		const interfaceLanguage = field(form, "interfaceLanguage");
		const spokenLanguage = field(form, "spokenLanguage");
		const limit = field(form, "dailyLimit").replace(",", ".");
		const quickButtons = splitAliases(field(form, "quickButtons"))
			.map((word) => word.trim())
			.filter((word) => word !== "")
			.slice(0, QUICK_BUTTONS_MAX);
		try {
			changeSettings(db, {
				appName: field(form, "appName"),
				interfaceLanguage: isLanguage(interfaceLanguage) ? interfaceLanguage : undefined,
				...(isSpokenLanguage(spokenLanguage) ? { spokenLanguage } : {}),
				quickButtons,
				showWord: field(form, "showWord") === "1",
				listening: field(form, "continuous") === "1" ? "continuous" : "hold",
				dailyLimit: limit === "" ? Number.NaN : Number(limit),
			});
		} catch (error) {
			throw error instanceof RangeError ? new Refused("settingWrong") : error;
		}
		return reload(c);
	});
}
