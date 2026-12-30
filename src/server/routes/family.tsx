// Who and what every picture shows: the first steps, which come before the rest of the studio, then the child, the
// adults, the other children and the places, and the pictures that come with the app. Only the owner changes them.

import type { Hono } from "hono";
import { activeCards } from "../../bank/bank.ts";
import { pictureOf, readPicture } from "../../bank/pictures.ts";
import { Refused } from "../../bank/refused.ts";
import { type About, chooseProposal, draftBatches, draftOf, lastDraftOf, toReview } from "../../generate/batches.ts";
import { outdatedCards } from "../../generate/likeness.ts";
import { placePicture } from "../../generate/portraits.ts";
import { slotsOf } from "../../generate/slots.ts";
import { isSubject, type Subject } from "../../recipe/advice.ts";
import { englishOf } from "../../recipe/english.ts";
import { changePlace, type KeptPlace, places, removePlace } from "../../recipe/places.ts";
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
	useStarterRecipe,
} from "../../recipe/recipes.ts";
import { MessagePage } from "../../ui/message.tsx";
import {
	ChildPage,
	FamilyPage,
	PersonPage,
	type Pictured,
	PlacePage,
	PlacesPage,
	PortraitChoice,
	PortraitPage,
	Portraits,
	type Proposed,
	pageOf,
	ROLE_PATH,
} from "../../ui/studio/family.tsx";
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
import { type Context, type Env, field, fileOf, goTo, idOf, ownerOnly, page, saved, tell } from "../http.ts";
import type { Services } from "../services.ts";
import { bringOf, whereIs } from "./bring.ts";
import { formOf, listOf, pagesOf, versionOf } from "./pages.ts";

/** What can be reached before the first steps are done: they need it, to go on at the daily limit too. */
const BEFORE = /^\/studio\/(start|drafts|batches|settings|advice|pictures|starter-pictures|upload\/child)(\/|$)/;

const PEOPLE = Object.fromEntries(ROLES.map((role) => [ROLE_PATH[role], role])) as Record<string, Role>;

