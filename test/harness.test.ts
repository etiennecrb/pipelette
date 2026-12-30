// The harness: what one click does by itself, what it costs at most, and what it never does.
import "./instance.ts";
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { activeCard, activeCards, addCard, changeKind, conceptOf, keepConcept } from "../src/bank/bank.ts";
import { keepPicture, pictureOf } from "../src/bank/pictures.ts";
import { Database } from "../src/db/database.ts";
import { FakeAssistant } from "../src/generate/assistant.ts";
import {
	approve,
	batchesOf,
	batchOf,
	type Candidate,
	type Company,
	candidateOf,
	candidatesOf,
	chooseProposal,
	dropOldLoans,
	leaveAside,
	openBatches,
	sceneById,
	scenesOf,
	takeBack,
	takeUpAgain,
	toReview,
} from "../src/generate/batches.ts";
import { pastPictures } from "../src/generate/history.ts";
import type { Written } from "../src/generate/writer.ts";
import { changePlace, placed, places, removePlace } from "../src/recipe/places.ts";
import { addRecipe, currentRecipe, starterPicture, starterRecipe } from "../src/recipe/recipes.ts";
import { renewStyle } from "../src/recipe/style.ts";
import { sceneRead, wordingOf } from "../src/recipe/wording.ts";
import { Unreadable } from "../src/shared/chat.ts";
import { ProviderFailed } from "../src/shared/request.ts";
import { ADULTS, BY, bench, checksBut, drawOne, images, jpeg, refusal, reviewer, writer } from "./fixtures.ts";

const states = (candidates: readonly Candidate[]) => candidates.map(({ state }) => state).join(" ");

/** One of the pictures that come with the app, as a model is sent it. */
const ready = (name: string) => ({ type: "image/jpeg", data: starterPicture(name) });

test("one word is enough: three different scenes are written, each is drawn once with the reference and checked, and it stops", async () => {
	const [draw, look, write] = [images(), reviewer(), writer()];
	const { db, harness, spending } = bench({
		images: draw.provider,
		reviewer: look.provider,
		writer: write.provider,
	});
	const id = harness.order({ label: "sauter", by: BY });
	await harness.settled(id);
	const batch = batchOf(db, id);
	assert.equal(batch?.state, "done");
	const candidates = candidatesOf(db, id);
	assert.equal(states(candidates), "ready ready ready");
	assert.equal(new Set(candidates.map(({ sceneId }) => sceneId)).size, 3, "no scene is drawn twice");
	assert.equal(write.others.length, 1);
	const [first] = candidates;
	assert.equal(first?.provider, "test");
	assert.equal(first?.model, "test-1");
	assert.equal(batch?.recipeVersion, 1);
	assert.equal(first?.referenceId, 1);
	assert.match(first?.prompt ?? "", /The child jumps, seen from the side, in her plain yellow t-shirt\./);
	assert.deepEqual(
		draw.asked.map(({ pictures }) => pictures.length),
		[2, 2, 2],
		"the reference and the style, and no earlier picture",
	);
	assert.deepEqual(conceptOf(db, 1)?.aliases, ["sauter", "saute"]);
	assert.ok(Math.abs(spending.today() - (3 * (0.01 + 0.0005) + 2 * 0.0005)) < 1e-9, "each request at its price");
	assert.equal(activeCards(db).length, 0, "nothing enters the bank by itself");
});

test("an abstract word stops before anything is drawn, for a person to sign it, and is drawn if they say so", async () => {
	const [draw, write] = [images(), writer({ kind: "core", scene: "The child holds out both hands." })];
	const { db, harness, spending, logged } = bench({ images: draw.provider, writer: write.provider });
	const id = harness.order({ label: "encore", by: BY });
	await harness.settled(id);
	assert.deepEqual([batchOf(db, id)?.state, batchOf(db, id)?.problem], ["paused", "abstractWord"]);
	assert.equal(draw.asked.length, 0);
	assert.ok(Math.abs(spending.today() - 0.0005) < 1e-9, "one text and nothing else");
	assert.deepEqual(toReview(db), [{ id: 1, label: "encore", drawing: false }], "it waits to be told of");
	assert.deepEqual(logged, [], "nothing went wrong");
	assert.equal(harness.order({ label: "Encore", by: BY }), id, "typed again, it says the same");
	assert.equal(write.asked.length, 1);
	harness.goOn(id);
	await harness.settled(id);
	assert.equal(batchOf(db, id)?.state, "done");
	assert.equal(states(candidatesOf(db, id)), "ready ready ready");
	assert.equal(write.asked.length, 1, "the scene it had is the one drawn");
	assert.deepEqual(toReview(db), [{ id: 1, label: "encore", drawing: false }]);
});

test("an abstract word is drawn at once when a person said what to draw, gave a photo, or says it is something else", async () => {
	for (const said of [
		{ scene: { text: "The child holds out both hands.", withCharacter: true } },
		{ photo: jpeg() },
		{ wish: "l’enfant tend les deux mains" },
	]) {
		const { db, harness } = bench({ images: images().provider, writer: writer({ kind: "core" }).provider });
		const id = harness.order({ label: "encore", by: BY });
		await harness.settled(id);
		assert.equal(batchOf(db, id)?.state, "paused");
		const theirs = harness.order({ label: "encore", by: BY, ...said });
		await harness.settled(theirs);
		assert.notEqual(theirs, id);
		assert.equal(batchOf(db, theirs)?.state, "done", Object.keys(said)[0]);
		const again = harness.order({ label: "encore", by: BY });
		await harness.settled(again);
		assert.notEqual(again, id, "a suggestion they went past does not come back");
		assert.equal(batchOf(db, again)?.state, "done");
	}
	const { db, harness } = bench({ images: images().provider, writer: writer({ kind: "core" }).provider });
	changeKind(db, keepConcept(db, { label: "attendre le bus", kind: undefined, aliases: [] }, "fr").id, "action");
	const id = harness.order({ label: "attendre le bus", by: BY });
	await harness.settled(id);
	assert.equal(batchOf(db, id)?.state, "done", "the writer's word never beats a person's");
});

test("an abstract word that has a card without a scene is drawn at once when one says who is in its picture", async () => {
	const { db, harness } = bench({ images: images().provider, writer: writer({ kind: "core" }).provider });
	const { id: conceptId } = keepConcept(db, { label: "encore", kind: "core", aliases: [] }, "fr");
	const pictureId = keepPicture(db, "upload", jpeg());
	addCard(db, { conceptId, pictureId, source: "upload", by: BY, replace: false }, "fr");
	const id = harness.imagine(conceptId, BY, "", { adult: [1] });
	await harness.settled(id);
	assert.deepEqual([batchOf(db, id)?.state, candidatesOf(db, id).length], ["done", 1]);
	assert.match(candidatesOf(db, id)[0]?.prompt ?? "", /white hair/);
});

test("an abstract word typed again keeps what is asked for now, and is drawn with the character of the day", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider, writer: writer({ kind: "core" }).provider });
	const id = harness.order({ label: "encore", by: BY });
	await harness.settled(id);
	assert.equal(harness.order({ label: "encore", by: BY, company: { adult: [2] }, wanted: 2 }), id);
	assert.equal(draw.asked.length, 0);
	assert.deepEqual([batchOf(db, id)?.company, batchOf(db, id)?.wanted], [{ adult: [2] }, 2]);
	const { character, ...recipe } = currentRecipe(db) ?? assert.fail();
	const version = addRecipe(db, { ...recipe, character: { ...character, top: "striped green jumper" }, by: BY });
	harness.goOn(id);
	await harness.settled(id);
	assert.equal(batchOf(db, id)?.recipeVersion, version);
	assert.equal(candidatesOf(db, id).length, 2);
	assert.match(draw.asked[0]?.prompt ?? "", /striped green jumper/);
});

