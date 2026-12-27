// Who and what every picture shows: the first steps, which come before the rest of the studio, then the child, the
// adults, the other children and the places, and the pictures that come with the app. Only the owner changes them.

import type { Hono } from "hono";
import { activeCards, addCard, keepConcept } from "../../bank/bank.ts";
import { keepPicture, pictureOf, readPicture } from "../../bank/pictures.ts";
import { Refused } from "../../bank/refused.ts";
import { chooseCharacter, draftBatches, draftOf, keepScene } from "../../generate/batches.ts";
import { outdatedCards } from "../../generate/likeness.ts";
import { slotsOf } from "../../generate/slots.ts";
import { t } from "../../i18n.ts";
import { isSubject, type Subject } from "../../recipe/advice.ts";
import { englishOf } from "../../recipe/english.ts";
import { changePlace, places, removePlace } from "../../recipe/places.ts";
import { sceneOf } from "../../recipe/prompt.ts";
import {
	addRecipe,
	CHILD_TEXTS,
	type Character,
	type Child,
	type ChildText,
	characterWith,
	childOf,
	childWith,
	currentRecipe,
	hasStarterPortrait,
	PORTRAYED,
	type Recipe,
	type Relative,
	ROLES,
	type Role,
	recipes,
	recipeVersion,
	relativesOf,
	relativesWith,
	starterConcepts,
	starterFamily,
	starterPicture,
	starterRecipe,
	styleOf,
	useStarterRecipe,
} from "../../recipe/recipes.ts";
import { keptFrom, shownIn } from "../../recipe/wording.ts";
import { MessagePage } from "../../ui/message.tsx";
import {
	ChildPage,
	FamilyPage,
	OutdatedPage,
	PersonPage,
	PlacePage,
	PlacesPage,
	PortraitChoice,
	PortraitPage,
	Portraits,
	ROLE_PATH,
} from "../../ui/studio/family.tsx";
import { StarterPage } from "../../ui/studio/others.tsx";
import { Assisted, Checked, type Found, hasRemarks } from "../../ui/studio/people.tsx";
import {
	STEPS,
	StartChild,
	StartDone,
	StartFamily,
	StartOwnChild,
	StartPictures,
	StartPortrait,
	type Step,
} from "../../ui/studio/start.tsx";
import { type Context, type Env, field, fileOf, goTo, idOf, ownerOnly, page } from "../http.ts";
import type { Services } from "../services.ts";
import { formOf, listOf, pagesOf, versionOf } from "./pages.ts";

/** What can be reached before the first steps are done: they need it, to go on at the daily limit too. */
const BEFORE = /^\/studio\/(start|drafts|batches|settings|advice|pictures|starter-pictures|upload\/child)(\/|$)/;

const PEOPLE = Object.fromEntries(ROLES.map((role) => [ROLE_PATH[role], role])) as Record<string, Role>;