export function familyRoutes(app: Hono<Env>, services: Services, imagesHost: string): void {
	const { db, harness, spending } = services;
	const { spoken, shown, kept, frameOf, shownPicture, batchView, isStarted, recipeNow, starterView } =
		pagesOf(services);
	const { bringStarter, said } = bringOf(services);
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

	const childShown = (c: Context, child: Child) => childWith(child, (text) => shown(c, text));
	const relativesShown = (c: Context, people: readonly Relative[]) => relativesWith(people, (text) => shown(c, text));
	const characterShown = (c: Context, character: Character) => characterWith(character, (text) => shown(c, text));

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
	function toCheck(c: Context, found: readonly Found[], portrait?: string) {
		const said = found.filter(hasRemarks);
		return said.length === 0
			? undefined
			: c.html(<Checked found={said} portrait={portrait} language={c.get("language")} />);
	}

	/** What to look at first in a form about one subject, unless it was looked at already. */
	async function checkedOnce(
		c: Context,
		form: Record<string, unknown>,
		subject: Subject,
		fields: Record<string, string>,
		who?: number,
	) {
		return field(form, "checked") === "1"
			? undefined
			: toCheck(c, [await lookAt(c, subject, fields, who)], field(form, "portrait"));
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
			return page(c, <StartDone frame={frame} cards={activeCards(db).length} drawing={toReview(db).length} />);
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
	function blank(c: Context): Partial<Child> {
		const { pyjamas, coat, hat, gloves, swimsuit } = childShown(c, starterRecipe().character);
		return { pyjamas, coat, hat, gloves, swimsuit };
	}

	app.get("/studio/start/child", (c) => {
		ownerOnly(c);
		return page(
			c,
			<StartOwnChild
				frame={frameOf(c)}
				done={doneSteps()}
				child={blank(c)}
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
	function relativesFrom(c: Context, form: Record<string, unknown>, role: Role): Relative[] {
		const column = (name: string) => [form[`${role}${name}`] ?? []].flat().map(String);
		const [ids, names, looks] = [column("Id"), column("Name"), column("Looks")];
		const had = numbersOf(role);
		const now = recipeNow().character[`${role}s`];
		let next = nextNumber(role);
		return names.map((name, index) => {
			const id = had.find((one) => String(one) === ids[index]) ?? next++;
			const description = looks[index] ?? "";
			// Their picture was drawn from their words: it goes with them.
			const same = now.find((one) => one.id === id && shown(c, one.description) === description);
			return { id, name, description, pictureId: same?.pictureId };
		});
	}

	app.post("/studio/start/family", async (c) => {
		ownerOnly(c);
		const recipe = recipeNow();
		const form = await formOf(c);
		const adults = relativesOf("adult", relativesFrom(c, form, "adult"));
		const siblings = relativesOf("sibling", relativesFrom(c, form, "sibling"));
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
			const answer = toCheck(c, found);
			if (answer !== undefined) {
				return answer;
			}
		}
		addRecipe(db, { character: { ...recipe.character, adults, siblings }, by: c.get("person") });
		return goTo(c, "/studio/start?step=pictures");
	});

	// The pictures of the family and of its places, which go with each request that shows them.

	/** `one` with its picture, and the last ones proposed for it as it is described now. */
	function pictured(
		c: Context,
		subject: About["subject"],
		{ id, name, description }: Omit<About, "subject">,
		pictureId: number | null | undefined,
	): Pictured {
		const draftId = lastDraftOf(db, { subject, id, description });
		return { id, name, description: shown(c, description), shown: shownPicture(pictureId), draftId };
	}

	/** Whose pictures a draft proposes, with the one they have today. The child has none of this: a draft is of another. */
	function proposed({ subject, id, name }: About): Proposed {
		if (subject === "place") {
			const place = places(db).find((one) => one.id === id);
			return { of: "place", name, shown: shownPicture(place?.pictureId) };
		}
		const person = recipeNow().character[`${subject}s`].find((one) => one.id === id);
		return { of: "person", name, shown: shownPicture(person?.pictureId) };
	}

	const drafted = (c: Context, draftId: number) => goTo(c, `/studio/drafts/${draftId}`);
	/** Back where the one who was just changed is: among the family, or among the places. */
	const changed = (c: Context, subject?: About["subject"]) => goTo(c, pageOf(subject), saved(c));

	/**
	 * What the form of someone or of a place asks for, which is `now` as it was, or nothing yet. Other words are looked at
	 * first, then it is asked what becomes of the picture they had, which goes as soon as others are drawn. `save` is given
	 * the picture that stays, and gives the number of whom or what it saved, which are drawn when the form was sent by the
	 * button that says so: it is the only one there once the form has a picture to draw them from. Nothing is saved when
	 * they cannot be.
	 */
	async function savedOrDrawn(
		c: Context,
		form: Record<string, unknown>,
		{
			subject,
			now,
			save,
		}: {
			subject: About["subject"];
			now: Pick<KeptPlace | Relative, "id" | "description" | "pictureId"> | undefined;
			save: (pictureId: number | null) => number;
		},
	) {
		const [description, portrait] = [field(form, "description"), field(form, "portrait")];
		const given = await fileOf(form, "drawing");
		const isNew = portrait === "new" || given !== undefined;
		const same = now !== undefined && shown(c, now.description) === description;
		if (!same && description !== "") {
			const answer = await checkedOnce(c, form, subject, { description }, now?.id);
			if (answer !== undefined) {
				return answer;
			}
			if (!isNew && portrait === "" && now?.pictureId != null) {
				const of = subject === "place" ? "place" : "person";
				return c.html(<PortraitChoice of={of} canDraw={harness.takesPortraits} language={c.get("language")} />);
			}
		}
		const pictureId = isNew && !same ? null : (now?.pictureId ?? null);
		if (isNew) {
			const by = c.get("person");
			return drafted(
				c,
				db.transaction(() => harness.portray(subject, save(pictureId), by, given)),
			);
		}
		save(pictureId);
		return changed(c, subject);
	}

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
				child={childShown(c, character)}
				portrait={shownPicture(referenceId)}
				people={{
					adult: character.adults.map((one) => pictured(c, "adult", one, one.pictureId)),
					sibling: character.siblings.map((one) => pictured(c, "sibling", one, one.pictureId)),
				}}
				canDraw={harness.takesPortraits}
				outdated={outdatedCards(db, spoken(c)).length}
				earlier={earlier}
			/>,
		);
	});

	app.get("/studio/family/child", (c) => {
		ownerOnly(c);
		const { character } = recipeNow();
		return page(
			c,
			<ChildPage frame={frameOf(c)} child={childShown(c, character)} isNew={false} assistant={assistant} />,
		);
	});

	app.get("/studio/family/child/new", (c) => {
		ownerOnly(c);
		return page(
			c,
			<ChildPage
				frame={frameOf(c)}
				child={blank(c)}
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
		const drawing = await fileOf(form, "drawing");
		const answer = await checkedOnce(c, form, "child", fieldsOf(form, "child"));
		if (answer !== undefined) {
			return answer;
		}
		const other = (name: (typeof PORTRAYED)[number]) =>
			englishOf(db, child[name]) !== englishOf(db, now?.character[name] ?? "");
		const portrait = field(form, "portrait");
		if (!isNew && portrait === "" && PORTRAYED.some(other)) {
			return c.html(<PortraitChoice canDraw={canDraw} language={language} />);
		}
		const { adults = [], siblings = [] } = now?.character ?? {};
		const character = { ...child, adults, siblings };
		if (isNew || portrait === "new") {
			const { style } = now ?? starterRecipe();
			return drafted(c, harness.propose({ character, style, by: c.get("person"), drawing }));
		}
		addRecipe(db, { character, by: c.get("person") });
		return changed(c);
	});

	app.post("/studio/family/child/versions/:version", (c) => {
		ownerOnly(c);
		const { adults, siblings } = recipeNow().character;
		const then = recipeVersion(db, idOf(c.req.param("version")) ?? 0);
		if (then === undefined) {
			throw new Refused("gone");
		}
		// The family is not the child's: it stays as it is.
		const character = { ...then.character, adults, siblings };
		addRecipe(db, { character, referenceId: then.referenceId, by: c.get("person") });
		return changed(c);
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
				person={person && pictured(c, role, person, person.pictureId)}
				removable={role === "sibling" || people.length > 1}
				assistant={assistant}
				imagesHost={harness.takesPortraits ? imagesHost : undefined}
			/>,
		);
	});

	const changePeople = (c: Context, role: Role, people: readonly Relative[]) => {
		const character = { ...recipeNow().character, [`${role}s`]: relativesOf(role, people) };
		addRecipe(db, { character, by: c.get("person") });
	};

	app.post("/studio/family/:people{adults|siblings}/:who", async (c) => {
		ownerOnly(c);
		const at = personAt(c);
		if (at === undefined) {
			throw new Refused("gone");
		}
		const { role, people, person } = at;
		const form = await formOf(c);
		const id = person?.id ?? nextNumber(role);
		const said = { id, name: field(form, "name"), description: kept(c, field(form, "description")) };
		// Refused before anyone is asked about it.
		relativesOf(role, [said]);
		return savedOrDrawn(c, form, {
			subject: role,
			now: person,
			save: (pictureId) => {
				const one = { ...said, pictureId: pictureId ?? undefined };
				changePeople(
					c,
					role,
					person === undefined ? [...people, one] : people.map((other) => (other.id === id ? one : other)),
				);
				return id;
			},
		});
	});

	app.post("/studio/family/:people{adults|siblings}/:who/pictures", (c) => {
		ownerOnly(c);
		const at = personAt(c);
		if (at?.person === undefined) {
			throw new Refused("gone");
		}
		return drafted(c, harness.portray(at.role, at.person.id, c.get("person")));
	});

	app.post("/studio/family/:people{adults|siblings}/:who/remove", (c) => {
		ownerOnly(c);
		const at = personAt(c);
		if (at?.person === undefined) {
			throw new Refused("gone");
		}
		changePeople(
			c,
			at.role,
			at.people.filter((one) => one.id !== at.person?.id),
		);
		return changed(c);
	});

	// The places.

	/** A place shows the picture that goes with the requests: the chosen one, or that of its own card. */
	const placePictured = (c: Context, place: KeptPlace) =>
		pictured(c, "place", place, placePicture(db, spoken(c), place));

	app.get("/studio/places", (c) => {
		return page(
			c,
			<PlacesPage
				frame={frameOf(c)}
				places={places(db).map((place) => placePictured(c, place))}
				canDraw={harness.takesPortraits}
				outdated={outdatedCards(db, spoken(c)).length}
			/>,
		);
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
						place={place && placePictured(c, place)}
						assistant={assistant}
						imagesHost={harness.takesPortraits ? imagesHost : undefined}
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
		const said = { name: field(form, "name"), description: kept(c, field(form, "description")) };
		return savedOrDrawn(c, form, {
			subject: "place",
			now: place,
			save: (pictureId) => changePlace(db, place?.id, { ...said, pictureId }),
		});
	});

	app.post("/studio/places/:who/pictures", (c) => {
		ownerOnly(c);
		const place = placeAt(c);
		if (place === undefined) {
			throw new Refused("gone");
		}
		return drafted(c, harness.portray("place", place.id, c.get("person")));
	});

	app.post("/studio/places/:who/remove", (c) => {
		ownerOnly(c);
		const place = placeAt(c);
		if (place === undefined) {
			throw new Refused("gone");
		}
		removePlace(db, place.id);
		return changed(c, "place");
	});

	// The proposals of a draft: the portraits of a new child, or the pictures of someone of the family or of a place.

	/** What a draft proposes, or nothing when there is no such draft. */
	function portraits(c: Context, draftId: number) {
		const [batch] = draftBatches(db, draftId);
		const draft = draftOf(db, draftId);
		if (batch === undefined || draft === undefined) {
			return undefined;
		}
		const view = batchView(batch, c.get("language"));
		const version = [batch.state, ...slotsOf(view).map(versionOf)].join("-");
		const about = draft.about && proposed(draft.about);
		return {
			version,
			about,
			isFromTheirs: draft.drawingId !== null,
			html: (
				<Portraits
					draftId={draftId}
					about={about}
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
				<PortraitPage frame={frameOf(c)} about={drawn.about} isFromTheirs={drawn.isFromTheirs}>
					{drawn.html}
				</PortraitPage>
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
		const draftId = idOf(c.req.param("id")) ?? 0;
		const wasStarted = isStarted();
		chooseProposal(db, draftId, candidateId, c.get("person"));
		if (!wasStarted) {
			return goTo(c, "/studio/start?step=family");
		}
		return changed(c, draftOf(db, draftId)?.about?.subject);
	});

	app.post("/studio/drafts/:id/again", (c) => {
		ownerOnly(c);
		const draft = draftOf(db, idOf(c.req.param("id")) ?? 0);
		if (draft === undefined) {
			throw new Refused("gone");
		}
		const by = c.get("person");
		const drawing = draft.drawingId === null ? undefined : pictureOf(db, draft.drawingId)?.data;
		if (draft.about !== undefined) {
			// As they are described now, which may be otherwise.
			return drafted(c, harness.portray(draft.about.subject, draft.about.id, by, drawing));
		}
		const { style } = currentRecipe(db) ?? starterRecipe();
		return drafted(c, harness.propose({ character: draft.character, style, by, drawing }));
	});

	// The pictures that come with the app.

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
		const brought = bringStarter(c, starterView(c), new Set(listOf(form, "label")));
		if (field(form, "first") === "1") {
			return goTo(c, "/studio/start?step=done");
		}
		const events = { tell: said(c, brought) };
		// One goes on adding what is ready, and follows what is being drawn.
		return brought.drawing.length === 0 ? tell(c, { ...events, bank: true }) : goTo(c, whereIs(brought), events);
	});
}
