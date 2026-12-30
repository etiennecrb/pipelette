// Who is in a picture, and in which words the models are told: everyone described, and in English.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepConcept } from "../src/bank/bank.ts";
import { FakeAssistant } from "../src/generate/assistant.ts";
import {
	approve,
	batchOf,
	type Company,
	candidatesOf,
	keepScene,
	leaveAside,
	sceneById,
} from "../src/generate/batches.ts";
import { choicesFrom } from "../src/generate/company.ts";
import type { Order } from "../src/generate/harness.ts";
import { changePlace, places, removePlace } from "../src/recipe/places.ts";
import { addRecipe, currentRecipe } from "../src/recipe/recipes.ts";
import { sceneRead } from "../src/recipe/wording.ts";
import { addStarter, BY, bench, drawOne, images, jpeg, refusal, writer } from "./fixtures.ts";

const DAD = "un homme chauve à lunettes, pull marron, pantalon gris";
const BROTHER = "un garçon de 8 ans aux cheveux roux, pull vert uni, jean bleu";
const SOFA = "The child and {sibling} sit side by side on the sofa. {Adult} sits at the far end.";

/** A family who wrote in French, whose other child has a name of his own, on an assistant that notes what it is given. */
function family() {
	const [draw, write] = [images(), writer({ scene: SOFA })];
	const translated: (readonly string[])[] = [];
	class Assistant extends FakeAssistant {
		override async translate(texts: readonly string[]) {
			translated.push(texts);
			return {
				value: texts.map((text) => (/[éàç]|\b(un|une|le|la)\b/.test(text) ? `english of <${text}>` : text)),
				cost: 0,
			};
		}
	}
	const { db, harness } = bench({ images: draw.provider, writer: write.provider, assistant: new Assistant() });
	const recipe = currentRecipe(db);
	assert.ok(recipe);
	addRecipe(db, {
		...recipe,
		character: {
			...recipe.character,
			adults: [
				{ id: 1, name: "Maman", description: "a woman with long black hair, red jumper, blue jeans" },
				{ id: 2, name: "Papa", description: DAD },
			],
			siblings: [{ id: 1, name: "Zébulon", description: BROTHER }],
		},
		by: BY,
	});
	const drawn = async (order: Omit<Order, "by">) => (await drawOne({ db, harness }, order)).prompt ?? "";
	return { db, harness, drawn, write, translated };
}

test("the other child is always described: called by what they are, chosen, or only written by the writer", async () => {
	const cases: { label: string; company?: Company; photo?: ReturnType<typeof jpeg>; wish?: string }[] = [
		{ label: "regarder un dessin animé avec papa et ton grand frère" },
		{ label: "regarder un dessin animé", company: { adult: [2], sibling: [1] }, photo: jpeg() },
		{ label: "regarder un dessin animé", wish: "avec papa et son grand frère, dans le canapé" },
		{ label: "regarder un film" },
	];
	for (const order of cases) {
		const { drawn } = family();
		const prompt = await drawn(order);
		assert.match(prompt, /another child \([^)]*8 ans/i, JSON.stringify(order.label));
		assert.doesNotMatch(prompt, /with other hair and other clothes|Zébulon|Papa/);
		if (order.label !== "regarder un film") {
			assert.match(prompt, /an adult \([^)]*chauve à lunettes/i, "and so is the adult who was asked for");
		}
	}
});

/** A larger family, on a writer that gives `scene` for whatever it is told. */
function many(scene: string, shown = scene) {
	const [draw, write] = [images(), writer({ scene, shown })];
	const { db, harness } = bench({ images: draw.provider, writer: write.provider });
	const drawn = async (order: Omit<Order, "by">) => {
		const { batchId: id, sceneId, prompt } = await drawOne({ db, harness }, order);
		const text = sceneById(db, sceneId ?? 0)?.text ?? "";
		return { id, prompt: prompt ?? "", read: sceneRead(db, "fr", text), told: write.asked.at(-1) };
	};
	return { db, harness, drawn, write };
}
const looks = (text: string) =>
	[/white hair/, /chauve/, /cheveux roux/, /baby with fair hair/].map(
		(one) => text.match(new RegExp(one, "g"))?.length,
	);