test("an abstract word left aside waits again once someone asks for it by name", async () => {
	const { db, harness } = bench({ images: images().provider, writer: writer({ kind: "core" }).provider });
	const id = harness.order({ label: "encore", by: BY });
	await harness.settled(id);
	leaveAside(db, 1);
	assert.deepEqual(toReview(db), []);
	assert.equal(harness.order({ label: "encore", by: BY }), id);
	assert.deepEqual(toReview(db), [{ id: 1, label: "encore", drawing: false }]);
});

test("a concept of the starter needs no writer, and its words come with it", async () => {
	const { db, harness } = bench({ images: images().provider });
	const id = harness.order({ label: "Manger", by: BY });
	await harness.settled(id);
	assert.equal(scenesOf(db, 1)[0]?.source, "starter");
	assert.ok(conceptOf(db, 1)?.aliases.includes("à table"));
	assert.equal(states(candidatesOf(db, id)), "ready", "one scene, drawn once, and shown without checks");
	assert.throws(() => harness.order({ label: "sauter", by: BY }), refusal("sceneNeeded"));
});

test("a picture with a fault is drawn once more, its own scene tightened on that fault, and never a third time", async () => {
	const bad = checksBut("two_arms_two_hands");
	const [draw, look, write] = [images(), reviewer(Array(6).fill(bad)), writer()];
	const { db, harness } = bench({ images: draw.provider, reviewer: look.provider, writer: write.provider });
	const id = harness.order({ label: "sauter", by: BY });
	await harness.settled(id);
	assert.equal(draw.asked.length, 6);
	assert.deepEqual(write.tightened, Array(3).fill(["two_arms_two_hands: bad two_arms_two_hands"]));
	assert.equal(batchOf(db, id)?.state, "done");
	const again = candidatesOf(db, id).filter(({ round }) => round === 2);
	assert.deepEqual(again.map(({ place }) => place).sort(), [1, 2, 3]);
	assert.ok(again.every(({ prompt }) => prompt?.includes("Both feet leave the floor")));
	assert.equal(scenesOf(db, 1).length, 6, "the first scenes stay");
});

test("only the faulty idea is drawn again, and the new picture takes its place", async () => {
	const answers = [checksBut(), checksBut("no_text"), checksBut()];
	const [draw, look] = [images(), reviewer(answers)];
	const { db, harness } = bench({ images: draw.provider, reviewer: look.provider, writer: writer().provider });
	const id = harness.order({ label: "manger", by: BY });
	await harness.settled(id);
	assert.equal(draw.asked.length, 4);
	const all = candidatesOf(db, id);
	const shown = all.filter(({ replaced }) => !replaced);
	assert.equal(shown.length, 3, "one picture for each idea");
	assert.ok(shown.every(({ checks }) => checks?.no_text.ok));
	assert.equal(toReview(db).length, 1);
	const flags = all.map(({ checks }) => Object.values(checks ?? {}).filter(({ ok }) => !ok).length);
	assert.deepEqual(flags, [0, 0, 0, 1], "best first");
});

test("a writer that repeats itself, says what may not be drawn, or fails, leaves fewer ideas, never twice the same", async () => {
	for (const others of [
		async () => ({
			value: ["The child jumps, seen from the side, in {their} {top}.", "The child sits in the bath."].map((scene) => ({
				scene,
				withCharacter: true,
			})),
		}),
		async () => Promise.reject(new ProviderFailed("api.example.org", "busy", "HTTP 503", 503)),
	]) {
		const draw = images();
		const { db, harness } = bench({ images: draw.provider, writer: { ...writer().provider, others } });
		const id = harness.order({ label: "sauter", by: BY });
		await harness.settled(id);
		assert.equal(batchOf(db, id)?.state, "done");
		assert.equal(draw.asked.length, 1);
	}
});

test("a picture of a child who is not fully dressed is deleted, and the batch says so", async () => {
	const { db, harness } = bench({
		images: images().provider,
		reviewer: reviewer([checksBut("fully_dressed")]).provider,
		writer: writer().provider,
	});
	const id = harness.order({ label: "manger", by: BY });
	await harness.settled(id);
	const gone = candidatesOf(db, id).find(({ state }) => state === "deleted");
	const past = pastPictures(db).find((one) => one.id === gone?.id);
	assert.deepEqual([past?.outcome, past?.pictureId], ["deleted", null], "its place stays, without it");
	assert.equal(gone?.pictureId, null);
	assert.equal(gone?.problem, "problemNotDressed");
	assert.equal(
		db.all("SELECT id FROM pictures WHERE origin = 'generated'").length,
		3,
		"its bytes are gone too, and it was drawn again",
	);
	assert.throws(() => approve(db, gone?.id ?? 0, { by: BY, replace: false }, "fr"), refusal("gone"));
});

test("a bath is drawn as an object: no child, no reference, and the reviewer is told that nobody may be there", async () => {
	const [draw, look] = [images(), reviewer()];
	const { harness } = bench({
		images: draw.provider,
		reviewer: look.provider,
		writer: writer({ scene: "A white bathtub full of foam." }).provider,
	});
	await harness.settled(harness.order({ label: "le grand bain", by: BY }));
	assert.deepEqual(draw.asked[0]?.pictures, [ready("farm.jpg")], "only the style");
	assert.match(draw.asked[0]?.prompt ?? "", /There is nobody in the picture/);
	assert.equal(look.asked[0]?.guard, "nobody");
});

test("at the pool the character is drawn covered, and the reviewer is told what must be", async () => {
	const [draw, look] = [images(), reviewer()];
	const { harness } = bench({
		images: draw.provider,
		reviewer: look.provider,
		writer: writer({ kind: "place", scene: "The child stands in the water in {their} {top}." }).provider,
	});
	await harness.settled(harness.order({ label: "la grande piscine", by: BY }));
	assert.deepEqual(draw.asked[0]?.pictures[0], ready("putting-on-shoes.jpg"), "for the face and the hair");
	assert.match(draw.asked[0]?.prompt ?? "", /one-piece sun suit/);
	assert.equal(look.asked[0]?.guard, "swimwear");
	assert.match(look.asked[0]?.scene ?? "", /one-piece sun suit/);
});

test("a writer that puts a child in a bath gets nothing drawn", async () => {
	const draw = images();
	const { db, harness } = bench({
		images: draw.provider,
		writer: writer({ scene: "The child sits in the bath." }).provider,
	});
	const id = harness.order({ label: "se laver", by: BY });
	await harness.settled(id);
	assert.equal(draw.asked.length, 0);
	assert.deepEqual([batchOf(db, id)?.state, batchOf(db, id)?.problem], ["paused", "notDressed"]);
});

test("one failure never loses the others", async () => {
	const draw = images(0.01, (asked) => {
		if (asked === 2) {
			throw new ProviderFailed("api.example.org", "refused", "HTTP 400", 400);
		}
		if (asked === 3) {
			throw new ProviderFailed("api.example.org", "unknown", "TimeoutError");
		}
	});
	const { db, harness, spending, logged } = bench({ images: draw.provider, writer: writer().provider });
	const id = harness.order({ label: "manger", by: BY });
	await harness.settled(id);
	assert.equal(states(candidatesOf(db, id)), "ready failed failed");
	assert.ok(Math.abs(spending.today() - 0.0205) < 1e-9, "a refusal costs nothing, and what may have been drawn does");
	assert.equal(logged.length, 2);
});

test("the daily limit is checked before each request: the batch waits, and goes on where it was", async () => {
	const draw = images(0.01);
	const db = new Database(":memory:");
	const { harness } = bench({ db, images: draw.provider, writer: writer().provider, limit: 0.025 });
	const id = harness.order({ label: "manger", by: BY });
	await harness.settled(id);
	assert.equal(draw.asked.length, 2, "a third could pass the limit");
	assert.deepEqual([batchOf(db, id)?.state, batchOf(db, id)?.problem], ["paused", "limitReached"]);
	const richer = bench({ db, images: draw.provider, writer: writer().provider, limit: 1, recipe: false });
	richer.harness.goOn(id);
	await richer.harness.settled(id);
	assert.equal(draw.asked.length, 3, "the two received are not asked for again");
	assert.equal(batchOf(db, id)?.state, "done");
});

