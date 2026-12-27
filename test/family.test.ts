// Who is in a picture, and in which words the models are told: everyone described, and in English.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeAssistant } from "../src/generate/assistant.ts";
import { candidatesOf } from "../src/generate/batches.ts";
import type { Company, Order } from "../src/generate/harness.ts";
import { addRecipe, currentRecipe } from "../src/recipe/recipes.ts";
import { BY, bench, images, jpeg, writer } from "./fixtures.ts";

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
	const drawn = async (order: Omit<Order, "by">) => {
		const id = harness.order({ ...order, by: BY, wanted: 1 });
		await harness.settled(id);
		return candidatesOf(db, id)[0]?.prompt ?? "";
	};
	return { db, harness, drawn, write, translated };
}

test("the other child is always described: called by what they are, chosen, or only written by the writer", async () => {
	const cases: { label: string; company?: Company; photo?: ReturnType<typeof jpeg>; wish?: string }[] = [
		{ label: "regarder un dessin animé avec papa et ton grand frère" },
		{ label: "regarder un dessin animé", company: { adult: 2, sibling: 1 }, photo: jpeg() },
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