test("several adults and several children are in one picture, each once: chosen, or named by the words", async () => {
	const scene = "{Adult_1} and {adult_2} push the child, and {sibling_1} and {sibling_2} watch.";
	const all = { adult: [2, 1], sibling: [1, 2] };
	for (const order of [
		{ label: "se balancer", company: all },
		{ label: "se balancer", wish: "Tonton et Mamie poussent, Grand frère et Bébé regardent" },
		{ label: "jouer avec Tonton et Mamie", company: { sibling: [1, 2] } },
		{ label: "se balancer", wish: "avec Mamie", company: { ...all, adult: [2] } },
	] satisfies Omit<Order, "by">[]) {
		const { drawn } = many(scene);
		const { prompt, told } = await drawn(order);
		assert.deepEqual(looks(prompt), [1, 1, 1, 1], JSON.stringify(order));
		assert.deepEqual([told?.adults, told?.siblings], [2, 2]);
		assert.doesNotMatch(`${prompt} ${told?.wish}`, /Mamie|Tonton|Grand frère|Bébé/);
		assert.doesNotMatch(prompt, /[{}]/);
	}
	const { drawn, write } = many(scene);
	const { read } = await drawn({ label: "se balancer", company: all });
	assert.equal(
		read,
		"Tonton and Mamie push the child, and Grand frère and Bébé watch.",
		"in the order they were chosen",
	);
	const wish = "Bébé court vers Tonton, puis vers Mamie";
	await drawn({ label: "courir", wish, company: { sibling: [1] } });
	assert.equal(write.asked.at(-1)?.wish, "{sibling_1} court vers {adult_1}, puis vers {adult_2}");
});

test("someone who was asked for and whom the writer leaves out is added, and a scene for fewer people is written again", async () => {
	const { harness, db, drawn, write } = many(
		"The child and {adult} build a tower.",
		"L’enfant et {adult} empilent des cubes.",
	);
	const { prompt, read, id } = await drawn({ label: "empiler", company: { adult: [2, 1] } });
	assert.deepEqual(looks(prompt), [1, 1, undefined, undefined]);
	assert.equal(read, "L’enfant et Tonton empilent des cubes. Mamie est juste à côté de l’enfant et sourit.");
	await drawn({ label: "empiler", company: { adult: [2, 1] } });
	assert.deepEqual([write.asked.length, write.others.length], [1, 0], "the same scene again, for the same people");
	await drawn({ label: "empiler", company: { adult: [1] } });
	assert.deepEqual([write.asked.length, write.others.length], [1, 1], "a scene for two is not one for one");
	const again = harness.retry(batchOf(db, id)?.conceptId ?? 0, BY);
	await harness.settled(again);
	assert.deepEqual(batchOf(db, again)?.company, { adult: [1] }, "other ideas keep who was chosen last");
});