test("a picture is counted at what its provider says it used, not at the most it may cost", async () => {
	const draw = images(0.07, undefined, 0.04);
	const { harness, spending, db } = bench({ images: draw.provider, writer: writer().provider });
	await harness.settled(harness.order({ label: "sauter", by: BY }));
	assert.equal(draw.asked.length, 3);
	const { cost } = db.get<{ cost: number }>("SELECT total(cost) AS cost FROM requests WHERE purpose = 'picture'") ?? {};
	assert.ok(Math.abs((cost ?? 0) - 3 * 0.04) < 1e-9);
	assert.ok(spending.today() < harness.highestCost());
});

test("an answer nobody can read is counted at what it cost, and one that never came at its highest", async () => {
	for (const [error, cost, tries] of [
		[new Unreadable("writer.example", 0.002), 0.004, 2],
		[new ProviderFailed("writer.example", "refused", "HTTP 400"), 0, 1],
		[new ProviderFailed("writer.example", "unknown", "TimeoutError"), 0.5, 1],
	] as const) {
		let asked = 0;
		const write = () => {
			asked++;
			return Promise.reject(error);
		};
		const failing = { ...writer().provider, highest: 0.5, write };
		const { harness, spending } = bench({ images: images().provider, writer: failing });
		await harness.settled(harness.order({ label: "sauter", by: BY }));
		assert.deepEqual([spending.today(), asked], [cost, tries], error.message);
	}
});

test("a card goes on when the writer answers what nobody can read once, for any scene it is asked for", async () => {
	const write = writer();
	const once = <A extends unknown[], R>(answer: (...given: A) => Promise<R>) => {
		let failed = false;
		return async (...given: A): Promise<R> => {
			if (!failed) {
				failed = true;
				throw new Unreadable("writer.example", 0.0001);
			}
			return await answer(...given);
		};
	};
	const { write: first, others, tighten, revise } = write.provider;
	Object.assign(write.provider, {
		write: once(first),
		others: once(others),
		tighten: once(tighten),
		revise: once(revise),
	});
	const { db, harness, logged } = bench({
		images: images().provider,
		reviewer: reviewer([checksBut("plausible")]).provider,
		writer: write.provider,
	});
	const id = harness.order({ label: "sauter", by: BY });
	await harness.settled(id);
	await harness.settled(harness.fix(candidatesOf(db, id).at(-1)?.id ?? 0, BY, [], "le sol est vert"));
	assert.equal(states(candidatesOf(db, id)), "ready ready ready ready");
	assert.deepEqual([write.asked.length, write.others.length, write.tightened.length], [1, 1, 1]);
	assert.equal(write.revised.length, 1);
	assert.deepEqual(logged, []);
});

test("a batch that paused after a second drawing failed goes on to its end, and draws that idea no more", async () => {
	const bad = checksBut("no_text");
	const draw = images(0.01, (asked) => {
		if (asked === 4) {
			throw new ProviderFailed("images.example", "blocked", "declined");
		}
	});
	const [look, write] = [reviewer([bad, checksBut(), checksBut()]), writer()];
	const { db, harness, spending } = bench({
		images: draw.provider,
		reviewer: look.provider,
		writer: write.provider,
	});
	const id = harness.order({ label: "sauter", by: BY });
	await harness.settled(id);
	assert.equal(states(candidatesOf(db, id)), "ready ready ready failed");
	const spent = spending.today();
	db.run("UPDATE batches SET state = 'paused' WHERE id = :id", { id });
	harness.goOn(id);
	await harness.settled(id);
	assert.equal(batchOf(db, id)?.state, "done");
	assert.equal(draw.asked.length, 4);
	assert.equal(write.tightened.length, 1);
	assert.equal(spending.today(), spent, "going on costs nothing more");
});

test("the limit is the day's, where the family lives", async () => {
	let at = new Date("2026-03-01T22:30:00Z");
	const { harness, spending, db } = bench({ images: images(0.01).provider, limit: 0.01, now: () => at });
	await harness.settled(harness.order({ label: "manger", by: BY }));
	assert.throws(() => spending.reserve("picture", "m", 0.01), refusal("limitReached"));
	at = new Date("2026-03-01T23:30:00Z");
	assert.equal(spending.today(), 0, "past midnight in Paris");
	spending.reserve("picture", "m", 0.01);
	assert.equal(db.all("SELECT DISTINCT day FROM requests").length, 2);
});

test("a stop of the app never asks again for a picture it received, and finishes the batch", async () => {
	const path = join(process.env.DATA_DIR ?? "", "stopped.sqlite");
	let db = new Database(path);
	// The app stops while the third picture is out: what it answers reaches a closed database.
	const never = new Promise<void>(() => {});
	const first = images(0.01, (asked) => (asked > 2 ? never : undefined));
	const before = bench({ db, images: first.provider, writer: writer().provider });
	const id = before.harness.order({ label: "manger", by: BY });
	while (candidatesOf(db, id).filter(({ state }) => state === "ready").length < 2) {
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	db.close();
	db = new Database(path);
	const second = images(0.01);
	const { harness, spending } = bench({ db, images: second.provider, recipe: false });
	harness.resume();
	await harness.idle();
	assert.equal(second.asked.length, 1);
	assert.equal(batchOf(db, id)?.state, "done");
	assert.ok(Math.abs(spending.today() - 0.0405) < 1e-9, "the one cut short stays counted");
	db.close();
});

test("the app's style goes with a page of its own book, which is never the picture of what is drawn", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider });
	const drawn = async (label: string) => {
		await harness.settled(harness.order({ label, by: BY, wanted: 1 }));
		return draw.asked.at(-1)?.pictures;
	};
	const portrait = ready("putting-on-shoes.jpg");
	assert.deepEqual(await drawn("manger"), [portrait, ready("farm.jpg")]);
	assert.deepEqual(await drawn("plage"), [ready("farm.jpg")]);
	assert.deepEqual(await drawn("la ferme"), [ready("beach.jpg")]);
	const { style } = starterRecipe();
	addRecipe(db, { style: wordingOf(db, "fr", style) ?? assert.fail(), by: BY });
	assert.deepEqual(await drawn("boire"), [portrait, ready("farm.jpg")], "in French too");
	addRecipe(db, { style: `${style} In black and white.`, by: BY });
	assert.deepEqual(await drawn("dormir"), [portrait], "but not with a style of the family's own");
	assert.doesNotMatch(draw.asked.at(-1)?.prompt ?? "", /same book/);
});

test("a batch under way when the app's style changes is finished in the one it was asked for in", async () => {
	const [former = assert.fail()] = starterRecipe().formerStyles;
	const draw = images();
	const { db, harness } = bench({ images: draw.provider, limit: 0 });
	addRecipe(db, { style: former, by: BY });
	const id = harness.order({ label: "manger", by: BY, wanted: 1 });
	await harness.settled(id);
	assert.equal(batchOf(db, id)?.state, "paused");
	renewStyle(db);
	db.run("UPDATE batches SET state = 'running' WHERE id = :id", { id });
	const after = bench({ db, recipe: false, images: draw.provider });
	after.harness.resume();
	await after.harness.settled(id);
	assert.equal(batchOf(db, id)?.state, "done");
	const { style } = starterRecipe();
	assert.ok(draw.asked[0]?.prompt.includes(former) && !draw.asked[0].prompt.includes(style));
	await after.harness.settled(after.harness.retry(batchOf(db, id)?.conceptId ?? 0, BY));
	assert.ok(draw.asked[1]?.prompt.includes(style), "and the next one has the new style");
	assert.deepEqual(
		draw.asked.map(({ pictures }) => pictures.length),
		[1, 2],
	);
});

