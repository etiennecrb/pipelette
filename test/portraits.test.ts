// The pictures of the family and of its places: how one is chosen, which requests it goes with, and the pages for it.
import "./instance.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { activeCard, activeCards } from "../src/bank/bank.ts";
import { type Bytes, keepPicture, pictureOf } from "../src/bank/pictures.ts";
import type { Database } from "../src/db/database.ts";
import {
	type About,
	approve,
	candidatesOf,
	chooseProposal,
	draftBatches,
	draftOf,
	dropOldLoans,
} from "../src/generate/batches.ts";
import type { Order } from "../src/generate/harness.ts";
import { outdatedCards } from "../src/generate/likeness.ts";
import { placePicture } from "../src/generate/portraits.ts";
import type { Written } from "../src/generate/writer.ts";
import { showsSomeoneElse } from "../src/recipe/decency.ts";
import { changePlace, places, removePlace } from "../src/recipe/places.ts";
import { SENT_MAX } from "../src/recipe/prompt.ts";
import { currentRecipe, starterConcepts, starterFamily, starterPicture } from "../src/recipe/recipes.ts";
import {
	ADULTS,
	addStarter,
	BY,
	bench,
	change,
	drawOne,
	images,
	jpeg,
	png,
	portrayed,
	proposed,
	refusal,
	reviewer,
	SIBLINGS,
	writer,
} from "./fixtures.ts";
import { start, told } from "./studio.ts";

const digest = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const FILES = new Map(
	starterConcepts("fr").flatMap(({ picture }) =>
		picture === undefined ? [] : [[digest(starterPicture(picture)), picture] as const],
	),
);
/** The child's own portrait, and the page that goes for the style. */
const [PORTRAIT, PAGE] = ["putting-on-shoes.jpg", "farm.jpg"];
const SALON = { name: "salon", description: "a living room, with a yellow sofa and a round red rug" };

/** A family whose writer gives `scene`, in the living room when it names a place. */
function family(
	scene: string,
	{ takesSeveral = true, ...written }: Partial<Written> & { takesSeveral?: boolean } = {},
) {
	const [draw, look] = [images(), reviewer()];
	const write = writer({ scene, ...(/{place}/i.test(scene) && { place: SALON }), ...written });
	const { db, harness } = bench({
		images: { ...draw.provider, takesSeveral },
		writer: write.provider,
		reviewer: look.provider,
	});
	const last = () => draw.asked.at(-1) ?? assert.fail();
	/** The pictures that went with the last request: the name of one that comes with the app, or its number in the bank. */
	const sent = () =>
		last().pictures.map(
			({ data }) =>
				FILES.get(digest(data)) ?? db.get<{ id: number }>("SELECT id FROM pictures WHERE data = :data", { data })?.id,
		);
	const on = { db, harness };
	return {
		...on,
		draw,
		look,
		last,
		sent,
		drawn: (order: Omit<Order, "by">, keep = false) => drawOne(on, order, keep),
		proposed: (subject: About["subject"], id: number, given?: Bytes) => proposed(on, subject, id, given),
		portrayed: (subject: About["subject"], id: number, given?: Bytes) => portrayed(on, subject, id, given),
	};
}