export function familyRoutes(app: Hono<Env>, services: Services, imagesHost: string): void {
	const { db, harness, spending } = services;
	const { spoken, frameOf, shownPicture, batchView, isStarted, starterView } = pagesOf(services);
	const canDraw = harness.images !== undefined;
	const assistant = harness.assistant !== undefined;

	// Nothing of the studio opens before the family has said who it is: another family would be in its pictures.
	const first = async (c: Context, next: () => Promise<void>) => {
		if (isStarted() || BEFORE.test(c.req.path)) {
			return next();
		}
		if (c.req.method !== "GET") {
			throw new Refused("noRecipe");
		}
		return c.get("owner")
			? c.redirect("/studio/start")
			: page(c, <MessagePage language={c.get("language")} title="notReadyTitle" text="notReady" />);
	};
	app.use("/studio", first);
	app.use("/studio/*", first);

	/** A text the app keeps, as the person reads it, and what they sent, as the app keeps it. */
	const shown = (c: Context, text: string) => shownIn(db, c.get("language"), text);
	const kept = (c: Context, text: string) => keptFrom(db, c.get("language"), text);

	const childShown = (c: Context, child: Child) => childWith(child, (text) => shown(c, text));
	const relativesShown = (c: Context, people: readonly Relative[]) => relativesWith(people, (text) => shown(c, text));
	const characterShown = (c: Context, character: Character) => characterWith(character, (text) => shown(c, text));

	function recipeNow(): Recipe {
		const recipe = currentRecipe(db);
		if (recipe === undefined) {
			throw new Refused("noRecipe");
		}
		return recipe;
	}

	// The assistant, and what is looked at once before a description is used.

	/** What a form says of a subject, by the names the assistant knows. */
	function fieldsOf(form: Record<string, unknown>, subject: Subject): Record<string, string> {
		const names = subject === "child" ? [...CHILD_TEXTS, "pronoun", "swimsuit"] : ["description"];
		return Object.fromEntries(names.map((name) => [name, field(form, name)]));
	}

	/** What everyone but the child, or the adult or sibling of number `who`, looks like: a new look is told apart. */
	function othersThan(c: Context, subject: Subject, who: number | undefined): string[] {
		const character = currentRecipe(db)?.character;
		if (character === undefined) {
			return [];
		}
		const { description, top, bottom, shoes, ...family } = characterShown(c, character);
		const child = subject === "child" ? [] : [[description, top, bottom, shoes].join(", ")];
		const relatives = ROLES.flatMap((role) => family[`${role}s`].filter(({ id }) => role !== subject || id !== who));
		return [...child, ...relatives.map((one) => one.description)];
	}

	async function lookAt(
		c: Context,
		subject: Subject,
		fields: Record<string, string>,
		who: number | undefined,
	): Promise<Found> {
		const { remarks, advice } = await harness.check(
			{ subject, fields, others: othersThan(c, subject, who) },
			c.get("language"),
		);
		// What is already written is no suggestion.
		const better = Object.entries(advice.fields).filter(([name, text]) => text !== fields[name]);
		return { subject, remarks, advice: { ...advice, fields: Object.fromEntries(better) } };
	}

	/** What to look at first, once: the same form sent again is used as it is. `undefined` when there is nothing to say. */
	function toCheck(c: Context, found: readonly Found[], action: string) {
		const language = c.get("language");
		const said = found.filter(hasRemarks);
		return said.length === 0
			? undefined
			: c.html(
					<Checked found={said} language={language}>
						<input type="hidden" name="checked" value="1" />
						<p class="text-sm">{t(language, "checkAgain", { action })}</p>
					</Checked>,
				);
	}

	/** What to look at first in a form about one subject, unless it was looked at already. */
	async function checkedOnce(
		c: Context,
		form: Record<string, unknown>,
		subject: Subject,
		fields: Record<string, string>,
		action: string,
		who?: number,
	) {
		return field(form, "checked") === "1" ? undefined : toCheck(c, [await lookAt(c, subject, fields, who)], action);
	}

	app.post("/studio/advice/:subject", async (c) => {
		ownerOnly(c);
		const subject = c.req.param("subject");
		if (!isSubject(subject)) {
			return c.notFound();
		}
		const form = await formOf(c);
		const fields = fieldsOf(form, subject);
		const advice = await harness.advise(
			{
				subject,
				fields,
				note: field(form, "note"),
				others: othersThan(c, subject, idOf(c.req.query("who") ?? "")),
				mode: "complete",
			},
			c.get("language"),
		);
		return c.html(<Assisted subject={subject} advice={advice} before={fields} language={c.get("language")} />);
	});

	// The first steps.

	/** The steps that are done. */
	function doneSteps(): Step[] {
		const done = { child: currentRecipe(db) !== undefined, family: isStarted(), pictures: activeCards(db).length > 0 };
		return STEPS.filter((step) => done[step]);
	}

	app.get("/studio/start", (c) => {
		if (!c.get("owner")) {
			return isStarted()
				? c.redirect("/studio")
				: page(c, <MessagePage language={c.get("language")} title="notReadyTitle" text="notReady" />);
		}
		const recipe = currentRecipe(db);
		const [frame, done, language] = [frameOf(c), doneSteps(), c.get("language")];
		const asked = c.req.query("step");
		if (asked === undefined && isStarted()) {
			return c.redirect("/studio");
		}
		if (isStarted() && asked === "done") {
			return page(c, <StartDone frame={frame} cards={activeCards(db).length} />);
		}
		if (isStarted() && asked === "pictures") {
			return page(c, <StartPictures frame={frame} done={done} view={starterView(c)} />);
		}
		if (recipe !== undefined && asked !== "child") {
			const { adults, siblings } = recipe.character;
			return page(
				c,
				<StartFamily
					frame={frame}
					done={done}
					adults={adults.length > 0 ? relativesShown(c, adults) : starterFamily(language)}
					siblings={relativesShown(c, siblings)}
					assistant={assistant}
				/>,
			);
		}
		return page(
			c,
			<StartChild
				frame={frame}
				done={done}
				starter={childShown(c, starterRecipe().character)}
				pictures={starterConcepts(spoken(c)).filter(({ picture }) => picture !== undefined).length}
				portrait={recipe === undefined || hasStarterPortrait(db) ? undefined : shownPicture(recipe.referenceId)}
				canDraw={canDraw}
			/>,
		);
	});

	/** What a new child starts from: nothing of who they are, and the clothes few families change. */
	function blank(c: Context): { child: Partial<Child>; style: string } {
		const { character, style } = starterRecipe();
		const { pyjamas, coat, hat, gloves, swimsuit } = childShown(c, character);
		return { child: { pyjamas, coat, hat, gloves, swimsuit }, style: shown(c, style) };
	}

	app.get("/studio/start/child", (c) => {
		ownerOnly(c);
		return page(
			c,
			<StartOwnChild
				frame={frameOf(c)}
				done={doneSteps()}
				{...blank(c)}
				assistant={assistant}
				imagesHost={canDraw ? imagesHost : undefined}
			/>,
		);
	});

	app.post("/studio/start/child", (c) => {
		ownerOnly(c);
		const { adults = [], siblings = [] } = currentRecipe(db)?.character ?? {};
		if (currentRecipe(db) === undefined || !hasStarterPortrait(db)) {
			useStarterRecipe(db, c.get("person"), { adults, siblings });
		}
		return goTo(c, "/studio/start?step=family");
	});

	/** Every number someone of a role ever had. */
	const numbersOf = (role: Role): number[] =>
		recipes(db).flatMap(({ character }) => character[`${role}s`].map(({ id }) => id));

	/** A number for someone new: no number is ever given twice, since older scenes still name whoever had it. */
	const nextNumber = (role: Role): number => 1 + Math.max(0, ...numbersOf(role));

	/** Everyone of a role in the form of the second step. */
	function relativesFrom(form: Record<string, unknown>, role: Role): Relative[] {
		const column = (name: string) => [form[`${role}${name}`] ?? []].flat().map(String);
		const [ids, names, looks] = [column("Id"), column("Name"), column("Looks")];
		const had = numbersOf(role);
		let next = nextNumber(role);
		return names.map((name, index) => {
			const id = had.find((one) => String(one) === ids[index]) ?? next++;
			return { id, name, description: looks[index] ?? "" };
		});
	}

	app.post("/studio/start/family", async (c) => {
		ownerOnly(c);
		const recipe = recipeNow();
		const form = await formOf(c);
		const adults = relativesOf("adult", relativesFrom(form, "adult"));
		const siblings = relativesOf("sibling", relativesFrom(form, "sibling"));
		if (field(form, "checked") !== "1") {
			// Those who come with the app, and those looked at before, have nothing left to say.
			const known = [
				...starterFamily(c.get("language")),
				...relativesShown(c, [...recipe.character.adults, ...recipe.character.siblings]),
			].map(({ description }) => description);
			const people = [
				...adults.map((one) => ({ subject: "adult" as const, ...one })),
				...siblings.map((one) => ({ subject: "sibling" as const, ...one })),
			];
			const found = await Promise.all(
				people.map(async ({ subject, id, name, description }, at) => ({
					...(known.includes(description)
						? { subject, remarks: [], advice: { fields: {}, problems: [] } }
						: await lookAt(c, subject, { description }, id)),
					of: { name, at },
				})),
			);
			const answer = toCheck(c, found, t(c.get("language"), "continue"));
			if (answer !== undefined) {
				return answer;
			}
		}
		const character = { ...recipe.character, adults, siblings };
		addRecipe(db, { ...recipe, character, by: c.get("person") });
		return goTo(c, "/studio/start?step=pictures");
	});

	// The family.

	app.get("/studio/family", (c) => {
		const { character, referenceId, version } = recipeNow();
		const seen = new Set([referenceId]);
		const earlier = recipes(db)
			.filter((one) => one.version !== version && !seen.has(one.referenceId) && seen.add(one.referenceId))
			.map((one) => ({
				version: one.version,
				createdAt: one.createdAt,
				description: shown(c, one.character.description),
				shown: shownPicture(one.referenceId),
			}));
		return page(
			c,
			<FamilyPage
				frame={frameOf(c)}
				character={characterShown(c, character)}
				portrait={shownPicture(referenceId)}
				outdated={outdatedCards(db, spoken(c)).length}
				earlier={earlier}
			/>,
		);
	});

	app.get("/studio/family/child", (c) => {
		ownerOnly(c);
		const { character, style } = recipeNow();
		return page(
			c,
			<ChildPage
				frame={frameOf(c)}
				child={childShown(c, character)}
				style={shown(c, style)}
				isNew={false}
				assistant={assistant}
				imagesHost={canDraw ? imagesHost : undefined}
			/>,
		);
	});

	app.get("/studio/family/child/new", (c) => {
		ownerOnly(c);
		return page(
			c,
			<ChildPage
				frame={frameOf(c)}
				{...blank(c)}
				isNew
				assistant={assistant}
				imagesHost={canDraw ? imagesHost : undefined}
			/>,
		);
	});

	app.post("/studio/upload/child", async (c) => {
		ownerOnly(c);
		const form = await formOf(c);
		const language = c.get("language");
		const now = currentRecipe(db);
		const isNew = field(form, "new") === "1" || now === undefined;
		const texts = Object.fromEntries(CHILD_TEXTS.map((name) => [name, kept(c, field(form, name))]));
		const child = childOf({
			...(texts as Pick<Child, ChildText>),
			pronoun: field(form, "pronoun"),
			swimsuit: field(form, "swimsuit"),
		});
		const style = styleOf(kept(c, field(form, "style")));
		const drawing = await fileOf(form, "drawing");
		const action = t(language, isNew ? "childDraw" : "save");
		const answer = await checkedOnce(c, form, "child", fieldsOf(form, "child"), action);
		if (answer !== undefined) {
			return answer;
		}
		const other = (name: (typeof PORTRAYED)[number]) =>
			englishOf(db, child[name]) !== englishOf(db, now?.character[name] ?? "");
		const portrait = field(form, "portrait");
		if (!isNew && portrait === "" && (drawing !== undefined || PORTRAYED.some(other))) {
			return c.html(<PortraitChoice canDraw={canDraw} language={language} />);
		}
		const { adults = [], siblings = [] } = now?.character ?? {};
		const character = { ...child, adults, siblings };
		if (isNew || portrait === "new") {
			const draftId = harness.propose({ character, style, by: c.get("person"), drawing });
			return goTo(c, `/studio/drafts/${draftId}`);
		}
		addRecipe(db, { character, style, referenceId: now.referenceId, by: c.get("person") });
		return goTo(c, "/studio/family");
	});

	app.post("/studio/family/child/versions/:version", (c) => {
		ownerOnly(c);
		const now = recipeNow();
		const then = recipeVersion(db, idOf(c.req.param("version")) ?? 0);
		if (then === undefined) {
			throw new Refused("gone");
		}
		const { adults, siblings } = now.character;
		addRecipe(db, { ...then, character: { ...then.character, adults, siblings }, by: c.get("person") });
		return goTo(c, "/studio/family");
	});

	/** The role and the person an address names. `undefined` for neither. */
	function personAt(c: Context) {
		const role = PEOPLE[c.req.param("people") ?? ""];
		const who = c.req.param("who") ?? "";
		const people = role === undefined ? [] : recipeNow().character[`${role}s`];
		const person = people.find(({ id }) => String(id) === who);
		return role === undefined || (person === undefined && who !== "new") ? undefined : { role, people, person };
	}

	app.get("/studio/family/:people{adults|siblings}/:who", (c) => {
		ownerOnly(c);
		const at = personAt(c);
		if (at === undefined) {
			return c.notFound();
		}
		const { role, people, person } = at;
		return page(
			c,
			<PersonPage
				frame={frameOf(c)}
				who={role}
				person={person === undefined ? undefined : relativesShown(c, [person])[0]}
				removable={role === "sibling" || people.length > 1}
				assistant={assistant}
			/>,
		);
	});

	const changePeople = (c: Context, role: Role, people: readonly Relative[]) => {
		const recipe = recipeNow();
		const character = { ...recipe.character, [`${role}s`]: relativesOf(role, people) };
		addRecipe(db, { ...recipe, character, by: c.get("person") });
		return goTo(c, "/studio/family");
	};

	app.post("/studio/family/:people{adults|siblings}/:who", async (c) => {
		ownerOnly(c);
		const at = personAt(c);
		if (at === undefined) {
			throw new Refused("gone");
		}
		const { role, people, person } = at;
		const form = await formOf(c);
		const typed = field(form, "description");
		const changed = {
			id: person?.id ?? nextNumber(role),
			name: field(form, "name"),
			description: kept(c, typed),
		};
		// Refused before anyone is asked about it.
		relativesOf(role, [changed]);
		const same = person !== undefined && shown(c, person.description) === typed;
		const save = t(c.get("language"), "save");
		const answer = same ? undefined : await checkedOnce(c, form, role, { description: typed }, save, person?.id);
		if (answer !== undefined) {
			return answer;
		}
		return changePeople(
			c,
			role,
			person === undefined ? [...people, changed] : people.map((one) => (one.id === person.id ? changed : one)),
		);
	});

	app.post("/studio/family/:people{adults|siblings}/:who/remove", (c) => {
		ownerOnly(c);
		const at = personAt(c);
		if (at?.person === undefined) {
			throw new Refused("gone");
		}
		return changePeople(
			c,
			at.role,
			at.people.filter((one) => one.id !== at.person?.id),
		);
	});

	// The cards that show the family, or a place, as it was.

	app.get("/studio/family/pictures", (c) =>
		page(c, <OutdatedPage frame={frameOf(c)} cards={outdatedCards(db, spoken(c))} canDraw={canDraw} />),
	);

	app.post("/studio/family/pictures", async (c) => {
		const concepts = listOf(await formOf(c), "concept").flatMap((one) => idOf(one) ?? []);
		if (concepts.length === 0) {
			throw new Refused("starterNone");
		}
		for (const conceptId of concepts) {
			harness.restage(conceptId, c.get("person"));
		}
		return goTo(c, "/studio/review");
	});

	// The places.

	app.get("/studio/places", (c) => {
		const all = places(db).map((place) => ({ ...place, description: shown(c, place.description) }));
		return page(c, <PlacesPage frame={frameOf(c)} places={all} outdated={outdatedCards(db, spoken(c)).length} />);
	});

	const placeAt = (c: Context) => places(db).find(({ id }) => String(id) === c.req.param("who"));

	app.get("/studio/places/:who", (c) => {
		ownerOnly(c);
		const place = placeAt(c);
		return place === undefined && c.req.param("who") !== "new"
			? c.notFound()
			: page(
					c,
					<PlacePage
						frame={frameOf(c)}
						place={place === undefined ? undefined : { ...place, description: shown(c, place.description) }}
						assistant={assistant}
					/>,
				);
	});

	app.post("/studio/places/:who", async (c) => {
		ownerOnly(c);
		const place = placeAt(c);
		if (place === undefined && c.req.param("who") !== "new") {
			throw new Refused("gone");
		}
		const form = await formOf(c);
		const typed = field(form, "description");
		const same = place !== undefined && shown(c, place.description) === typed;
		const save = t(c.get("language"), "save");
		const known = same || typed === "";
		const answer = known ? undefined : await checkedOnce(c, form, "place", { description: typed }, save);
		if (answer !== undefined) {
			return answer;
		}
		changePlace(db, place?.id, { name: field(form, "name"), description: kept(c, typed) });
		return goTo(c, "/studio/places");
	});

	app.post("/studio/places/:who/remove", (c) => {
		ownerOnly(c);
		const place = placeAt(c);
		if (place === undefined) {
			throw new Refused("gone");
		}
		removePlace(db, place.id);
		return goTo(c, "/studio/places");
	});

	// The portraits of a new child.

	/** A draft's portraits, or nothing when there is no such draft. */
	function portraits(c: Context, draftId: number) {
		const [batch] = draftBatches(db, draftId);
		if (batch === undefined) {
			return undefined;
		}
		const view = batchView(batch, c.get("language"));
		const version = [batch.state, ...slotsOf(view).map(versionOf)].join("-");
		return {
			version,
			html: (
				<Portraits
					draftId={draftId}
					view={view}
					version={version}
					limit={spending.limit}
					language={c.get("language")}
				/>
			),
		};
	}

	app.get("/studio/drafts/:id", (c) => {
		ownerOnly(c);
		const drawn = portraits(c, idOf(c.req.param("id")) ?? 0);
		if (drawn === undefined) {
			return c.notFound();
		}
		return page(
			c,
			isStarted() ? (
				<PortraitPage frame={frameOf(c)}>{drawn.html}</PortraitPage>
			) : (
				<StartPortrait frame={frameOf(c)} done={doneSteps()}>
					{drawn.html}
				</StartPortrait>
			),
		);
	});

	app.get("/studio/drafts/:id/proposals", (c) => {
		const drawn = portraits(c, idOf(c.req.param("id")) ?? 0);
		c.header("Cache-Control", "no-store");
		return drawn === undefined || drawn.version === c.req.query("seen") ? c.body(null, 204) : c.html(drawn.html);
	});

	app.post("/studio/drafts/:id/choose", async (c) => {
		ownerOnly(c);
		const candidateId = idOf(field(await formOf(c), "candidate")) ?? 0;
		const wasStarted = isStarted();
		chooseCharacter(db, idOf(c.req.param("id")) ?? 0, candidateId, c.get("person"));
		return goTo(c, wasStarted ? "/studio/family" : "/studio/start?step=family");
	});

	app.post("/studio/drafts/:id/again", (c) => {
		ownerOnly(c);
		const draft = draftOf(db, idOf(c.req.param("id")) ?? 0);
		if (draft === undefined) {
			throw new Refused("gone");
		}
		const drawing = draft.drawingId === null ? undefined : pictureOf(db, draft.drawingId)?.data;
		const { character, style } = draft;
		const draftId = harness.propose({ character, style, by: c.get("person"), drawing });
		return goTo(c, `/studio/drafts/${draftId}`);
	});

	// The pictures that come with the app.

	app.get("/studio/starter", (c) => page(c, <StarterPage frame={frameOf(c)} view={starterView(c)} />));

	app.get("/studio/starter-pictures/:name", (c) => {
		const name = c.req.param("name");
		const file =
			name === "reference"
				? starterRecipe().reference
				: starterConcepts(spoken(c)).find(({ picture }) => picture === name)?.picture;
		const picture = file === undefined ? undefined : readPicture(starterPicture(file));
		if (picture === undefined) {
			return c.notFound();
		}
		c.header("Content-Type", picture.type);
		// Not for ever, as a bank's picture is: a release may draw one again under the same name.
		c.header("Cache-Control", "private, max-age=86400");
		return c.body(picture.data);
	});

	// Each one as it can be: a card at once, the same picture with this family, or a new one.
	app.post("/studio/starter", async (c) => {
		const form = await formOf(c);
		const labels = new Set(listOf(form, "label"));
		const { ready, redraw, draw } = starterView(c);
		const chosen = (concepts: typeof ready) => concepts.filter(({ label }) => labels.has(label));
		if (chosen([...ready, ...redraw, ...draw]).length === 0) {
			throw new Refused("starterNone");
		}
		const [language, by, recipe] = [spoken(c), c.get("person"), recipeNow()];
		db.transaction(() => {
			for (const { label, kind, aliases, scene, child, picture, crop } of chosen(ready)) {
				if (picture === undefined) {
					continue;
				}
				const concept = keepConcept(db, { label, kind, aliases }, language);
				keepScene(db, concept.id, sceneOf(label, scene, child), "starter");
				const pictureId = keepPicture(db, "starter", starterPicture(picture));
				const recipeVersion = recipe.version;
				addCard(
					db,
					{ conceptId: concept.id, pictureId, source: "starter", recipeVersion, by, replace: false, crop },
					language,
				);
			}
		});
		for (const { label, kind, aliases } of chosen(redraw)) {
			harness.restage(keepConcept(db, { label, kind, aliases }, language).id, by);
		}
		for (const { label } of chosen(draw)) {
			harness.order({ label, by });
		}
		if (field(form, "first") === "1") {
			return goTo(c, "/studio/start?step=done");
		}
		return goTo(c, chosen([...redraw, ...draw]).length > 0 ? "/studio/review" : "/studio");
	});
}