test("a place may be drawn alone in one idea and with the child in another, and each is held to its own rules", async () => {
	const [draw, look] = [images(), reviewer()];
	const { db, harness } = bench({
		images: draw.provider,
		reviewer: look.provider,
		writer: {
			...writer({ kind: "place", scene: "A bakery, and the child beside it with a loaf." }).provider,
			others: async (told, scenes) => {
				assert.deepEqual(told.kind, "place", "what the writer has just said of the concept");
				assert.deepEqual(scenes, [{ scene: "A bakery, and the child beside it with a loaf.", withCharacter: true }]);
				return { value: [{ scene: "A bakery, seen from the front.", withCharacter: false }] };
			},
		},
	});
	const id = harness.order({ label: "la boulangerie", by: BY });
	await harness.settled(id);
	const [beside, alone] = candidatesOf(db, id).map(({ prompt }) => prompt ?? "");
	assert.match(beside ?? "", /The place is the main subject/);
	assert.doesNotMatch(beside ?? "", /The child is the main subject/);
	assert.match(alone ?? "", /There is nobody in the picture/);
	assert.deepEqual(
		look.asked.map(({ kind, reference }) => [kind, reference !== undefined]),
		[
			["place", true],
			["place", false],
		],
	);
});

test("the writer is told the kind a person chose, and nothing when nobody did", async () => {
	const write = writer();
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	changeKind(db, keepConcept(db, { label: "le marché", kind: undefined, aliases: [] }, "fr").id, "place");
	await harness.settled(harness.order({ label: "le marché", by: BY }));
	await harness.settled(harness.order({ label: "sauter", by: BY }));
	assert.deepEqual(
		write.asked.map(({ label, kind }) => [label, kind]),
		[
			["le marché", "place"],
			["sauter", undefined],
		],
	);
});

test("another try brings ideas the concept has not had, and a picture a person describes is drawn once", async () => {
	const [draw, write] = [images(), writer()];
	const { db, harness } = bench({ images: draw.provider, writer: write.provider });
	await harness.settled(harness.order({ label: "manger", by: BY }));
	await harness.settled(harness.retry(1, BY));
	assert.equal(new Set(draw.asked.map(({ prompt }) => prompt)).size, 6);
	assert.equal(write.others[1]?.length, 3, "the writer is told what was had");
	const drawn = harness.imagine(1, BY, "The child eats a pear.");
	await harness.settled(drawn);
	assert.equal(draw.asked.length, 7);
	assert.equal(write.asked.at(-1)?.wish, "The child eats a pear.", "the writer makes a scene of it");
	assert.throws(() => harness.imagine(1, BY, "The child sits in the bath."), refusal("notDressed"));
	assert.equal(batchesOf(db, 1).length, 3);
	const alone = images();
	const { harness: without } = bench({ db, images: alone.provider, recipe: false });
	await without.settled(without.retry(1, BY));
	assert.match(alone.asked[0]?.prompt ?? "", /The child jumps, seen/, "without a writer, the last scene again");
	await without.settled(without.imagine(1, BY, "The child eats a pear."));
	assert.match(alone.asked[1]?.prompt ?? "", /Scene: The child eats a pear\./, "and what they describe, as it is");
	assert.equal(alone.asked.length, 2);
});

test("a detail is changed in the picture, each change on top of the last, and the checks are told of them all", async () => {
	const [draw, look] = [images(), reviewer()];
	const { db, harness } = bench({ images: draw.provider, reviewer: look.provider });
	const first = harness.order({ label: "manger", by: BY });
	await harness.settled(first);
	const change = async (from: number, typed: string) => {
		const id = harness.fix(from, BY, [], typed);
		await harness.settled(id);
		return candidatesOf(db, id)[0] ?? assert.fail();
	};
	const [start = assert.fail()] = candidatesOf(db, first);
	const bowl = await change(start.id, "le bol est vert");
	const both = await change(bowl.id, "ajoute une cuillère");
	const [, one, two] = draw.asked;
	assert.match(one?.prompt ?? "", /^Keep everything in the first picture identical, but: .*le bol est vert/);
	assert.match(two?.prompt ?? "", /^Keep everything in the first picture identical, but: .*ajoute une cuillère/);
	assert.deepEqual(two?.pictures[0]?.data, pictureOf(db, bowl.pictureId ?? 0)?.data, "from the picture just made");
	assert.match(look.asked.at(-1)?.scene ?? "", /le bol est vert.*ajoute une cuillère/s);
	assert.equal(both.state, "ready");
	assert.throws(() => harness.fix(both.id, BY, [], "l’enfant est tout nu"), refusal("notDressed"));
});

test("a change is drawn from a scene that says it already, so that a request never says its contrary", async () => {
	const [draw, look, write] = [images(), reviewer(), writer()];
	const { db, harness } = bench({ images: draw.provider, reviewer: look.provider, writer: write.provider });
	const first = harness.order({ label: "manger", by: BY });
	await harness.settled(first);
	const change = async (from: number, typed: string) => {
		const id = harness.fix(from, BY, [], typed);
		await harness.settled(id);
		assert.equal(batchOf(db, id)?.revised, 1);
		return candidatesOf(db, id)[0] ?? assert.fail();
	};
	const [start = assert.fail()] = candidatesOf(db, first);
	const bowl = await change(start.id, "le bol est vert");
	const both = await change(bowl.id, "ajoute une cuillère");
	const [one, two] = draw.asked.slice(-2).map(({ prompt }) => prompt);
	assert.match(one ?? "", /^In the first picture, change this, which the family asks for: "le bol est vert"/);
	assert.match(one ?? "", /Once it is changed, the picture shows this: As changed 1: /);
	assert.match(two ?? "", /ajoute une cuillère.*the picture shows this: As changed 2: As changed 1: /s);
	assert.doesNotMatch(two ?? "", /le bol est vert|Changed since/, "the scene says what came before");
	assert.deepEqual(
		write.revised.map(({ asked }) => asked),
		["le bol est vert", "ajoute une cuillère"],
	);
	assert.match(look.asked.at(-1)?.scene ?? "", /^As changed 2: As changed 1: /, "and the reviewer is told that scene");
	assert.doesNotMatch(look.asked.at(-1)?.scene ?? "", /Changed since/);
	assert.throws(() => harness.fix(both.id, BY, [], "l’enfant est tout nu"), refusal("notDressed"));
	await harness.settled(harness.fix(both.id, BY, ["hands"]));
	assert.equal(write.revised.length, 2, "what the app asks for by itself changes no scene");
	assert.match(draw.asked.at(-1)?.prompt ?? "", /^Keep everything in the first picture identical, but: the child has/);
});

test("a place that a writer adds to a scene without one is a place in the language of the family too", async () => {
	const write = writer();
	write.provider.revise = async () => ({
		value: { scene: "The child eats in {place}.", shown: "L’enfant mange dans {place}.", withCharacter: true },
	});
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	const first = harness.order({ label: "manger", by: BY, wanted: 1 });
	await harness.settled(first);
	const id = harness.fix(candidatesOf(db, first)[0]?.id ?? 0, BY, [], "il mange ailleurs");
	await harness.settled(id);
	const scene = sceneById(db, batchOf(db, id)?.sceneId ?? 0)?.text ?? assert.fail();
	assert.equal(scene, "The child eats in the place.");
	assert.equal(sceneRead(db, "fr", scene), "L’enfant mange dans le lieu.");
});

test("a change whose scene cannot be written again, or may not be drawn, is said after the scene there was", async () => {
	const scenes = [undefined, "The child is naked at the table."];
	for (const scene of scenes) {
		const [draw, write] = [images(), writer()];
		write.provider.revise = async () => {
			if (scene === undefined) {
				throw new ProviderFailed("writer.example", "unknown", "TimeoutError");
			}
			return { value: { scene, withCharacter: true } };
		};
		const { db, harness, logged } = bench({ images: draw.provider, writer: write.provider });
		const first = harness.order({ label: "manger", by: BY, wanted: 1 });
		await harness.settled(first);
		const id = harness.fix(candidatesOf(db, first)[0]?.id ?? 0, BY, [], "le bol est vert");
		await harness.settled(id);
		assert.deepEqual([batchOf(db, id)?.state, batchOf(db, id)?.revised], ["done", 0]);
		assert.match(draw.asked.at(-1)?.prompt ?? "", /^Keep everything in the first picture identical, but: .*le bol/);
		assert.equal(logged.length, 1);
	}
});