test("the picture of each person and of the place goes with the requests that show them, named in its order, and with no other", async () => {
	const scene = "In {place}, {adult_1} and {adult_2} build a tower with the child, and {sibling_1} watches.";
	const { db, sent, last, drawn, portrayed } = family(scene);
	const company = { adult: [1, 2], sibling: [1] };
	const before = await drawn({ label: "empiler", company });
	assert.deepEqual([sent(), before.sent], [[PORTRAIT, PAGE], {}], "nobody has a picture yet");

	const place = places(db)[0]?.id ?? 0;
	const [uncle, brother, salon] = [
		await portrayed("adult", 2),
		await portrayed("sibling", 1),
		await portrayed("place", place),
	];
	const after = await drawn({ label: "construire", company });
	assert.deepEqual(sent(), [PORTRAIT, uncle, brother, salon, PAGE]);
	assert.deepEqual(after.sent, { adult_2: uncle, sibling_1: brother, place: salon });
	assert.match(last().prompt, /the child of the first picture, the reference/);
	assert.match(
		last().prompt,
		/in the scene, the second adult is the one of the second picture and the other child is the one of the third picture/,
	);
	assert.match(last().prompt, /the place of the scene is the one of the fourth picture/);
	assert.match(last().prompt, /The last picture is another page of the same book/);
	assert.match(last().prompt, /an adult \(a woman with short white hair/i, "whoever has none is described, as before");
	assert.match(last().prompt, /a second adult \(un homme chauve/, "and so are the others");

	await drawn({ label: "manger" });
	assert.deepEqual(sent(), [PORTRAIT, PAGE], "none of them is there");
	assert.doesNotMatch(last().prompt, /Family:|Place:/);
});

test("the pictures that go with a request are never too many: who is left out is still described", async () => {
	const all = [1, 2, 3, 4, 5, 6, 7];
	const { db, sent, last, drawn, portrayed } = family("In {place}, the child is among them all.");
	const looks = all.map((id) => `a tall man, jumper number ${id}`);
	const adults = await Promise.all(
		looks.map(async (description, at) => ({
			id: at + 1,
			name: `Adulte ${at + 1}`,
			description,
			pictureId: keepPicture(db, "generated", await png()),
		})),
	);
	change(db, { adults });
	await drawn({ label: "se réunir" });
	await portrayed("place", places(db)[0]?.id ?? 0);
	const made = await drawn({ label: "faire la fête", company: { adult: all } });
	assert.equal(sent().length, SENT_MAX);
	assert.deepEqual(Object.keys(made.sent), ["adult_1", "adult_2", "adult_3", "adult_4", "adult_5", "place"]);
	assert.ok(looks.every((look) => last().prompt.includes(`(${look})`)));
});

test("the first pictures proposed show whom the child knows already, and the next ones others", async () => {
	const { db, sent, last, drawn, proposed } = family("The child sits beside {adult}.");
	const card = await drawn({ label: "s’asseoir", company: { adult: [2] } }, true);
	const { draftId, proposals } = await proposed("adult", 2);
	assert.deepEqual([proposals.length, draftOf(db, draftId)?.modelId], [3, card.pictureId]);
	assert.deepEqual(sent(), [card.pictureId, PAGE]);
	assert.match(
		last().prompt,
		/The first picture is a page of the same book where this adult is with the main character/,
	);
	assert.match(last().prompt, /un homme chauve à lunettes, pull marron/);
	await proposed("adult", 2);
	assert.deepEqual(sent(), [PAGE], "from the words alone");
	assert.doesNotMatch(last().prompt, /where this adult is with the main character/);

	await proposed("sibling", 2);
	assert.deepEqual(sent(), [PAGE], "no page shows him");
	await drawn({ label: "lire à trois", company: { adult: [1, 2] } }, true);
	await proposed("adult", 1);
	assert.deepEqual(sent(), [PAGE], "she is only where someone may be taken for her");
});

test("a try that gave no picture leaves the next one to start from the page the child knows", async () => {
	const { harness, drawn, sent, proposed } = family("The child holds the hand of {adult}.");
	const { pictureId } = await drawn({ label: "marcher", company: { adult: [2] } }, true);
	const provider = harness.images ?? assert.fail();
	const { draw } = provider;
	provider.draw = async () => {
		throw new Error("the provider is away");
	};
	const { proposals } = await proposed("adult", 2);
	assert.ok(proposals.every(({ state }) => state === "failed"));
	provider.draw = draw;
	await proposed("adult", 2);
	assert.deepEqual(sent(), [pictureId, PAGE]);
	await proposed("adult", 2);
	assert.deepEqual(sent(), [PAGE], "the next ones would be the same again");
});

test("someone or a place that came with the app starts from the pictures that came with them", async () => {
	const { db, sent, proposed } = family("The child waits in {place}.");
	const [mother = assert.fail(), father = assert.fail()] = starterFamily("fr");
	change(db, { adults: [mother, father] });
	await proposed("adult", father.id);
	assert.deepEqual(sent(), ["reading-a-story.jpg", PAGE]);
	const description = starterConcepts("fr").find(({ label }) => label === "boulangerie")?.place ?? "";
	const bakery = changePlace(db, undefined, { name: "boulangerie", description });
	await proposed("place", bakery);
	assert.deepEqual(sent(), ["bakery.jpg", PAGE]);
	changePlace(db, bakery, { name: "boulangerie", description: "a small bakery, with a blue counter" });
	await proposed("place", bakery);
	assert.deepEqual(sent(), [PAGE], "another bakery is not the one of the app");
});

/** The pictures a family gave to draw from that are still there. */
const lent = (db: Database) =>
	db.all<{ id: number }>("SELECT id FROM pictures WHERE origin = 'drawing'").map(({ id }) => id);

test("a picture the family gives is what a place is drawn from, once, and only the one they choose goes on", async () => {
	const { db, harness, sent, last, drawn, proposed } = family("The child waves in {place}.");
	const id = changePlace(db, undefined, SALON);
	await drawn({ label: "saluer" }, true);
	const { draftId, proposals } = await proposed("place", id, jpeg());
	const given = lent(db);
	assert.deepEqual([given.length, proposals.length, draftOf(db, draftId)?.modelId], [1, 3, null]);
	assert.deepEqual(sent(), [given[0], PAGE], "and not the page that shows the place already");
	assert.match(
		last().prompt,
		/The first picture is a photo or a drawing of this very place: draw that same place.*Leave out anyone who is in it/,
	);
	assert.match(
		last().prompt,
		/The place or the object is still the one of the first picture: only the way it is drawn/,
	);
	const others = harness.portray("place", id, BY, pictureOf(db, given[0] ?? 0)?.data);
	await harness.idle();
	assert.deepEqual([sent(), lent(db).length], [[given[0], PAGE], 2], "the next ones have a copy of their own");

	await proposed("adult", 2, jpeg());
	const [other] = lent(db).toReversed();
	chooseProposal(db, others, candidatesOf(db, draftBatches(db, others)[0]?.id ?? 0)[0]?.id ?? 0, BY);
	const { pictureId } = places(db)[0] ?? assert.fail();
	assert.deepEqual(lent(db), [other], "once they have chosen, no copy of what they gave for that place is left");
	dropOldLoans(db, Date.now() + 25 * 60 * 60 * 1000);
	assert.deepEqual(lent(db), [], "and one that nobody chose from goes after a day");
	await drawn({ label: "crier", company: { place: SALON.name } });
	assert.deepEqual(sent(), [PORTRAIT, pictureId, PAGE]);
});

test("an adult may be drawn from a photo, whose face they keep, and another child only from a drawing", async () => {
	const { db, last, sent, proposed } = family("The child sits.");
	await proposed("adult", 2, jpeg());
	assert.deepEqual(sent(), [...lent(db), PAGE]);
	assert.match(
		last().prompt,
		/Adult: un homme chauve[^.]*\.\n\nThe first picture is a photo or a drawing of this adult/,
	);
	assert.match(last().prompt, /the same face, the same hair and the same build, in the clothes described above/);
	assert.doesNotMatch(last().prompt, /looks like no real person/);
	await proposed("sibling", 1, jpeg());
	assert.match(
		last().prompt,
		/An invented child, who looks like no real person\.\n\nThe first picture is a drawing of/,
	);
	assert.doesNotMatch(last().prompt, /is a photo|same face/);
	await assert.rejects(proposed("adult", 2, await png()), refusal("notAPicture"), "what the page sends is a JPEG");
	assert.equal(draftBatches(db, 3).length, 0, "and nothing is asked for");
});

test("the cards that show someone as before are out of date once their picture comes from one the family gave", async () => {
	const on = family("{Adult} pushes the child in {place}.");
	const { db, drawn, portrayed } = on;
	const outdated = () => outdatedCards(db, "fr").map(({ label }) => label);
	const [mother = assert.fail(), father = assert.fail()] = starterFamily("fr");
	change(db, { adults: [mother, father] });
	addStarter(db, "acheter du pain");
	await drawn({ label: "se balancer", company: { adult: [father.id] } }, true);
	await portrayed("adult", father.id);
	assert.deepEqual(outdated(), [], "from the same words alone, it is no change");
	await drawn({ label: "sauter", company: { adult: [father.id] } }, true);
	await portrayed("adult", father.id, jpeg());
	assert.deepEqual(outdated().toSorted(), ["acheter du pain", "sauter", "se balancer"]);
	const salon = places(db)[0]?.id ?? 0;
	await drawn({ label: "danser", company: { adult: [father.id] } }, true);
	assert.ok(!outdated().includes("danser"), "it was drawn with that picture");
	await portrayed("place", salon, jpeg());
	assert.ok(outdated().includes("danser"));

	const again = on.harness.restage(activeCards(db).find(({ label }) => label === "sauter")?.conceptId ?? 0, BY);
	await on.harness.settled(again);
	assert.ok(!outdated().includes("sauter"), "its new picture waits");
	approve(db, candidatesOf(db, again)[0]?.id ?? 0, { by: BY, replace: true }, "fr");
	assert.ok(!outdated().includes("sauter"));
});

test("a place has the picture of its own card when nobody is on it, until its family chooses one", async () => {
	const { db, harness, sent, drawn, portrayed } = family("The child waves in {place}.");
	const description = starterConcepts("fr").find(({ label }) => label === "la ferme")?.place ?? "";
	const id = changePlace(db, undefined, { name: "ferme", description });
	const picture = () => placePicture(db, "fr", places(db).find((one) => one.id === id) ?? assert.fail());
	assert.equal(picture(), undefined);
	const { pictureId: card, conceptId } = addStarter(db, "la ferme");
	assert.equal(picture(), card);
	const there = { company: { place: "ferme" } };
	const waving = await drawn({ label: "saluer", ...there });
	assert.deepEqual(sent(), [PORTRAIT, "farm.jpg", "beach.jpg"], "and the style has another page");
	assert.deepEqual(waving.sent, { place: card });
	await harness.settled(harness.order({ label: "la ferme", conceptId, by: BY, ...there }));
	assert.deepEqual(sent(), [PORTRAIT, "beach.jpg"], "its own card does not start from itself");

	const chosen = await portrayed("place", id);
	assert.equal(picture(), chosen);
	await drawn({ label: "crier", ...there });
	assert.deepEqual(sent(), [PORTRAIT, chosen, PAGE]);
	changePlace(db, id, { name: "ferme", description });
	assert.equal(picture(), chosen, "it stays while nobody takes it away");
	changePlace(db, id, { name: "ferme", description: "a farm, with a blue barn", pictureId: null });
	assert.equal(picture(), undefined, "and the card is of another farm by now");
});

test("a card of a place drawn from the app's own scene gives its picture too", async () => {
	const { db, drawn, sent } = family("The child waves in {place}.");
	const { pictureId: house } = await drawn({ label: "maison" }, true);
	const description = starterConcepts("fr").find(({ label }) => label === "maison")?.place ?? "";
	const id = changePlace(db, undefined, { name: "maison", description });
	const waving = await drawn({ label: "saluer", company: { place: "maison" } });
	assert.deepEqual([sent(), waving.sent], [[PORTRAIT, house, PAGE], { place: house }]);
	changePlace(db, id, { name: "maison", description: "a white house, with a blue door" });
	assert.equal(placePicture(db, "fr", places(db)[0] ?? assert.fail()), undefined, "it is another house by now");
});

test("a card of a place gives it no picture when someone is on it, or when it shows another place", async () => {
	const { db, drawn } = family("The child waves in {place}.", { kind: "place" });
	const { conceptId } = await drawn({ label: "salon" }, true);
	const picture = () => placePicture(db, "fr", places(db)[0] ?? assert.fail());
	assert.deepEqual([activeCard(db, conceptId)?.kind, places(db)[0]?.name], ["place", "salon"]);
	assert.equal(picture(), undefined, "the child would be in every scene there");

	const nobody = family("{Place}.", { kind: "place", withCharacter: false });
	const { pictureId } = await nobody.drawn({ label: "salon" }, true);
	const [salon = assert.fail()] = places(nobody.db);
	assert.equal(placePicture(nobody.db, "fr", salon), pictureId);
	changePlace(nobody.db, salon.id, { ...salon, description: "a living room, with a blue sofa" });
	assert.equal(placePicture(nobody.db, "fr", places(nobody.db)[0] ?? assert.fail()), undefined);
});

test("a chosen picture brings the words it was drawn from, and leaves the name and the rest as they are now", async () => {
	const { db, harness, proposed } = family("The child sits.");
	const { character } = currentRecipe(db) ?? assert.fail();
	const [grandma = assert.fail(), uncle = assert.fail()] = character.adults;
	const { draftId, proposals } = await proposed("adult", 1);
	const [first, second] = proposals.map(({ id }) => id);
	change(db, { hat: "green hat", adults: [{ ...grandma, name: "Mamie Rose", description: "red hair" }, uncle] });
	chooseProposal(db, draftId, first ?? 0, BY);
	const now = currentRecipe(db)?.character;
	const pictureId = proposals[0]?.pictureId ?? undefined;
	assert.deepEqual(now?.adults, [{ ...grandma, name: "Mamie Rose", pictureId }, uncle]);
	assert.equal(now?.hat, "green hat");
	assert.throws(() => chooseProposal(db, draftId, 9999, BY), refusal("gone"));

	change(db, { adults: [uncle] });
	assert.throws(() => chooseProposal(db, draftId, second ?? 0, BY), refusal("gone"), "she left");
	assert.throws(() => harness.portray("adult", 1, BY), refusal("gone"));

	const id = changePlace(db, undefined, SALON);
	const salon = await proposed("place", id);
	changePlace(db, id, { name: "Séjour", description: "a living room, with a blue sofa" });
	chooseProposal(db, salon.draftId, salon.proposals[0]?.id ?? 0, BY);
	const chosen = salon.proposals[0]?.pictureId;
	assert.deepEqual(places(db), [{ id, name: "Séjour", description: SALON.description, pictureId: chosen }]);
	removePlace(db, id);
	assert.throws(() => chooseProposal(db, salon.draftId, salon.proposals[1]?.id ?? 0, BY), refusal("gone"));
});

test("a change to a picture starts from that picture and the child's portrait, and from nothing else", async () => {
	const { harness, sent, drawn, portrayed } = family("The child sits beside {adult} in {place}.");
	const grandma = await portrayed("adult", 1);
	const made = await drawn({ label: "s’asseoir", company: { adult: [1] } }, true);
	assert.deepEqual(sent(), [PORTRAIT, grandma, PAGE]);
	await harness.settled(harness.fix(made.id, BY, ["text"]));
	assert.deepEqual(sent(), [made.pictureId, PORTRAIT]);
	await harness.settled(harness.restage(made.conceptId, BY));
	assert.deepEqual(sent(), [made.pictureId, PORTRAIT, grandma, PAGE], "drawn again, it is of today");
});

test("a server that is not known to take several pictures is sent none of these", async () => {
	const { harness, sent, last, drawn, portrayed } = family("The child sits beside {adult}.", { takesSeveral: false });
	assert.equal(harness.takesPortraits, false);
	await portrayed("adult", 1);
	const made = await drawn({ label: "s’asseoir", company: { adult: [1] } });
	assert.deepEqual([sent(), made.sent], [[PORTRAIT], {}]);
	assert.doesNotMatch(last().prompt, /Family:/);
	assert.equal(bench().harness.takesPortraits, false, "nor is there anyone to draw them");
	assert.throws(() => bench().harness.portray("adult", 1, BY), refusal("noImages"));
});

test("the picture of a place is checked to have nobody in it, and that of a person to be dressed", async () => {
	const { db, look, proposed } = family("The child sits.");
	await proposed("place", changePlace(db, undefined, SALON));
	const place = look.asked.at(-1);
	assert.deepEqual([place?.guard, place?.kind, place?.clothes], ["nobody", "place", undefined]);
	assert.match(place?.scene ?? "", /yellow sofa/);
	await proposed("sibling", 1);
	const brother = look.asked.at(-1);
	assert.deepEqual([brother?.guard, brother?.reference], [undefined, undefined]);
	assert.equal(showsSomeoneElse(brother?.written ?? "an adult"), false, "nobody is there to hide an arm of his");
	assert.match(brother?.clothes ?? "", /pull bleu marine/);
});

/** How many times each of `texts` is on a page. */
const counts = (page: string, texts: readonly string[]) => texts.map((text) => page.split(text).length - 1);

/** The studio, where `drawn` has the pictures of someone or of a place created from its page, and gives their page. */
function studio(options: Parameters<typeof start>[0] = {}) {
	const app = start(options);
	const drawn = async (path: string) => {
		const page = (await app.post(`${path}/pictures`)).headers.get("hx-redirect") ?? "";
		await app.harness.idle();
		return page;
	};
	/** Has pictures created, and chooses the first. */
	const chosen = async (path: string) => {
		const page = await drawn(path);
		const [batch] = draftBatches(app.db, Number(page.split("/").at(-1)));
		const [first] = candidatesOf(app.db, batch?.id ?? 0);
		const answer = await app.post(`${page}/choose`, { candidate: String(first?.id) });
		return { page, answer, pictureId: first?.pictureId ?? 0 };
	};
	const adult = (id: number) => currentRecipe(app.db)?.character.adults.find((one) => one.id === id);
	return { ...app, drawn, chosen, adult };
}
const GRANDMA = "/studio/family/adults/1";

test("each person has a portrait on the family's page, or one click to have some to choose from", async () => {
	const { get, post, drawn, chosen, adult, db, harness } = studio();
	const page = async (path = "/studio/family") => (await get(path)).text;
	const [create, choose, keep] = ["Create 3 portraits", "Choose this portrait", "Keep the current portrait"];
	assert.deepEqual(counts(await page(), [create, "entry-picture"]), [ADULTS.length + SIBLINGS.length, 0]);
	const proposals = await drawn(GRANDMA);
	assert.match(proposals, /^\/studio\/drafts\/\d+$/);
	assert.match(await page(proposals), /<h1[^>]*>Choose a portrait<\/h1>.*Mamie/s);
	assert.deepEqual(counts(await page(proposals), [choose, keep, "Create 3 other portraits"]), [3, 0, 1]);
	const waiting = await page();
	assert.deepEqual(counts(waiting, [create, `href="${proposals}"`]), [3, 1], "they wait there to be chosen");

	const { page: again, answer, pictureId } = await chosen(GRANDMA);
	assert.deepEqual([answer.headers.get("hx-redirect"), told(answer).tell?.text], ["/studio/family", "Saved"]);
	assert.deepEqual(adult(1), { ...ADULTS[0], pictureId });
	assert.ok((await page()).includes(`/studio/pictures/${pictureId}`));
	assert.deepEqual(counts(await page(again), [choose, keep]), [2, 1], "hers is among them");
	assert.match(await page(GRANDMA), /View the other portraits/);
	const others = (await post(`${again}/again`)).headers.get("hx-redirect") ?? "";
	await harness.idle();
	assert.deepEqual(counts(await page(others), [choose, keep]), [3, 1], "and is beside new ones, to compare");
	assert.equal(adult(1)?.pictureId, pictureId, "nothing changes before another is chosen");
	assert.equal(currentRecipe(db)?.character.siblings.length, SIBLINGS.length);

	const past = await page("/studio/history");
	assert.match(past, /<span class="tile-word">Mamie</);
	const [batch] = draftBatches(db, Number(others.split("/").at(-1)));
	const [one] = candidatesOf(db, batch?.id ?? 0);
	assert.match(
		await page(`/studio/history/${one?.id}`),
		new RegExp(`href="${others}"[^<]*>[^<]*View the other portraits`),
	);
});

test("a place has a picture as a person has, chosen from its own page", async () => {
	const { get, post, chosen, db } = studio();
	await post("/studio/places/new", { ...SALON, checked: "1" });
	const path = `/studio/places/${places(db)[0]?.id}`;
	assert.deepEqual(counts((await get("/studio/places")).text, ["Create 3 pictures", "entry-picture"]), [1, 0]);
	const { page, answer, pictureId } = await chosen(path);
	assert.deepEqual([answer.headers.get("hx-redirect"), told(answer).tell?.text], ["/studio/places", "Saved"]);
	assert.equal(places(db)[0]?.pictureId, pictureId);
	const { text } = await get("/studio/places");
	assert.ok(text.includes(`/studio/pictures/${pictureId}`));
	assert.deepEqual(counts(text, ["Create 3 pictures"]), [0]);
	assert.match((await get(page)).text, /<h1[^>]*>Choose a picture<\/h1>.*salon.*Keep the current picture/s);
	assert.match((await get(path)).text, /View the other pictures.*Create 3 new pictures/s);
});

test("the page of a person or of a place takes a picture to draw theirs from, and says where it goes", async () => {
	const { get, post, db, harness, adult } = studio();
	const drawing = new Blob([jpeg()]);
	for (const [path, text] of [
		[
			"/studio/family/adults/new",
			/Reference picture.*Upload a photo or a drawing.*Nobody else may be in it.*localhost/s,
		],
		["/studio/family/siblings/1", /Reference picture.*Upload a drawing.*never a photo of a child.*localhost/s],
		["/studio/places/new", /Reference picture.*Upload a photo or a drawing.*must not show anyone.*localhost/s],
	] as const) {
		const { text: page } = await get(path);
		assert.match(page, text);
		assert.equal(page.match(/type="file" name="drawing"/g)?.length, 1);
	}
	const none = studio({ providers: { images: undefined } });
	assert.doesNotMatch((await none.get("/studio/places/new")).text, /type="file" name="drawing"/);

	// There is only one button left once a picture is given, and it draws: so does the form, however it is sent.
	const nurse = { name: "Nounou", description: "a woman with red hair, blue dress, white tights, black shoes" };
	const answer = await post("/studio/family/adults/new", { ...nurse, checked: "1", drawing });
	const page = answer.headers.get("hx-redirect") ?? "";
	assert.match(page, /^\/studio\/drafts\//);
	assert.equal(adult(3)?.name, "Nounou");
	await harness.idle();
	assert.match((await get(page)).text, /Nounou · From your picture/);
	const next = (await post(`${page}/again`)).headers.get("hx-redirect") ?? "";
	await harness.idle();
	assert.match((await get(next)).text, /Nounou · From your picture/, "and so are the next ones");
	const [batch] = draftBatches(db, Number(next.split("/").at(-1)));
	const [first] = candidatesOf(db, batch?.id ?? 0);
	await post(`${next}/choose`, { candidate: String(first?.id) });
	assert.equal(adult(3)?.pictureId, first?.pictureId);
	assert.doesNotMatch((await get(next)).text, /From your picture/, "it is gone");

	const before = places(db).length;
	const broken = await post("/studio/places/new", { ...SALON, checked: "1", drawing: new Blob(["no picture"]) });
	assert.deepEqual([broken.status, places(db).length], [422, before], "and the place is not kept without its picture");
});

test("a card leads to its place, and its details show the pictures that went with its request", async () => {
	const { get, post, chosen, make, db } = studio();
	await post("/studio/places/new", { ...SALON, checked: "1" });
	const path = `/studio/places/${places(db)[0]?.id}`;
	const { pictureId } = await chosen(path);
	await chosen(GRANDMA);
	const { candidates, conceptId } = await make("lire", { company: { adult: [1], place: SALON.name } });
	await post(`/studio/candidates/${candidates[0]?.id}/approve`);
	const page = async () => (await get(`/studio/cards/${activeCard(db, conceptId)?.id}`)).text;
	const link = `<a href="${path}">Place: salon</a>`;
	assert.deepEqual(counts(await page(), [link]), [1]);

	const details = (await get(`/studio/history/${candidates[0]?.id}`)).text;
	const [, sent = ""] = /<h2[^>]*>Reference pictures<\/h2>(.*?)<\/ul>/s.exec(details) ?? [];
	assert.match(sent, new RegExp(`Main character<.*Mamie<.*/studio/pictures/${pictureId}".*salon<`, "s"));
	assert.equal(sent.match(/<img/g)?.length, 3);
	const [draft] = draftBatches(db, 1);
	const portrait = (await get(`/studio/history/${candidatesOf(db, draft?.id ?? 0)[0]?.id}`)).text;
	assert.doesNotMatch(portrait, /Reference pictures/, "one of these came from words");

	await post("/studio/upload/card", { label: "manger", picture: new Blob([await png()]) });
	const own = activeCards(db).find(({ label }) => label === "manger");
	assert.doesNotMatch((await get(`/studio/cards/${own?.id}`)).text, /Place: /, "nobody said where it is");
	await post(`${path}/remove`);
	assert.deepEqual(counts(await page(), [link, "Place: salon"]), [0, 0], "it is no place of theirs any more");
});

test("other words for whom has a picture ask what becomes of it, and saving alone never pays for one", async () => {
	const { get, post, chosen, adult, db } = studio();
	const looks = "a woman with long grey hair, blue dress, black tights, black shoes";
	const [form, batches] = [
		{ name: "Mamie", description: looks, checked: "1" },
		() => db.all("SELECT id FROM batches").length,
	];
	const saved = async (path: string, fields: Record<string, string>) => {
		const answer = await post(path, fields);
		return [answer.headers.get("hx-redirect"), await answer.text()] as const;
	};
	assert.equal((await saved("/studio/family/adults/2", { ...form, name: "Tonton" }))[0], "/studio/family");
	assert.equal(adult(2)?.description, looks, "nothing is asked for one who has none");

	const { pictureId } = await chosen(GRANDMA);
	const before = batches();
	const [to, asked] = await saved(GRANDMA, form);
	assert.equal(to, null);
	assert.match(asked, /may no longer match the description.*value="new".*Create 3 portraits.*value="keep"/s);
	assert.equal(adult(1)?.description, ADULTS[0]?.description, "nothing is saved yet");
	await saved(GRANDMA, { name: "Mamie Rose", description: ADULTS[0]?.description ?? "" });
	assert.deepEqual(adult(1), { ...ADULTS[0], name: "Mamie Rose", pictureId }, "a name asks for nothing");
	await saved(GRANDMA, { ...form, portrait: "keep" });
	assert.deepEqual([adult(1)?.description, adult(1)?.pictureId], [looks, pictureId]);
	assert.equal(batches(), before);

	const [drawing] = await saved(GRANDMA, { ...form, description: `${looks}, glasses`, portrait: "new" });
	assert.match(drawing ?? "", /^\/studio\/drafts\//);
	assert.deepEqual(
		[adult(1)?.pictureId, batches()],
		[undefined, before + 1],
		"the old one no longer goes with requests",
	);

	// What the assistant has to say comes first, and only the button that goes on has what the other one asked for.
	const [, remarks] = await saved(GRANDMA, { name: "Mamie", description: "une femme", portrait: "new" });
	assert.match(remarks, /<button[^>]*type="submit"[^>]*name="portrait"[^>]*value="new"[^>]*>Ignore and continue</);
	assert.doesNotMatch(remarks, /type="hidden" name="portrait"/);
	assert.match(
		(await get(GRANDMA)).text,
		/<button[^>]*data-main[^>]*>.*name="portrait" value="new"/s,
		"saving is first",
	);

	await post("/studio/places/new", { ...SALON, checked: "1" });
	const path = `/studio/places/${places(db)[0]?.id}`;
	const place = await chosen(path);
	const description = "a living room, with a blue sofa";
	const blue = { name: "salon", description, checked: "1" };
	assert.match((await saved(path, blue))[1], /The picture may no longer match.*value="keep"/s);
	await saved(path, { ...blue, portrait: "keep" });
	assert.deepEqual([places(db)[0]?.description, places(db)[0]?.pictureId], [description, place.pictureId]);
});

test("someone new may have portraits at once, and is not kept when none can be drawn", async () => {
	const nurse = { name: "Nounou", description: "a woman with red hair, blue dress, white tights, black shoes" };
	const form = { ...nurse, portrait: "new", checked: "1" };
	const { post, adult, db } = studio();
	const page = (await post("/studio/family/adults/new", form)).headers.get("hx-redirect") ?? "";
	assert.match(page, /^\/studio\/drafts\//);
	assert.deepEqual(draftOf(db, Number(page.split("/").at(-1)))?.about, { subject: "adult", id: 3, ...nurse });
	assert.equal(adult(3)?.name, "Nounou");
	assert.match((await post("/studio/places/new", { ...SALON, ...form })).headers.get("hx-redirect") ?? "", /drafts/);

	const none = studio({ providers: { images: undefined } });
	assert.equal((await none.post("/studio/family/adults/new", form)).status, 422);
	assert.equal(none.adult(3), undefined);
	for (const path of ["/studio/family", GRANDMA, "/studio/places/new"]) {
		assert.deepEqual(counts((await none.get(path)).text, ["Create 3", 'name="portrait"']), [0, 0], path);
	}
});

test("only the owner has pictures of the family drawn, and the first steps keep those there are", async () => {
	const other = studio({ person: "other@example.org" });
	changePlace(other.db, undefined, SALON);
	for (const path of [GRANDMA, "/studio/places/1"]) {
		assert.equal((await other.post(`${path}/pictures`)).status, 403);
	}
	assert.doesNotMatch((await other.get("/studio/family")).text, /Create 3 portraits/);

	const { post, chosen, adult } = studio();
	const { pictureId } = await chosen(GRANDMA);
	const family = {
		adultId: ["1", "2"],
		adultName: ADULTS.map(({ name }) => name),
		adultLooks: [ADULTS[0]?.description ?? "", "un homme brun, pull gris"],
		checked: "1",
	};
	await post("/studio/start/family", family);
	assert.deepEqual([adult(1)?.pictureId, adult(2)?.pictureId], [pictureId, undefined]);
	await post("/studio/start/family", { ...family, adultLooks: ["a woman with red hair, blue dress", "un homme"] });
	assert.equal(adult(1)?.pictureId, undefined, "it was the portrait of other words");
});