test("whom the words only mean is there with those one chooses, unless one of these is whom they mean", async () => {
	const { db, harness, drawn } = many("{Adult_1} and {adult_2} push the child.");
	const { character, ...recipe } = currentRecipe(db) ?? assert.fail();
	const adults = [
		{ id: 1, name: "Julie", description: "a woman with short white hair, green jumper" },
		{ id: 2, name: "Marc", description: "un homme chauve, pull marron" },
	];
	const siblings = [
		{ id: 1, name: "Léo", description: "un garçon aux cheveux roux, pull bleu" },
		{ id: 2, name: "Tom", description: "a boy, a baby with fair hair" },
	];
	addRecipe(db, { ...recipe, character: { ...character, adults, siblings }, by: BY });
	const locked = (label: string) =>
		choicesFrom(
			db,
			"fr",
		)({ label })
			.people.filter(({ named }) => named)
			.map(({ name }) => name);

	const hug = "faire un câlin à papa";
	assert.deepEqual(locked(hug), ["Marc"], "he is there whatever one ticks");
	const { prompt, told, read } = await drawn({ label: hug, company: { adult: [1] } });
	assert.deepEqual(looks(prompt), [1, 1, undefined, undefined]);
	assert.deepEqual([told?.adults, told?.adultsNamed], [2, 1]);
	assert.equal(read, "Marc and Julie push the child.", "the one the words mean is the first");

	const play = "jouer avec ton grand frère";
	assert.deepEqual(locked(play), [], "either brother may be the one");
	assert.deepEqual(looks((await drawn({ label: play, company: { sibling: [2] } })).prompt).slice(2), [undefined, 1]);
	assert.deepEqual(looks((await drawn({ label: `${play} dehors` })).prompt).slice(2), [1, undefined]);
	assert.deepEqual(locked("jouer avec tes frères"), ["Léo", "Tom"]);
	await harness.idle();
});

test("whom and where one chose are in the picture even when no other scene comes, or none is drawn", async () => {
	const { db, harness, write } = many("The child reads on a mat.");
	const settled = async (order: Omit<Order, "by">) => {
		const id = harness.order({ ...order, by: BY, wanted: 1 });
		await harness.settled(id);
		return { ...(batchOf(db, id) ?? assert.fail()), prompt: candidatesOf(db, id)[0]?.prompt ?? "" };
	};
	await settled({ label: "lire" });
	write.provider.others = async () => {
		throw new Error("the writer is away");
	};
	const { prompt } = await settled({ label: "lire", company: { adult: [2], place: "parc" } });
	assert.match(prompt, /The child reads on a mat\..*playground in a park.*chauve/s);
	// A place with nobody has nowhere to put them.
	const { id: conceptId } = keepConcept(db, { label: "cuisine", kind: "place", aliases: [] }, "fr");
	keepScene(db, conceptId, { text: "A kitchen, with a blue table.", withCharacter: false }, "writer");
	const kitchen = await settled({ label: "cuisine", conceptId, company: { adult: [2] } });
	assert.deepEqual([kitchen.state, kitchen.prompt], ["paused", ""]);
	assert.equal((await settled({ label: "cuisine", conceptId })).state, "done");
});

test("without a writer, one is told that a scene with nobody cannot have those one chose", async () => {
	const { db, harness } = bench({ images: images().provider });
	const { id: conceptId } = keepConcept(db, { label: "chambre de Mamie", kind: "place", aliases: [] }, "fr");
	keepScene(db, conceptId, { text: "A bedroom, with a pink bed.", withCharacter: false }, "writer");
	const order = { label: "chambre de Mamie", conceptId };
	assert.equal(harness.refusal({ ...order, company: { adult: [2] } })?.text, "sceneNeeded");
	assert.equal(harness.refusal({ ...order, company: { place: "parc" } }), undefined);
	assert.equal(harness.refusal(order), undefined, "whom its words name need not be in it");
});

test("a picture happens where a person says, whatever place the writer thinks of", async () => {
	const place = { name: "salon", description: "a living room, with a yellow sofa" };
	const { db, harness, write } = many("The child reads in {place}.");
	const scenes = ["The child reads in {place}.", "The child reads, on a plain background."];
	for (const scene of scenes) {
		const other = writer({ scene, place });
		const { db, harness } = bench({ images: images().provider, writer: other.provider });
		const id = harness.order({ label: "lire", by: BY, wanted: 1, wish: "sur un banc", company: { place: "parc" } });
		await harness.settled(id);
		assert.equal(other.asked[0]?.place?.name, "parc");
		assert.match(candidatesOf(db, id)[0]?.prompt ?? "", /a playground in a park/);
		assert.doesNotMatch(candidatesOf(db, id)[0]?.prompt ?? "", /yellow sofa/);
		assert.deepEqual(
			places(db).map(({ name }) => name),
			["parc"],
			"and it is one of theirs from then on",
		);
	}
	const id = harness.order({ label: "lire", by: BY, wanted: 1, company: { place: "un lieu parti" } });
	await harness.settled(id);
	assert.equal(write.asked[0]?.place, undefined, "a place that is no longer there is not asked for");
	assert.equal(batchOf(db, id)?.state, "done");
});

