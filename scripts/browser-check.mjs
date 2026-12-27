// Uses the whole app in a real browser, as a family would on its first day, on the fakes: a character, a concept, a
// picture approved, then the live display hearing its phrase. It takes a picture of each page at desktop width and at
// 390 px, in screenshots/, and fails on an error in the page, a refused script or style, or a page wider than the
// screen. `npm run check:browser`, or with APP_URL to use an app that already runs, on an empty database.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "./browser.mjs";

const OUT = "screenshots";
const PORT = 8093;
const WIDTHS = { desktop: { width: 1280, height: 860 }, phone: { width: 390, height: 844 } };
const TABLET = { width: 1180, height: 820 };

mkdirSync(OUT, { recursive: true });
let url = process.env.APP_URL;
let stop = () => {};
if (url === undefined) {
	const dataDir = mkdtempSync(join(tmpdir(), "pipelette-browser-"));
	const env = { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(PORT), DATA_DIR: dataDir };
	const app = spawn(process.execPath, ["--import", "tsx", "src/server/index.ts"], { env, stdio: "inherit" });
	stop = async () => {
		const ended = new Promise((resolve) => app.once("exit", resolve));
		app.kill("SIGTERM");
		await ended;
		rmSync(dataDir, { recursive: true, force: true });
	};
	url = `http://127.0.0.1:${PORT}`;
}
for (let tries = 0; ; tries++) {
	const answer = await fetch(`${url}/healthz`).catch(() => undefined);
	if (answer?.ok) {
		break;
	}
	assert.ok(tries < 100, "the app did not start");
	await new Promise((resolve) => setTimeout(resolve, 200));
}

// A microphone that plays a tone, allowed without anyone to ask.
const browser = await launch(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]);
const problems = [];
const context = await browser.newContext({ baseURL: url, locale: "fr-FR", viewport: WIDTHS.desktop });
const page = await context.newPage();
page.setDefaultTimeout(15_000);
page.on("pageerror", (error) => problems.push(`${page.url()}: ${error.message}`));
page.on("console", (message) => {
	if (message.type() === "error") {
		problems.push(`${page.url()}: ${message.text()}`);
	}
});
page.on("dialog", (dialog) => dialog.accept());

/** A picture of the page as it is at each width, and whether it fits. */
async function shoot(name, widths = WIDTHS) {
	for (const [width, viewport] of Object.entries(widths)) {
		await page.setViewportSize(viewport);
		// The sidebar slides in or out when the width changes.
		await page.waitForFunction(() => !document.getAnimations().some((moving) => moving instanceof CSSTransition));
		const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
		if (over > 0) {
			problems.push(`${name} is ${over} px too wide at ${width}`);
		}
		// The window as tall as the page, for the sidebar to be too.
		const height = await page.evaluate(() => document.documentElement.scrollHeight);
		await page.setViewportSize({ ...viewport, height: Math.max(height, viewport.height) });
		await page.screenshot({ path: join(OUT, `${name}-${width}.png`) });
	}
	await page.setViewportSize(WIDTHS.desktop);
}
const button = (name) => page.getByRole("button", { name, exact: true });
/** Waits for every batch of the page to end. */
const drawn = () => page.waitForFunction(() => document.querySelector("#batches [aria-busy=true]") === null);