test("a scene written again that would lose something is left aside, and the change is said at each edit", async () => {
	const ball = "The child plays with a ball.";
	const cases = [
		{ typed: "le ballon est rouge", scene: ball, withCharacter: true, kept: /le ballon est rouge/ },
		{
			typed: "il est à la piscine",
			scene: "The child sits on the tiled edge, both feet in the clear blue water.",
			withCharacter: true,
			kept: /sun suit/,
		},
		{ typed: "il est loin", scene: "The child stands far away.", withCharacter: false, kept: /yellow t-shirt/ },
	];
	for (const { typed, scene, withCharacter, kept } of cases) {
		const [draw, write] = [images(), writer()];
		write.provider.revise = async () => ({ value: { scene, withCharacter } });
		const { db, harness } = bench({ images: draw.provider, writer: write.provider });
		const first = harness.order({ label: "jouer", by: BY, wanted: 1, scene: { text: ball, withCharacter: true } });
		await harness.settled(first);
		const change = harness.fix(candidatesOf(db, first)[0]?.id ?? 0, BY, [], typed);
		await harness.settled(change);
		assert.equal(batchOf(db, change)?.revised, 0, typed);
		assert.match(draw.asked.at(-1)?.prompt ?? "", kept);
		await harness.settled(harness.fix(candidatesOf(db, change)[0]?.id ?? 0, BY, ["hands"]));
		assert.match(draw.asked.at(-1)?.prompt ?? "", kept, "and at the next one");
	}
});

test("someone a change names comes into the scene, and a place keeps its own people", async () => {
	const [draw, look, write] = [images(), reviewer(), writer()];
	write.provider.revise = async () => ({
		value: { scene: "The child eats beside {adult}. A waiter brings the plates.", withCharacter: true },
	});
	const { db, harness } = bench({ images: draw.provider, reviewer: look.provider, writer: write.provider });
	const first = harness.order({ label: "manger", by: BY, wanted: 1 });
	await harness.settled(first);
	await harness.settled(harness.fix(candidatesOf(db, first)[0]?.id ?? 0, BY, [], "ajoute Tonton à côté"));
	assert.match(
		draw.asked.at(-1)?.prompt ?? "",
		/The child eats beside an adult \(un homme chauve/,
		"the one they named",
	);

	write.provider.revise = async () => ({
		value: { scene: "A station. Travellers walk along the platform.", withCharacter: false },
	});
	const station = harness.order({ label: "la gare", by: BY, scene: { text: "A station.", withCharacter: false } });
	await harness.settled(station);
	assert.match(draw.asked.at(-1)?.prompt ?? "", /There is nobody in the picture/);
	await harness.settled(harness.fix(candidatesOf(db, station)[0]?.id ?? 0, BY, [], "ajoute des gens au loin"));
	assert.doesNotMatch(draw.asked.at(-1)?.prompt ?? "", /There is nobody in the picture/);
	assert.match(draw.asked.at(-1)?.prompt ?? "", /Everyone in the picture is fully dressed/);
	assert.deepEqual([look.asked.at(-1)?.guard, look.asked.at(-1)?.clothes], [undefined, undefined]);
});

test("a change is held to the rules of what it makes of the scene, however long that is", async () => {
	const [draw, look] = [images(), reviewer()];
	const { db, harness } = bench({ images: draw.provider, reviewer: look.provider });
	const long = `The child plays on the floor. ${"The room is quiet and light. ".repeat(38)}`;
	const id = harness.order({ label: "jouer", by: BY, scene: { text: long, withCharacter: true } });
	await harness.settled(id);
	const [played = assert.fail()] = candidatesOf(db, id);
	const bath = `${"plus de jouets par terre, ".repeat(6)}le tout dans la baignoire`;
	assert.throws(() => harness.fix(played.id, BY, [], bath), refusal("notDressed"));

	const pool = harness.fix(played.id, BY, [], "mets tout ça à la piscine");
	await harness.settled(pool);
	assert.match(draw.asked.at(-1)?.prompt ?? "", /one-piece sun suit.*No other swimwear/s);
	assert.equal(look.asked.at(-1)?.guard, "swimwear");
	const [swum = assert.fail()] = candidatesOf(db, pool);
	assert.throws(() => harness.fix(swum.id, BY, [], "ajoute Bébé à côté"), refusal("notDressed"), "only the child");
});

test("a picture that is changed keeps everyone as they were drawn, and a name never leaves", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider });
	const id = harness.order({
		label: "jouer",
		by: BY,
		scene: { text: "The child plays with {adult_1}, in {their} {top}.", withCharacter: true },
	});
	await harness.settled(id);
	const recipe = currentRecipe(db) ?? assert.fail();
	const [, uncle = assert.fail()] = ADULTS;
	const adults = [
		{ ...uncle, name: "Oncle" },
		{ id: 3, name: "Nounou", description: "a woman, red hair" },
	];
	addRecipe(db, { ...recipe, character: { ...recipe.character, top: "red jumper", adults }, by: BY });
	const typed = "mamie donne la main à Nounou, près de tonton l’oncle";
	await harness.settled(harness.fix(candidatesOf(db, id)[0]?.id ?? 0, BY, [], typed));
	const prompt = draw.asked.at(-1)?.prompt ?? "";
	assert.match(prompt, /yellow t-shirt/);
	assert.match(prompt, /short white hair.* donne la main à \(a woman, red hair\)/);
	assert.doesNotMatch(prompt, /red jumper|mamie|nounou|tonton|oncle/i);
});

test("a wish is as long as it was typed, not as the descriptions its names stand for", async () => {
	const { harness } = bench({ images: images().provider });
	const typed = `Mamie et Tonton, puis Mamie et Tonton. ${"L’enfant saute. ".repeat(27)}`;
	assert.ok(typed.length < 600);
	await harness.settled(harness.order({ label: "sauter", by: BY, wish: typed }));
	assert.throws(() => harness.order({ label: "sauter", by: BY, wish: typed.repeat(2) }), refusal("askedTooLong"));
});

test("a place described with its bath stops a picture of the child there, and says that it is the place", async () => {
	const { db, harness } = bench({ images: images().provider });
	const id = changePlace(db, undefined, { name: "Salle de bain", description: "a blue room with a white bathtub" });
	const text = `The child brushes {their} teeth in {place_${id}}.`;
	const batch = harness.order({ label: "se brosser les dents", by: BY, scene: { text, withCharacter: true } });
	await harness.settled(batch);
	assert.deepEqual([batchOf(db, batch)?.state, batchOf(db, batch)?.problem], ["paused", "placeNotDressed"]);
	changePlace(db, id, { name: "Salle de bain", description: "a blue room with a white sink" });
	harness.goOn(batch);
	await harness.settled(batch);
	assert.equal(batchOf(db, batch)?.state, "done");
});

test("a description is checked by plain code even when the assistant gives no answer, and is never lost", async () => {
	class Down extends FakeAssistant {
		override advise = () => Promise.reject(new ProviderFailed("assistant.example", "unknown", "TimeoutError"));
	}
	const { harness, logged } = bench({ assistant: new Down() });
	const { remarks, advice } = await harness.check(
		{ subject: "adult", fields: { description: "une dame" }, others: [] },
		"fr",
	);
	assert.ok(remarks.length > 0);
	assert.deepEqual(advice, { fields: {}, problems: [] });
	assert.equal(logged.length, 1);
	assert.doesNotMatch(logged.join(), /une dame/, "what a family writes is in no log");
	await assert.rejects(
		bench().harness.advise({ mode: "complete", others: [], subject: "adult", fields: {} }, "fr"),
		refusal("noAssistant"),
	);
});