test("without a writer, other pictures are the same scene, with whom and where one asks for", async () => {
	const { db, harness } = bench({ images: images().provider });
	const drawn = async (id: number) => {
		await harness.settled(id);
		return candidatesOf(db, id).map(({ prompt }) => prompt ?? "");
	};
	const { conceptId, prompt: first } = await drawOne({ db, harness }, { label: "jouer" }, true);
	assert.deepEqual(await drawn(harness.retry(conceptId, BY)), [first], "nobody was asked anything");
	const [prompt = ""] = await drawn(harness.retry(conceptId, BY, { adult: [2], place: "parc" }));
	assert.deepEqual(looks(prompt), [undefined, 1, undefined, undefined]);
	assert.match(prompt, /The place is a playground in a park/);
	const { conceptId: farm } = await drawOne({ db, harness }, { label: "la ferme" }, true);
	assert.throws(() => harness.retry(farm, BY, { adult: [2] }), refusal("sceneNeeded"), "nobody is in that one");
});

test("other pictures of a card keep its place, whoever thought of it, and whom one chose for it", async () => {
	const salon = { name: "salon", description: "a living room, with a yellow sofa" };
	const write = writer({ scene: "The child reads in {place}.", place: salon });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const drawn = async (id: number) => {
		await harness.settled(id);
		return { id, company: batchOf(db, id)?.company, made: candidatesOf(db, id) };
	};
	const first = await drawOne({ db, harness }, { label: "lire" }, true);
	const { conceptId } = first;
	const others = await drawn(harness.retry(conceptId, BY));
	assert.deepEqual(others.company, { place: "salon" }, "the writer thought of it");
	assert.equal(others.made.length, 3);
	assert.ok(others.made.every(({ prompt }) => /yellow sofa/.test(prompt ?? "")));
	const described = await drawn(harness.imagine(conceptId, BY, "avec un chat sur les genoux"));
	assert.deepEqual([described.company, write.asked.at(-1)?.place?.name], [{ place: "salon" }, "salon"]);
	await drawn(harness.imagine(conceptId, BY, "au marché", { place: "" }));
	assert.equal(write.asked.at(-1)?.place, undefined, "a person who says so frees them");

	const chosen = await drawn(harness.retry(conceptId, BY, { adult: [2], place: "parc" }));
	assert.deepEqual(harness.companyOf(conceptId), { adult: [2], place: "parc" }, "those that wait are the ones there");
	leaveAside(db, conceptId);
	assert.deepEqual(harness.companyOf(conceptId), { adult: [], sibling: [], place: "salon" }, "nobody wanted them");
	approve(db, chosen.made[0]?.id ?? 0, { by: BY, replace: true }, "fr");
	const change = await drawn(harness.changeCard(conceptId, BY, "le livre est rouge"));
	approve(db, change.made[0]?.id ?? 0, { by: BY, replace: true }, "fr");
	assert.deepEqual(harness.companyOf(conceptId).adult, [2], "a change to a picture has the people of the first");
});

test("the place other pictures keep is the one there is today, and never one where they cannot be drawn", async () => {
	const garden = { name: "jardin", description: "a garden, with a red swing" };
	const write = writer({ scene: "The child plays in {place} beside {adult}.", place: garden });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const { conceptId } = await drawOne({ db, harness }, { label: "jouer", company: { adult: [1] } }, true);
	const place = () => harness.companyOf(conceptId).place;
	const { id } = places(db)[0] ?? assert.fail();
	changePlace(db, id, { ...garden, name: "terrasse" });
	assert.equal(place(), "terrasse", "it has another name");
	changePlace(db, id, { name: "terrasse", description: "a swimming pool in a garden" });
	assert.equal(place(), undefined, "an adult is never at the water");
	assert.doesNotThrow(() => harness.retry(conceptId, BY), "and nobody is told of a place they did not choose");
	await harness.idle();
	leaveAside(db, conceptId);
	changePlace(db, id, garden);
	assert.equal(place(), "jardin");
	removePlace(db, id);
	assert.equal(place(), undefined, "it was taken away");
});

