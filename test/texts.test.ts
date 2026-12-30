// What a person reads: the same in both languages, in the words any app has, and with each value in its place.
import "./instance.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { activeCards } from "../src/bank/bank.ts";
import { appDir } from "../src/config.ts";
import { type Text, t } from "../src/i18n.ts";
import { starterFamily } from "../src/recipe/recipes.ts";
import { LANGUAGES } from "../src/shared/language.ts";
import { HTML, start } from "./studio.ts";

/** Every text by its name, read where they are written: once for each language. */
const names = [
	...new Set(
		[...readFileSync(join(appDir, "src/i18n.ts"), "utf8").matchAll(/^\t(\w+):\s+["']/gm)].map(([, name]) => name),
	),
] as Text[];

test("a text says the same values in both languages", () => {
	assert.ok(names.length > 400);
	const valuesOf = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(([value]) => value).sort();
	for (const name of names) {
		assert.deepEqual(valuesOf(t("en", name)), valuesOf(t("fr", name)), name);
	}
});

test("a French line never breaks before a sign, inside quotation marks, or inside an order", () => {
	for (const name of names) {
		assert.doesNotMatch(t("fr", name), / [:;?!»%]|« |[a-zé]-(la|le|les)\b/, name);
	}
	assert.match(t("fr", "micDenied"), /Autorise-\u2060le dans/);
});

test("a label is a name, never a question: only what cannot be undone is asked", () => {
	const asks = names.filter((name) => LANGUAGES.some((language) => t(language, name).includes("?")));
	assert.deepEqual(asks, ["personRemoveTitle"]);
});

test("an example in a field is what one would write there, with nothing before it to say so", () => {
	const examples = names.filter((name) => /Example(She|He|They)?$/.test(name) && name !== "speakExample");
	assert.ok(examples.length > 8);
	for (const name of examples) {
		for (const language of LANGUAGES) {
			assert.match(t(language, name), /^(?!e\.g\.|ex\b)\p{Ll}.*…$/u, name);
		}
	}
});

test("no page leaves a value out of what it says", async () => {
	const { app, post, make, db } = start({ adults: starterFamily("en") });
	await post("/studio/starter", { label: ["dormir", "boire"] });
	const { path } = await make("jouer");
	const pages = [
		...["/studio", "/studio?q=zzz", "/studio?select=1", "/studio?show=ready", "/studio?show=outdated", "/studio/new"],
		...["/studio/print", `/studio/print/sheet?card=${activeCards(db)[0]?.id}`],
		...[path, `/studio/cards/${activeCards(db)[0]?.id}`, "/studio/history", "/studio/history/1", "/studio/settings"],
		...["/studio/family", "/studio/family/child", "/studio/family/adults/1", "/studio/places", "/studio/places/new"],
		...["/studio/start?step=pictures", "/studio/start?step=done", "/live", "/live/search?q=zzz", "/nowhere"],
	];
	for (const language of LANGUAGES) {
		for (const page of pages) {
			const answer = await app.request(page, { headers: { ...HTML, "accept-language": language } });
			// What a script fills in waits in a template or in a `data-` of its own, which nobody reads.
			const read = (await answer.text()).replaceAll(/<template>.*?<\/template>| data-[\w-]+="[^"]*"/gs, "");
			assert.ok(read.length > 0, page);
			assert.doesNotMatch(read, /\{\w+\}/, `${page} in ${language}`);
		}
	}
});

test("what costs money says how much before the click, and what does not says that it is free", async () => {
	const { get, post, harness, db } = start({ adults: starterFamily("en") });
	const free = (await get("/studio/start?step=pictures")).text;
	assert.match(free, /Ready pictures.*Free/s);
	assert.doesNotMatch(free, /per card/);
	Object.assign(harness.images ?? assert.fail(), { highest: 0.05 });
	assert.match((await get("/studio/start?step=pictures")).text, /Free.*\$0\.15 per card/s, "three pictures of each");
	assert.match((await get("/studio")).text, /then deleted from the app\. Estimated cost: \$0\.05/);
	await post("/studio/starter", { label: ["lire une histoire", "faire un câlin"] });
	const looks = "a woman with long grey hair, blue dress, black tights, black shoes";
	for (const id of [1, 2]) {
		await post(`/studio/family/adults/${id}`, { name: "Mamie", description: looks, checked: "1" });
	}
	assert.equal(activeCards(db).length, 2);
	assert.match((await get("/studio?show=outdated")).text, /Update 2 cards.*Estimated cost: \$0\.10/s);
});