test("what the assistant suggests for a person is dropped when it is not one a child may be drawn in", async () => {
	class Beach extends FakeAssistant {
		override advise = async () => ({
			value: { fields: { top: "a bikini", bottom: "blue trousers" }, problems: [] },
			cost: 0,
		});
	}
	const { harness } = bench({ assistant: new Beach() });
	const { fields } = await harness.advise({ mode: "complete", others: [], subject: "child", fields: {} }, "en");
	assert.deepEqual(fields, { bottom: "blue trousers" });
});

test("what someone asks for aloud is read without the names of the family, and by plain code when nobody answers", async () => {
	const heard: string[] = [];
	class Ear extends FakeAssistant {
		override lines = async (said: string) => {
			heard.push(said);
			const scene = "{Adult_1} lit une histoire à {sibling_2}";
			return { value: [{ said: scene, label: "lire une histoire à {sibling_2}", scene }], cost: 0 };
		};
	}
	const SAID = "Alors, une carte où Mamie lit une histoire à bébé, et la boulangerie";
	const { harness } = bench({ assistant: new Ear() });
	const scene = "Mamie lit une histoire à Bébé";
	assert.deepEqual(await harness.read(SAID), [{ said: scene, label: "lire une histoire à Bébé", scene }]);
	assert.deepEqual(heard, ["Alors, une carte où {adult_1} lit une histoire à {sibling_2}, et la boulangerie"]);

	const plainly = (lines: readonly { label: string }[]) => lines.map(({ label }) => label);
	const down = new FakeAssistant();
	down.lines = () => Promise.reject(new ProviderFailed("assistant.example", "unknown", "TimeoutError"));
	const late = bench({ assistant: down });
	assert.deepEqual(plainly(await late.harness.read(SAID)), ["lire une histoire à bébé", "boulangerie"]);
	assert.doesNotMatch(late.logged.join(), /histoire|Mamie/, "what was said is in no log");
	const silent = new FakeAssistant();
	silent.lines = async () => ({ value: [], cost: 0 });
	assert.deepEqual(plainly(await bench({ assistant: silent }).harness.read("la boulangerie")), ["boulangerie"]);
	assert.deepEqual(plainly(await bench().harness.read("la boulangerie")), ["boulangerie"], "there is no assistant");
	const dear = Object.assign(new FakeAssistant(), { highest: 5 });
	assert.deepEqual(plainly(await bench({ assistant: dear }).harness.read("le bus")), ["bus"], "past the daily limit");
});

test("what cannot be drawn is told before it is sent, and nothing is written for it", () => {
	const { db, harness } = bench({ images: images().provider, writer: writer().provider });
	const why = (label: string, wish?: string) => harness.refusal({ label, wish })?.text;
	assert.equal(why("sauter"), undefined);
	assert.equal(why("sauter", "elle saute dans une flaque"), undefined);
	assert.equal(why("  "), "labelMissing");
	assert.equal(why("a".repeat(61)), "labelTooLong");
	assert.equal(why("se baigner", "elle est toute nue dans le bain"), "notDressed");
	assert.equal(bench().harness.refusal({ label: "sauter" })?.text, "noImages");
	assert.equal(bench({ images: images().provider }).harness.refusal({ label: "zébu" })?.text, "sceneNeeded");
	assert.deepEqual(toReview(db), []);
	assert.equal(db.get<{ count: number }>("SELECT count(*) AS count FROM concepts")?.count, 0);
});

test("another word of a card is judged as that card is: a child is no more drawn in the bath for it", () => {
	const { db, harness } = bench({ images: images().provider, writer: writer().provider });
	const { id: conceptId } = keepConcept(db, { label: "bain", kind: "place", aliases: ["faire trempette"] }, "fr");
	const why = (label: string) => harness.refusal({ label, conceptId, wish: "elle joue avec son canard" })?.text;
	assert.deepEqual([why("bain"), why("faire trempette")], ["notDressed", "notDressed"]);
});

test("fix sends one picture and an instruction the app wrote, and links the result to it", async () => {
	const [draw, look] = [images(), reviewer([checksBut("two_arms_two_hands")])];
	const { db, harness } = bench({ images: draw.provider, reviewer: look.provider });
	const first = harness.order({ label: "manger", by: BY });
	await harness.settled(first);
	const [good, bad] = candidatesOf(db, first);
	assert.throws(() => harness.fix(good?.id ?? 0, BY, []), refusal("nothingToFix"));
	const fixed = harness.fix(bad?.id ?? 0, BY, []);
	await harness.settled(fixed);
	const pictures = candidatesOf(db, fixed);
	assert.equal(pictures.length, 1);
	assert.equal(batchOf(db, fixed)?.parentId, bad?.id);
	const request = draw.asked[2];
	assert.match(
		request?.prompt ?? "",
		/^Keep everything in the first picture identical, but: the child has exactly two arms/,
	);
	assert.deepEqual(request?.pictures[0]?.data, pictureOf(db, bad?.pictureId ?? 0)?.data);
	assert.equal(request?.pictures.length, 2);
	await harness.settled(harness.fix(good?.id ?? 0, BY, ["text"]));
	assert.match(draw.asked[3]?.prompt ?? "", /but: every letter, number and word is gone\./);
});

test("a person approves a picture, in their name, and one the child knows is not replaced without asking", async () => {
	const { db, harness } = bench({ images: images().provider, writer: writer().provider });
	const id = harness.order({ label: "manger", by: BY });
	await harness.settled(id);
	assert.deepEqual(toReview(db), [{ id: 1, label: "manger", drawing: false }]);
	const [first, second] = candidatesOf(db, id).map((candidate) => candidate.id);
	approve(db, first ?? 0, { by: BY, replace: false }, "fr");
	const card = activeCard(db, 1);
	assert.deepEqual([card?.approvedBy, card?.candidateId, card?.recipeVersion], [BY, first, 1]);
	assert.deepEqual(toReview(db), [], "decided");
	assert.throws(() => approve(db, second ?? 0, { by: BY, replace: false }, "fr"), refusal("alreadyInBank"));
	assert.equal(activeCard(db, 1)?.candidateId, first);
});

test("a choice is taken back at once: the card goes, and the pictures wait again", async () => {
	const { db, harness } = bench({ images: images().provider, writer: writer().provider });
	const id = harness.order({ label: "manger", by: BY });
	await harness.settled(id);
	const [first] = candidatesOf(db, id);
	takeBack(db, approve(db, first?.id ?? 0, { by: BY, replace: false }, "fr").cardId, "fr");
	assert.deepEqual(activeCards(db), []);
	assert.equal(candidateOf(db, first?.id ?? 0)?.decision, null);
	assert.deepEqual(toReview(db), [{ id: 1, label: "manger", drawing: false }]);
	assert.equal(activeCard(db, 1)?.id, undefined);
	approve(db, first?.id ?? 0, { by: BY, replace: false }, "fr");
	assert.equal(activeCard(db, 1)?.candidateId, first?.id, "and can be chosen again");
});

test("pictures left aside wait for nobody, are never lost, and wait again when a person changes their mind", async () => {
	const { db, harness } = bench({ images: images().provider, writer: writer().provider });
	const id = harness.order({ label: "manger", by: BY });
	assert.deepEqual(toReview(db), [{ id: 1, label: "manger", drawing: true }]);
	assert.throws(() => leaveAside(db, 1), refusal("gone"), "nobody has seen them yet");
	await harness.settled(id);
	leaveAside(db, 1);
	assert.deepEqual(toReview(db), []);
	assert.deepEqual(
		pastPictures(db).map(({ outcome }) => outcome),
		["passed", "passed", "passed"],
	);
	await harness.settled(harness.retry(1, BY));
	assert.equal(openBatches(db, 1).length, 1, "a new try starts afresh");
	leaveAside(db, 1);
	takeUpAgain(db, 1);
	assert.deepEqual(toReview(db), [{ id: 1, label: "manger", drawing: false }]);
	assert.equal(openBatches(db, 1).length, 1, "only what was left aside last comes back");
});

