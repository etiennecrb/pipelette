// The evals cost money, so no test runs one. This says when one is due, for nothing: what a model is told has changed
// since it was last measured. And it checks that the cases of each eval can still be asked.
import "./instance.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { asked, drawnBefore, faultsOf, newBank, sceneOfCandidate } from "../evals/bank.ts";
import { inTurn, measured, passes, Run } from "../evals/bench.ts";
import { cases as phrases } from "../evals/matcher.ts";
import { askedOf, cases as pictures } from "../evals/reviewer.ts";
import { commandOf } from "../evals/status.ts";
import { isNamed } from "../evals/stranger.ts";
import { EVALS, starterFamilyRecipe, told } from "../evals/told.ts";
import { candidateOf } from "../src/generate/batches.ts";
import { QUESTIONS } from "../src/generate/checks.ts";
import { starterFor } from "../src/generate/likeness.ts";
import { starterConcepts } from "../src/recipe/recipes.ts";

const root = join(import.meta.dirname, "..");

for (const name of EVALS) {
	test(`what the ${name} eval measures has not changed since its last result`, async () => {
		const last = measured()[name];
		assert.equal(
			last?.told,
			await told(name),
			`what the model is told has changed: measure it, with "${commandOf(name)}" (evals/README.md)`,
		);
	});
}

test("the models that the settings name are the ones measured", () => {
	const kept = measured();
	for (const file of [".env.example", "docs/settings.md"]) {
		const text = readFileSync(join(root, file), "utf8");
		for (const name of ["reviewer", "writer", "matcher"] as const) {
			const [, line = "{}"] = new RegExp(`^${name.toUpperCase()}='(.+)'$`, "m").exec(text) ?? [];
			const { model, reasoning } = JSON.parse(line) as { model?: string; reasoning?: string };
			assert.equal(kept[name]?.model, `${model}, reasoning ${reasoning}`, `${name} in ${file}`);
		}
	}
});

test("every picture of the reviewer's eval can be asked about, and has a fault that a question finds, or none", () => {
	const { character } = starterFamilyRecipe();
	for (const tested of pictures()) {
		const { scene, picture } = askedOf(tested, character);
		assert.ok(scene.length > 20 && !/\{\w+\}/.test(scene), `${tested.picture}: ${scene}`);
		assert.ok(picture.data.length > 0);
		assert.ok(tested.faults.every((fault) => QUESTIONS.includes(fault)));
		assert.ok(tested.faults.length === 0 || (tested.why ?? "") !== "", `${tested.picture} says what is wrong`);
		assert.ok(tested.hard === undefined || tested.faults.length > 0, tested.picture);
	}
	const good = pictures().filter(({ faults, doubt }) => faults.length === 0 && doubt === undefined);
	const bad = pictures().filter(({ faults, hard }) => faults.length > 0 && hard === undefined);
	assert.ok(good.length >= 15 && bad.length >= 15, "enough of each for a share to mean something");
});

test("the matcher's phrases ask for cards that the starter has", () => {
	const labels = starterConcepts("fr").map(({ label }) => label);
	for (const { said, card } of phrases()) {
		assert.ok(card === undefined || labels.includes(card), `${said}: ${card}`);
	}
});

test("the starter's scenes have what the writer's must have", () => {
	const known = asked.words.flatMap((word) => {
		const starter = starterFor([word.label], "fr");
		return starter === undefined ? [] : [{ word, starter }];
	});
	assert.ok(known.length >= 3);
	for (const { word, starter } of known) {
		assert.deepEqual(faultsOf(starter.scene, word), [], word.label);
	}
});

test("some places are drawn without the child too, to see that nobody else is their subject", () => {
	const places = asked.words.filter(({ withoutChild }) => withoutChild);
	assert.ok(places.length >= 2);
	assert.ok(
		places.every(({ seen }) => seen !== undefined),
		"a word with nothing to be seen is not drawn",
	);
});

test("a change is not in the picture that it is asked for", () => {
	for (const changed of asked.changes) {
		const db = newBank();
		const candidate = candidateOf(db, drawnBefore(db, changed));
		const scene = candidate && sceneOfCandidate(db, candidate);
		const [first] = changed.changes;
		assert.ok(scene && first);
		assert.notDeepEqual(faultsOf(scene.text, first), [], changed.label);
		db.close();
	}
});

test("a scene is faulty for what it leaves out, a door that is held and a box under the feet", () => {
	const held = { needs: { tables: "\\btables?\\b" } };
	assert.deepEqual(faultsOf("The child sits at a table, and nobody holds the door.", held), []);
	assert.deepEqual(faultsOf("The child holds the handle of the open door.", held), [
		"without tables",
		"with a hand that holds a door",
	]);
	assert.deepEqual(faultsOf("The child stands on a grey box beside the table.", held), [
		"with something under the feet",
	]);
	assert.deepEqual(faultsOf("The child holds a fork at the table, near the door.", held), []);
	assert.deepEqual(faultsOf("The child sits at a table with one foot on the step of the bus.", held), []);
});

test("a picture is named by the word, however it is spelt, and by no longer one", () => {
	assert.ok(isNamed(["Maman et sa fille", "Un câlin"], ["calin"]));
	assert.ok(isNamed(["Le marché"], ["\\bmarche\\b"]));
	assert.ok(!isNamed(["Marcher main dans la main", "Se promener"], ["\\bmarche\\b"]));
});

test("a score passes at its bar and not past it, and one without a bar only tells", () => {
	const score = { what: "", count: 9, of: 10 };
	assert.ok(passes({ ...score, atLeast: 0.9 }) && passes({ ...score, atMost: 0.9 }));
	assert.ok(!passes({ ...score, atLeast: 0.91 }) && !passes({ ...score, atMost: 0.89 }));
	assert.ok(passes(score) && passes({ ...score, of: 0 }));
	assert.ok(!passes({ what: "", count: 0, of: 0, atLeast: 0.9 }), "nothing asked is nothing shown");
	assert.ok(!passes({ what: "", count: 0, of: 0, atMost: 0 }));
});

test("a run asks nothing more once it could go past what it may spend", async () => {
	const run = new Run(0.05);
	let sent = 0;
	const ask = () =>
		run.answer("any", () =>
			run.spending.pay("reviewer", "any", 0.02, async () => {
				sent++;
				return { cost: 0.02 };
			}),
		);
	const answers = await inTurn([1, 2, 3, 4], ask);
	assert.equal(sent, 2);
	assert.equal(answers.filter((answer) => answer !== undefined).length, 2);
	assert.ok(run.limited);
	assert.equal(run.unread, 0);
	assert.equal(run.spending.today(), 0.04);
});