test("the pictures of a place are of that place, which nobody has to choose", async () => {
	const forest = { name: "forêt", description: "a forest, with tall green trees" };
	const write = writer({ kind: "place", withCharacter: false, scene: "{Place} fills the picture.", place: forest });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const { conceptId } = await drawOne({ db, harness }, { label: "la forêt" }, true);
	const { places: offered, chosen } = choicesFrom(
		db,
		"fr",
	)({ label: "la forêt", company: harness.companyOf(conceptId) });
	assert.deepEqual([offered, chosen.place], [[], "forêt"]);
	for (const asked of [{}, { adult: [], sibling: [] }]) {
		await harness.settled(harness.imagine(conceptId, BY, "sous la neige", asked));
		assert.equal(write.asked.at(-1)?.place?.name, "forêt");
	}
	const { conceptId: farm } = addStarter(db, "la ferme");
	assert.equal(harness.companyOf(farm).place, "la ferme", "and so is the one that comes with the app");
});

test("nobody is drawn where a child never is, and the child is alone at the water", async () => {
	const { db, harness } = many("The child plays in {place}.");
	const bath = { name: "salle de bain", description: "a bathroom, with a white bath and a blue mat" };
	changePlace(db, undefined, bath);
	const refused = (label: string, company: Company) => harness.refusal({ label, company })?.text;
	assert.equal(refused("jouer", { place: "salle de bain" }), "placeWithoutChild");
	assert.equal(refused("prendre le bain", { place: "salle de bain" }), undefined, "it has nobody in it");
	assert.equal(refused("jouer", { place: "plage", adult: [1] }), "placeWithoutOthers");
	assert.equal(refused("jouer avec Bébé", { place: "plage" }), "placeWithoutOthers");
	assert.equal(refused("jouer", { place: "plage" }), undefined);
	assert.deepEqual(
		places(db).map(({ name }) => name),
		["salle de bain"],
		"asking keeps nothing",
	);
});

test("what a family wrote in its language is put in English once, for every request from then on", async () => {
	const { drawn, harness, translated, db } = family();
	const prompt = await drawn({ label: "regarder un dessin animé avec papa" });
	assert.ok(
		prompt.includes(`an adult (english of <${DAD}>)`) || prompt.includes(`An adult (english of <${DAD}>)`),
		prompt,
	);
	assert.ok(prompt.includes(`another child (english of <${BROTHER}>)`));
	assert.equal(translated.length, 1);
	assert.ok(!translated[0]?.some((text) => text.includes("yellow t-shirt")), "the starter's words are English already");
	await drawn({ label: "lire" });
	assert.equal(translated.length, 1, "never twice the same");
	assert.equal(currentRecipe(db)?.character.adults[1]?.description, DAD, "the family still reads its own words");

	const [first] = candidatesOf(db, 1);
	const edited = harness.fix(first?.id ?? 0, BY, [], "enlève la télé");
	await harness.settled(edited);
	const asked = candidatesOf(db, edited)[0]?.prompt ?? "";
	assert.match(asked, /which the family asks for: "enlève la télé"|english of <enlève la télé>/);
	assert.equal(translated.length, 2, "and so is a change they ask for");
});

test("a request goes on with the words as they were typed when nobody can translate them", async () => {
	const { db, harness } = bench({ images: images().provider, writer: writer({ scene: SOFA }).provider });
	const id = harness.order({ label: "regarder un film", by: BY, wanted: 1 });
	await harness.settled(id);
	assert.match(candidatesOf(db, id)[0]?.prompt ?? "", /another child \(un garçon de 8 ans/i);
});