test("a photo of a real place goes with the request, and is deleted once a picture is chosen or a day has passed", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider });
	const photos = () => db.all("SELECT id FROM photos").length;
	const id = harness.order({ label: "notre jardin", by: BY, photo: jpeg() });
	await harness.settled(id);
	assert.match(draw.asked[0]?.prompt ?? "", /The first picture is a photo of the real place or object/);
	assert.equal(draw.asked[0]?.pictures.length, 2);
	assert.deepEqual(draw.asked[0]?.pictures[1], ready("farm.jpg"));
	await harness.settled(harness.retry(1, BY));
	assert.equal(draw.asked.length, 2, "their own place is one idea");
	assert.equal(draw.asked[1]?.pictures.length, 2, "a retry still has it");
	assert.equal(photos(), 1);
	approve(db, candidatesOf(db, id)[0]?.id ?? 0, { by: BY, replace: false }, "fr");
	assert.equal(photos(), 0);
	await harness.settled(harness.order({ label: "notre école", by: BY, photo: jpeg() }));
	dropOldLoans(db);
	assert.equal(photos(), 1);
	dropOldLoans(db, Date.now() + 25 * 60 * 60 * 1000);
	assert.equal(photos(), 0);
});

test("a character of one's own gets a few proposals from its words and its drawing", async () => {
	const draw = images();
	const { db, harness } = bench({ images: draw.provider, recipe: false });
	assert.throws(() => harness.order({ label: "manger", by: BY }), refusal("noRecipe"));
	const character = {
		description: "a 5-year-old boy with short curly hair",
		pronoun: "he" as const,
		top: "green jumper",
		bottom: "grey trousers",
		shoes: "blue boots",
		pyjamas: "striped grey pyjamas",
		coat: "blue raincoat",
		hat: "blue cap",
		gloves: "blue gloves",
		swimsuit: "red" as const,
		adults: ADULTS,
		siblings: [],
	};
	harness.propose({ character, style: "Soft watercolour.", drawing: jpeg(), by: BY });
	await harness.idle();
	assert.equal(draw.asked.length, 3);
	assert.equal(draw.asked[0]?.pictures.length, 1, "nothing of the app's style beside another one");
	assert.match(draw.asked[0]?.prompt ?? "", /short curly hair, in a green jumper, grey trousers and blue boots/);
	assert.equal(states(candidatesOf(db, 1)), "ready ready ready");
	harness.propose({ character, style: starterRecipe().style, drawing: jpeg(), by: BY });
	await harness.idle();
	const { prompt, pictures } = draw.asked[3] ?? assert.fail();
	assert.match(prompt, /The first picture is a drawing of this character.*The last picture is another page/s);
	assert.equal(pictures.length, 2);
	assert.deepEqual(pictures[1], ready("farm.jpg"));
});

test("the adults of the family take turns, one whom the words name is there, and a chosen one stays for other ideas", async () => {
	const [draw, write] = [images(), writer({ scene: "The child walks and holds the hand of {adult}." })];
	const { db, harness } = bench({ images: draw.provider, writer: write.provider });
	const drawn = async (asked: { label: string; company?: Company }) =>
		(await drawOne({ db, harness }, asked)).prompt ?? "";
	const [first, second] = [await drawn({ label: "marcher" }), await drawn({ label: "se promener" })];
	assert.deepEqual(
		[/white hair/, /chauve/].map((looks) => looks.test(first) !== looks.test(second)),
		[true, true],
	);
	assert.match(first, /the same person in every picture/);
	for (const label of ["un câlin à tonton", "aller chez tonton"]) {
		assert.match(await drawn({ label }), /chauve/, label);
	}
	assert.match(await drawn({ label: "sortir", company: { adult: [1] } }), /white hair/);
	const retried = harness.retry(batchOf(db, 5)?.conceptId ?? 0, BY);
	await harness.settled(retried);
	assert.deepEqual(batchOf(db, retried)?.company, { adult: [1] });
	for (const { prompt } of candidatesOf(db, retried)) {
		assert.doesNotMatch(prompt ?? "", /chauve/);
	}
	assert.doesNotMatch(draw.asked.map(({ prompt }) => prompt).join(), /Mamie|Tonton/, "a name is never sent");
});