try {
	// The first start: the starter character, and two of its pictures.
	await page.goto("/");
	await page.waitForURL("**/studio/recipe");
	await page.getByLabel("Nom", { exact: true }).fill("Mamie");
	await page.getByLabel("Cheveux et vêtements").fill("une femme aux cheveux blancs courts, pull gris, pantalon noir");
	await button("Ajouter un adulte").click();
	await page.getByLabel("Nom", { exact: true }).last().fill("Tonton");
	await page.getByLabel("Cheveux et vêtements").last().fill("un homme chauve, pull marron, pantalon beige");
	await button("Ajouter un enfant").click();
	await page.getByLabel("Nom", { exact: true }).last().fill("Grand frère");
	await page.getByLabel("Cheveux et vêtements").last().fill("un garçon de 8 ans aux cheveux courts, pull bleu marine");
	await shoot("01-character");
	await button("Prendre ce personnage").click();
	await page.waitForURL("**/studio/starter");
	await shoot("02-starter");
	for (const label of ["dormir", "s'habiller", "se laver les mains"]) {
		await page.getByRole("checkbox", { name: label, exact: true }).uncheck();
	}
	await button("Ajouter les cochées à la banque").click();
	await page.waitForURL("**/studio");
	assert.equal(await page.locator("#cards a").count(), 2);

	// A concept typed, one click, and pictures to choose from.
	await page.getByRole("link", { name: "Nouvelle image" }).first().click();
	await page.waitForURL("**/studio/new");
	await page.getByLabel("Ce que tu dis à l’enfant").fill("sauter dans les flaques");
	await shoot("03-new");
	await page.getByText("Scène et mots").click();
	await page.getByText("Photo de ton lieu ou de ton objet").click();
	await page.locator("input[type=file]").setInputFiles("starter/pictures/sleeping.jpg");
	await page.locator(".file-pick img:not([hidden])").waitFor();
	await shoot("03-new-open");
	await button("Retirer l’image").click();
	assert.equal(await page.locator("input[type=file]").evaluate((input) => input.files.length), 0);
	await button("Générer").click();
	await page.waitForURL("**/studio/concepts/*");
	await drawn();
	const pictures = page.locator("[data-candidate]");
	assert.ok((await pictures.count()) >= 3);
	await shoot("04-review");
	await page.goto("/studio/review");
	await shoot("07-to-review");
	await page.getByRole("link", { name: "sauter dans les flaques" }).click();
	await page.waitForURL("**/studio/concepts/*");

	// Other ideas, Fix and an edited scene each make a new batch.
	const batches = page.locator("#batches > section");
	const more = async (act, count) => {
		await act();
		await page.waitForFunction((wanted) => document.querySelectorAll("#batches > section").length === wanted, count);
		await drawn();
	};
	await more(() => page.getByRole("button", { name: /^Autres idées/ }).click(), 2);
	await more(async () => {
		const first = pictures.first();
		await first.locator("[data-key=f]").click();
		await first.getByLabel("Mains ou bras").check();
		await shoot("04-review-fix");
		await first.getByRole("button", { name: /^Corriger, / }).click();
	}, 3);
	assert.match(await batches.first().innerText(), /Avant la correction/);
	await more(async () => {
		await pictures.first().getByRole("button", { name: "Changer la scène" }).click();
		const scene = page.getByLabel("Scène", { exact: true });
		assert.notEqual(await scene.inputValue(), "", "the panel opens on that picture's scene");
		await shoot("04-review-scene");
		await scene.fill(
			"L’enfant est debout à côté d’une flaque, vu de côté, en {haut} et {bas}, les deux pieds par terre, les deux bras le long du corps.",
		);
		await page.getByRole("button", { name: /^Générer avec cette scène/ }).click();
	}, 4);
	assert.equal(await batches.first().locator("[data-candidate]:visible").count(), 1, "a scene is drawn once");

	// The arrows go through every picture that shows, past those that the check set aside in a closed fold.
	const shown = page.locator("[data-candidate]:visible");
	for (let left = await shown.count(); left > 0; left--) {
		await page.keyboard.press("ArrowRight");
	}
	assert.ok(
		await shown.last().evaluate((last) => last === document.activeElement),
		"the arrows reach the last picture",
	);
	await page.evaluate(() => document.activeElement.blur());

	// Reject one with the keyboard, crop another and add it.
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("r");
	await shoot("04-review-reject");
	await page.keyboard.press("1");
	await page.locator("[data-decision=rejected]").waitFor();
	const chosen = page.locator("[data-candidate]:not([data-decision]):visible").first();
	await chosen.getByRole("button", { name: "Cadrer" }).click();
	await chosen.getByLabel("Taille").fill("0.8");
	await shoot("04-review-crop");
	await chosen.getByRole("button", { name: "Ajouter à la banque" }).click();
	await page.waitForURL("**/studio/cards/*");
	assert.match((await page.locator("#card-picture svg").getAttribute("viewBox")) ?? "", / 204\.8 204\.8$/);
	await page
		.getByLabel("Autres façons de le dire, une par ligne")
		.fill("saute dans les flaques\non saute dans la flaque");
	await button("Enregistrer").click();
	await page.locator("#saved").waitFor();
	await shoot("05-card");

	// A place, described once for every picture.
	await page.goto("/studio/recipe");
	await page.getByText("Lieux", { exact: true }).first().click();
	await button("Ajouter un lieu").click();
	await page.locator("[name=placeName]").last().fill("Jardin");
	await page.locator("[name=placeLooks]").last().fill("un petit jardin avec une clôture blanche et un pommier");
	await shoot("10-recipe-places");
	await button("Enregistrer les lieux").click();
	await page.waitForFunction(() => document.querySelector("[name=placeId]")?.value !== "");

	// The rest of the studio.
	await page.goto("/studio");
	await shoot("06-bank");
	await page.getByLabel("Chercher", { exact: true }).fill("flaque");
	await page.waitForFunction(() => document.querySelectorAll("#cards a").length === 1);
	for (const [path, name] of [
		["/studio/history", "17-history"],
		["/studio/history?outcome=rejected", "17-history-rejected"],
		["/studio/upload", "08-upload"],
		["/studio/print", "09-print"],
		["/studio/recipe", "10-recipe"],
		["/studio/settings", "11-settings"],
	]) {
		await page.goto(path);
		await shoot(name);
	}
	// On a phone, the menu opens over the page, and a link of it closes it.
	await page.setViewportSize(WIDTHS.phone);
	await button("Menu").click();
	await shoot("11-menu", { phone: WIDTHS.phone });
	await page.setViewportSize(WIDTHS.phone);
	await page.getByRole("link", { name: "Imprimer" }).click();
	await page.waitForURL("**/studio/print");
	await page.setViewportSize(WIDTHS.desktop);
	// An abstract word is not drawn: a sign is suggested, or a picture of one's own.
	await page.goto("/studio/new");
	await page.getByLabel("Ce que tu dis à l’enfant").fill("encore");
	await button("Générer").click();
	await page.waitForURL("**/studio/concepts/*");
	await page.getByText("C’est un mot abstrait").waitFor();
	assert.equal(await page.locator("[data-candidate]").count(), 0);
	await shoot("18-abstract");
	await page.getByRole("link", { name: "Importer une image" }).click();
	assert.equal(await page.getByLabel("Ce que tu dis à l’enfant").inputValue(), "encore");
	assert.equal(await page.getByLabel("Type").inputValue(), "core");
	await page.goto("/studio/upload");
	await page.getByLabel("Ce que tu dis à l’enfant").fill("dormir");
	await page.locator("input[type=file]").setInputFiles("starter/pictures/sleeping.jpg");
	await button("Ajouter à la banque").click();
	await page.waitForURL("**/studio/cards/*");
	await page.goto("/studio/print");
	for (const box of await page.locator("[name=card]").all()) {
		await box.check();
	}
	await button("Ouvrir la feuille").click();
	await page.locator(".paper-card figcaption", { hasText: "dormir" }).waitFor();
	assert.ok(await page.locator(".paper").evaluate((paper) => paper.checkVisibility({ opacityProperty: true })));
	await page.screenshot({ path: join(OUT, "12-sheet.png"), fullPage: true });
	assert.equal(Math.round((await page.locator(".paper-picture").first().boundingBox())?.width ?? 0), 302);
	await page.goto("/studio/settings");
	await page.getByLabel("Permettre l’écoute continue").check();
	await button("Enregistrer").click();
	await page.waitForLoadState("networkidle");

	// The live display: a phrase held, a quick button, a search, and continuous listening shown for what it is.
	await page.setViewportSize(TABLET);
	await page.addInitScript(() => {
		window.streams = [];
		const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
		navigator.mediaDevices.getUserMedia = async (wanted) => {
			const stream = await ask(wanted);
			window.streams.push(stream);
			return stream;
		};
	});
	const microphones = () =>
		page.evaluate(
			() =>
				window.streams.filter((stream) => stream.getTracks().some(({ readyState }) => readyState === "live")).length,
		);
	await page.goto("/live");
	await page.locator("#talk").waitFor();
	const talk = await page.locator("#talk").boundingBox();
	const hold = async () => {
		await page.mouse.move(talk.x + talk.width / 2, talk.y + talk.height / 2);
		await page.mouse.down();
		await page.waitForTimeout(1500);
		await page.mouse.up();
	};
	const live = { tablet: TABLET, phone: WIDTHS.phone };
	await shoot("13-live", live);
	await page.setViewportSize(TABLET);
	await hold();
	await page.locator(".live-card").waitFor();
	await shoot("14-live-card", live);
	await page.setViewportSize(TABLET);
	await page.locator("#stage").click();
	assert.equal(await page.locator(".live-card").count(), 0);
	await page.getByRole("button", { name: "dormir" }).click();
	assert.equal(await page.locator(".live-card figcaption").innerText(), "dormir");
	await button("Chercher").click();
	await page.getByLabel("Chercher une carte").fill("flaq");
	await page.locator("#results button").click();
	await page.locator(".live-card figcaption", { hasText: "sauter dans les flaques" }).waitFor();
	await shoot("15-live-search", live);
	await page.setViewportSize(TABLET);
	await button("Écoute continue").click();
	await page.waitForTimeout(500);
	assert.equal(await page.locator("#live").getAttribute("data-listening"), "true");
	await shoot("16-live-continuous", live);
	await page.setViewportSize(TABLET);
	assert.equal(await microphones(), 1);
	await button("Écoute continue").click();
	assert.equal(await microphones(), 0, "off once it stops listening");
	// A second finger on "listen" while the first one still holds the button, which a finger does not focus.
	const press = (type) =>
		page.locator("#talk").evaluate((held, type) => held.dispatchEvent(new KeyboardEvent(type, { key: " " })), type);
	await page.locator("body").evaluate(() => document.activeElement?.blur());
	await press("keydown");
	await page.waitForTimeout(500);
	await page.locator("#listen").evaluate((listen) => listen.click());
	await page.waitForTimeout(500);
	await press("keyup");
	assert.equal(await microphones(), 1, "one microphone, that of the listening");
	await page.locator("#listen").click();
	assert.equal(await microphones(), 0);
	// The recorder does not load, as when the network drops.
	await page.reload();
	await page.evaluate(() => {
		AudioWorklet.prototype.addModule = () => Promise.reject(new Error("not loaded"));
	});
	await hold();
	assert.deepEqual([await page.evaluate(() => window.streams.length), await microphones()], [1, 0]);
	assert.deepEqual(problems, []);
	console.log(`Every step passed. The pictures are in ${OUT}/.`);
} catch (error) {
	await page.screenshot({ path: join(OUT, "failed.png") }).catch(() => {});
	console.error(problems.join("\n"));
	throw error;
} finally {
	await browser.close();
	await stop();
}