test("another child of the family is there when the words name them or a person chooses them, and never at the pool", async () => {
	const [draw, write] = [images(), writer({ scene: "The child plays on the floor beside {adult}." })];
	const { db, harness } = bench({ images: draw.provider, writer: write.provider });
	const drawn = async (label: string, company: Company = {}) =>
		(await drawOne({ db, harness }, { label, company })).prompt ?? "";
	const named = await drawn("jouer avec ton grand frère");
	assert.equal(write.asked[0]?.siblings, 1);
	assert.match(named, /Another child \(un garçon de 8 ans/, "added when the writer forgets them");
	assert.match(named, /not the one of the reference picture/);
	assert.doesNotMatch(await drawn("jouer"), /nother child/, "nobody asked for them");
	assert.match(await drawn("jouer", { sibling: [2] }), /Another child \(a baby/, "a scene for one is not used for two");
	assert.match(await drawn("manger", { sibling: [1] }), /Another child \(un garçon/, "nor the starter's");
	assert.doesNotMatch(await drawn("nager avec ton grand frère", { sibling: [1] }), /nother child/);
	assert.doesNotMatch(draw.asked.map(({ prompt }) => prompt).join(), /Grand frère|Bébé/);
});

test("a scene written again for a fault stays in its place, even when its writer leaves the place out", async () => {
	const place = { name: "salon", description: "a living room, with a yellow sofa" };
	const write = writer({ scene: "The child reads in {place}.", place });
	write.provider.tighten = async () => ({
		value: { scene: "The child holds one book.", shown: "L’enfant tient un livre." },
		cost: 0,
	});
	const look = reviewer([checksBut("two_arms_two_hands")]);
	const { db, harness } = bench({ images: images().provider, writer: write.provider, reviewer: look.provider });
	const id = harness.order({ label: "lire", by: BY, wanted: 1 });
	await harness.settled(id);
	const again = candidatesOf(db, id).find(({ round }) => round === 2) ?? assert.fail();
	assert.match(
		again.prompt ?? "",
		/The child holds one book\. The place is a living room, with a yellow sofa, wherever/,
	);
	assert.match(
		sceneRead(db, "fr", sceneById(db, again.sceneId ?? 0)?.text ?? ""),
		/^L’enfant tient un livre\. Le lieu/,
	);
});

test("a place is described once, and is the same in every scene that happens there", async () => {
	const [draw, write] = [images(), writer()];
	const forest = { name: "forêt", description: "a forest, with tall green trees and a wide brown path" };
	const answers: Partial<Written>[] = [
		{ kind: "place", withCharacter: false, scene: "{Place} fills the picture.", place: forest },
		{ scene: "The child walks in {place}.", place: { name: "La forêt", description: "a wood with a stream" } },
		{ scene: "The child slides in {place}.", place: { name: "parc", description: "" } },
		{ scene: "The child runs in {place}.", place: { name: "pré", description: "" } },
	];
	const { db, harness } = bench({
		images: draw.provider,
		writer: {
			...write.provider,
			write: async (...asked) => {
				const { value } = await write.provider.write(...asked);
				return { value: { ...value, ...answers.shift() } };
			},
		},
	});
	const drawn = async (label: string) => (await drawOne({ db, harness }, { label })).prompt ?? "";
	assert.match(await drawn("la forêt"), /Scene: A forest, with tall green trees and a wide brown path fills/);
	assert.match(await drawn("se balader en forêt"), /walks in a forest, with tall green trees and a wide brown path/);
	const names = write.asked.map(({ places = [] }) => places.map(({ name }) => name));
	assert.ok(!names[0]?.includes("forêt") && names[1]?.includes("forêt"), "the writer is told it from then on");
	assert.match(await drawn("glisser au parc"), /slides in a playground in a park/, "one of the starter's");
	assert.match(await drawn("courir dans le pré"), /runs in the place\./, "named, and never described");
	assert.deepEqual(
		places(db).map(({ name }) => name),
		["forêt", "parc"],
	);

	const [kept] = places(db);
	changePlace(db, kept?.id, { name: "Forêt", description: "une forêt de sapins" });
	const again = harness.order({ label: "se balader en forêt", by: BY, wanted: 1 });
	await harness.settled(again);
	assert.match(candidatesOf(db, again)[0]?.prompt ?? "", /une forêt de sapins/, "changed for the next pictures");
	assert.deepEqual(
		places(db).map(({ description }) => description),
		["une forêt de sapins", places(db)[1]?.description],
		"and no other place",
	);
	removePlace(db, kept?.id ?? 0);
	assert.ok(!places(db).some(({ name }) => name === "Forêt"));
	assert.equal(placed(db, `In {place_${kept?.id}}.`), "In une forêt de sapins.", "an old scene keeps it");
	assert.throws(() => changePlace(db, undefined, { name: "Forêt", description: " " }), refusal("placeMissing"));
});

const DAY_MS = 24 * 60 * 60 * 1000;

test("a try that stopped, or that gave no picture, waits for a person too, but not for ever", async () => {
	const down = images(0.01, () => {
		throw new ProviderFailed("test", "refused", "HTTP 400", 400);
	});
	const { db, harness } = bench({ images: down.provider });
	await harness.settled(harness.order({ label: "manger", by: BY }));
	assert.equal(states(candidatesOf(db, 1)), "failed");
	assert.deepEqual(toReview(db), [{ id: 1, label: "manger", drawing: false }]);
	assert.deepEqual(toReview(db, Date.now() + 8 * DAY_MS), [], "nobody can do more about it");
	const poor = bench({ images: images().provider, limit: 0.001 });
	await poor.harness.settled(poor.harness.order({ label: "manger", by: BY }));
	assert.equal(batchOf(poor.db, 1)?.state, "paused");
	assert.deepEqual(
		toReview(poor.db, Date.now() + 8 * DAY_MS),
		[{ id: 1, label: "manger", drawing: false }],
		"it can go on",
	);
});

test("a photo of a place already drawn with the child is drawn as that place, with nobody", async () => {
	const [draw, write] = [images(), writer()];
	const { db, harness } = bench({ images: draw.provider, writer: write.provider });
	await harness.settled(harness.order({ label: "sauter", by: BY }));
	const id = harness.order({ label: "sauter", by: BY, photo: jpeg() });
	await harness.settled(id);
	const [only, ...more] = candidatesOf(db, id);
	assert.equal(more.length, 0);
	assert.equal(scenesOf(db, 1).find((scene) => scene.id === only?.sceneId)?.withCharacter, false);
	assert.equal(write.asked.length, 2, "the photo has a scene of its own");
});

test("nothing is drawn from a photo that is gone, and what was under way is kept", async () => {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const draw = images(0.01, () => held);
	const look = reviewer([checksBut("no_text")]);
	const { db, harness } = bench({ images: draw.provider, reviewer: look.provider });
	const busy = harness.order({ label: "notre jardin", by: BY, photo: jpeg(), wanted: 1 });
	while (draw.asked.length === 0) {
		await new Promise((resolve) => setImmediate(resolve));
	}
	const others = ["un", "deux", "trois", "quatre"].map((label) => harness.order({ label, by: BY, photo: jpeg() }));
	while (draw.asked.length < 4) {
		await new Promise((resolve) => setImmediate(resolve));
	}
	dropOldLoans(db, Date.now() + DAY_MS + 1000);
	release();
	await harness.idle();
	assert.equal(draw.asked.length, 4, "neither the one that waited its turn nor a second drawing of the first");
	assert.equal(states(candidatesOf(db, busy)), "ready");
	const [last] = candidatesOf(db, others[3] ?? 0);
	assert.deepEqual([last?.state, last?.problem], ["failed", "problemLentGone"]);
	assert.equal(batchOf(db, others[3] ?? 0)?.state, "done");
});

const OWN = {
	description: "a 5-year-old boy with short curly hair",
	pronoun: "he" as const,
	top: "green jumper",
	bottom: "grey trousers",
	shoes: "blue boots",
	pyjamas: "striped grey pyjamas",
	coat: "blue raincoat",
	hat: "blue cap",
	gloves: "blue gloves",
	swimsuit: "red" as const,
	adults: ADULTS,
	siblings: [],
};

test("a character is chosen while the others are still drawn, and the drawing it came from is deleted", async () => {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const draw = images(0.01, (asked) => (asked === 1 ? undefined : held));
	const { db, harness } = bench({ images: draw.provider, recipe: false });
	harness.propose({ character: OWN, style: "Soft watercolour.", drawing: jpeg(), by: BY });
	while (!candidatesOf(db, 1).some(({ state }) => state === "ready")) {
		await new Promise((resolve) => setImmediate(resolve));
	}
	const drawings = () => db.all("SELECT id FROM pictures WHERE origin = 'drawing'").length;
	assert.equal(drawings(), 1);
	chooseProposal(db, 1, candidatesOf(db, 1).find(({ state }) => state === "ready")?.id ?? 0, BY);
	assert.equal(drawings(), 0);
	release();
	await harness.idle();
	assert.equal(batchOf(db, 1)?.state, "done");
	assert.equal(states(candidatesOf(db, 1)), "ready ready ready", "what was paid for is kept");
});

test("a drawing nobody decided about is deleted after a day", async () => {
	const { db, harness } = bench({ images: images().provider, recipe: false });
	harness.propose({ character: OWN, style: "Soft watercolour.", drawing: jpeg(), by: BY });
	await harness.idle();
	const drawings = () => db.all("SELECT id FROM pictures WHERE origin = 'drawing'").length;
	dropOldLoans(db);
	assert.equal(drawings(), 1);
	dropOldLoans(db, Date.now() + DAY_MS + 1000);
	assert.equal(drawings(), 0);
	assert.equal(states(candidatesOf(db, 1)), "ready ready ready", "the proposals stay");
});

test("the writer gives a word no other card has, and a kind nobody chose", async () => {
	const write = writer({ kind: "place", aliases: ["les tableaux", "au lit"] });
	const { db, harness } = bench({ images: images().provider, writer: write.provider });
	keepConcept(db, { label: "se coucher", kind: undefined, aliases: ["au lit"] }, "fr");
	await harness.settled(harness.order({ label: "se coucher", by: BY }));
	approve(db, candidatesOf(db, 1)[0]?.id ?? 0, { by: BY, replace: false }, "fr");
	const museum = harness.order({ label: "musée", by: BY });
	await harness.settled(museum);
	const concept = conceptOf(db, batchOf(db, museum)?.conceptId ?? 0);
	assert.deepEqual([concept?.aliases, concept?.kind], [["musée", "les tableaux"], "place"]);
	const { id: chosen } = keepConcept(db, { label: "courir", kind: undefined, aliases: [] }, "fr");
	changeKind(db, chosen, "action");
	await harness.settled(harness.order({ label: "courir", by: BY }));
	assert.equal(conceptOf(db, chosen)?.kind, "action", "what a person chose stays");
});

test("the cost shown at the start includes a second drawing of each idea, and no batch ever costs more", async () => {
	const all = Array(8).fill(checksBut("plausible"));
	const { harness, spending } = bench({
		images: images(0.01).provider,
		reviewer: reviewer(all).provider,
		writer: writer().provider,
	});
	// The writer is asked twice when nobody can read its answer.
	assert.ok(Math.abs(harness.highestCost(3) - (2 * 0.002 + 3 * (2 * 0.011 + 0.002))) < 1e-9);
	await harness.settled(harness.order({ label: "sauter", by: BY }));
	assert.ok(spending.today() <= harness.highestCost());
	assert.throws(() => harness.order({ label: "sauter", by: BY, wanted: 9 }), refusal("wrongCount"));
	assert.throws(() => bench().harness.order({ label: "sauter", by: BY }), refusal("noImages"));
});
