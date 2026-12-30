// Uses the whole app in a real browser, as a family would on its first day, on the fakes: the first steps, a picture
// asked for, changed and kept, a family that changes, then the live display hearing its phrase. It takes a picture
// of each page at desktop width and at 390 px, in screenshots/, and fails on an error in the page, a refused script or
// style, a page wider than the screen, or a button or an example cut off. `npm run check:browser`, or with APP_URL to use
// an app that already runs, on an empty database.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
page.setDefaultTimeout(10_000);
page.on("pageerror", (error) => problems.push(`${page.url()}: ${error.message}`));
/** The server is asked for what it refuses, which the browser logs as an error. */
let refusing = false;
/** A list that gives way to a newer one is not an error, though htmx logs it as two. */
const givesWay = /^htmx:(afterRequest|sendAbort)/;
page.on("console", (message) => {
	const text = message.text();
	if (message.type() === "error" && !givesWay.test(text) && !(refusing && text.includes("422"))) {
		problems.push(`${page.url()}: ${text}`);
	}
});
page.on("dialog", (dialog) => dialog.accept());

/**
 * What an iPhone finds stuck at the top of the page, looked for as WebKit does: its colour goes on under the clock. Where
 * there is nothing, or something one sees through, it blurs the top of the page, which no other browser shows.
 */
const stuckAtTheTop = () =>
	page.evaluate(() => {
		const strip = document.querySelector(".top-edge");
		// WebKit finds what no finger can touch, and no family has the notice of the made-up providers.
		const notice = document.querySelector(".demo");
		strip.style.pointerEvents = "auto";
		notice?.setAttribute("hidden", "");
		const lineage = [];
		for (let one = document.elementFromPoint(innerWidth / 2, 4); one !== null; one = one.parentElement) {
			lineage.push(one);
		}
		const stuck = lineage.find((one) => {
			const { width, height } = one.getBoundingClientRect();
			return /fixed|sticky/.test(getComputedStyle(one).position) && width >= innerWidth * 0.9 && height > 10;
		});
		// Round a dialog there is its backdrop, which WebKit counts too.
		const colour = lineage[0].matches("dialog")
			? getComputedStyle(lineage[0], "::backdrop").backgroundColor
			: stuck && getComputedStyle(stuck).backgroundColor;
		strip.style.pointerEvents = "";
		notice?.removeAttribute("hidden");
		return colour;
	});

/** A picture of the page as it is at each width, and whether it fits. */
async function shoot(name, widths = WIDTHS) {
	for (const [width, viewport] of Object.entries(widths)) {
		await page.setViewportSize(viewport);
		// What slides or fades has arrived, but for what follows a voice.
		await page.waitForFunction(() => {
			const follows = ({ effect }) => effect.target.closest(".bars, [data-speak]") !== null;
			return !document.getAnimations().some((moving) => moving instanceof CSSTransition && !follows(moving));
		});
		const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
		if (over > 0) {
			problems.push(`${name} is ${over} px too wide at ${width}`);
		}
		const top = await stuckAtTheTop();
		if (top === undefined || top === "rgba(0, 0, 0, 0)") {
			problems.push(`${name} has nothing stuck at the top at ${width}: an iPhone blurs it`);
		}
		// A button is cut off when its words are wider than it, or when it is wider than what it stands in.
		const cut = await page.evaluate(() =>
			[...document.querySelectorAll("button, a.btn")]
				.filter((one) => {
					let around = one.parentElement;
					while (getComputedStyle(around).display === "contents") {
						around = around.parentElement;
					}
					const { paddingRight, overflowX } = getComputedStyle(around);
					const end = around.getBoundingClientRect().right - Number.parseFloat(paddingRight);
					// What slides sideways goes on under the edge.
					const placed = getComputedStyle(one).position !== "absolute" && overflowX !== "auto";
					const out = placed && one.getBoundingClientRect().right > end + 1;
					return one.checkVisibility() && (one.scrollWidth > one.clientWidth + 1 || out);
				})
				.map((one) => one.textContent),
		);
		if (cut.length > 0) {
			problems.push(`${name} cuts “${cut[0]}” at ${width}`);
		}
		// Some versions of Safari give an empty field its least height, where this browser makes room for its example.
		const short = await page.evaluate(() =>
			[...document.querySelectorAll("textarea:placeholder-shown")]
				.filter(
					(one) => one.checkVisibility() && one.offsetHeight > Number.parseFloat(getComputedStyle(one).minHeight) + 1,
				)
				.map((one) => one.placeholder),
		);
		if (short.length > 0) {
			problems.push(`${name} cuts the example “${short[0]}” at ${width}`);
		}
		// The window as tall as the page: what stays at the bottom of the screen hides nothing of it.
		const height = await page.evaluate(() => document.documentElement.scrollHeight);
		await page.setViewportSize({ ...viewport, height: Math.max(height, viewport.height) });
		// A picture is fetched only as one comes to it: further down in a dialog, it is not there yet.
		await page.waitForFunction(async () => {
			const isInSight = (one) => one.checkVisibility() && one.getBoundingClientRect().top < innerHeight;
			const seen = [...document.images].filter(isInSight);
			await Promise.all(seen.map((one) => one.decode().catch(() => {})));
			return seen.every((one) => one.naturalWidth > 0);
		});
		await page.screenshot({ path: join(OUT, `${name}-${width}.png`) });
	}
	await page.setViewportSize(WIDTHS.desktop);
}
/** The bank is open, at one of its parts, or with one thing of it. */
const bankAt = (show) =>
	page.waitForURL(({ pathname, searchParams }) => pathname === "/studio" && searchParams.get("show") === show);
const button = (name) => page.getByRole("button", { name, exact: true });
const link = (name) => page.getByRole("link", { name, exact: true });
/** Waits for every picture that was asked for on this page to be there, and for htmx to have settled it. */
const drawn = () =>
	page.waitForFunction(
		() => document.querySelector("#ideas [aria-busy=true], .htmx-added, .htmx-settling, .htmx-request") === null,
	);
/** Answers what the page asks for as a slow line does: one goes on meanwhile. */
const slow = async (route) => {
	await new Promise((resolve) => setTimeout(resolve, 300));
	await route.continue();
};
/** What the studio said last, over the page. */
const told = (text) => page.locator("#told", { hasText: text }).waitFor();
const open = page.locator("dialog[open]");

/** The first steps, before which there is no studio. */
async function firstSteps() {
	await page.goto("/");
	await page.waitForURL("**/studio/start");
	await page.goto("/studio/new");
	assert.match(page.url(), /\/studio\/start$/, "nothing else opens before");
	await shoot("01-start-child");

	// A child of one's own: the assistant writes what is missing, and what is wrong is said once.
	await link("Créer un personnage").click();
	await page.waitForURL("**/studio/start/child");
	await page.getByLabel("Description rapide").fill("un garçon de 5 ans, il adore le rouge");
	await button("Compléter le formulaire").click();
	await page.waitForFunction(() => document.querySelector("[name=top]")?.value !== "");
	await page.getByLabel("Haut", { exact: true }).fill("pull bleu");
	await page.getByLabel("Bas", { exact: true }).fill("pantalon bleu");
	await button("Créer 3 portraits").click();
	await page.locator("[data-check]:not(:empty)").waitFor();
	await shoot("02-start-own-child");
	await page.goto("/studio/start");
	await button("Choisir ce personnage").click();

	// The family: someone removed comes back, and nothing is lost.
	await page.waitForURL("**/studio/start?step=family");
	const people = page.locator("[data-person]");
	const first = people.first().getByLabel("Nom");
	const name = await first.inputValue();
	await people.first().getByRole("button", { name: "Retirer" }).click();
	await people.first().getByRole("button", { name: "Annuler" }).click();
	assert.equal(await first.inputValue(), name);
	await button("Ajouter un autre enfant").click();
	await people.last().getByLabel("Nom").fill("Grand frère");
	await people.last().getByLabel("Apparence").fill("un garçon");
	await button("Continuer").click();
	await page.locator("[data-check]:not(:empty)").waitFor();
	await shoot("03-start-family");
	await people
		.last()
		.getByLabel("Apparence")
		.fill("un garçon de 8 ans aux cheveux roux courts, pull vert uni, jean bleu, baskets blanches");
	await button("Continuer").click();
	if (
		!(await page.waitForURL("**/studio/start?step=pictures", { timeout: 1500 }).then(
			() => true,
			() => false,
		))
	) {
		await button("Continuer").click();
	}
	await page.waitForURL("**/studio/start?step=pictures");
	await shoot("04-start-pictures");
	await page.locator(".send-ticked button").click();
	await page.waitForURL("**/studio/start?step=done");
	await shoot("05-start-done");
}

const adding = page.locator("#add");
const rows = adding.locator(".want-rows > li");
/** Types `text` in the dialog that adds cards, and waits for the list it makes. */
async function want(text, count) {
	await adding.getByLabel("Mots ou descriptions").fill(text);
	await adding.locator(`.wanted[data-text="${text}"][data-rows="${count}"]`).waitFor();
}
/** Has a card drawn for each of `words`, from the bank. */
async function order(...words) {
	await page.goto("/studio");
	await link("Ajouter des cartes").click();
	await want(words.join(", "), words.length);
	await adding.locator("[data-send]").click();
	await told("en cours");
}

/** Cards asked for in one go: typed, looked over and corrected, then the same aloud. */
async function severalCards(word) {
	await page.goto("/studio");
	await link("Ajouter des cartes").click();
	await want(`dormir, ${word}, elle fait du toboggan au parc`, 3);
	assert.deepEqual(await rows.evaluateAll((all) => all.map((one) => one.dataset.fate)), ["there", "drawn", "drawn"]);
	// Who is in the pictures of a card, several at once, and where: the list keeps it as it changes.
	const drawnCard = rows.nth(1);
	for (const name of ["Maman", "Grand frère"]) {
		await drawnCard.locator("label.chip", { hasText: name }).click();
	}
	await drawnCard.getByLabel("Lieu").selectOption({ index: 1 });
	await shoot("06-add");
	const company = () => drawnCard.locator("input[type=checkbox]:checked").count();
	// Another word is typed at the end, and a card is corrected: the list keeps both.
	const field = adding.getByLabel("Mots ou descriptions");
	await field.press("End");
	await field.pressSequentially(", le cirque");
	await rows.nth(3).waitFor();
	assert.ok(await field.evaluate((one) => one === document.activeElement), "one goes on typing as the list changes");
	assert.equal(await company(), 2);
	assert.notEqual(await drawnCard.getByLabel("Lieu").inputValue(), "");
	const toboggan = rows.nth(2).getByLabel("Nom de la carte");
	assert.equal(await toboggan.inputValue(), "faire du toboggan");
	await toboggan.fill("glisser sur le toboggan");
	const corrected = page.waitForResponse("**/studio/new/read");
	await toboggan.press("Enter");
	await corrected;
	assert.equal(await open.count(), 1, "a word one corrects does not send the list");
	// A press takes a while, and ends the word one corrects: the button is still there for the click.
	await toboggan.fill("glisser au parc");
	for (const left of ["Retirer « cirque »", "Retirer « glisser au parc »", "Retirer « dormir »"]) {
		await adding.getByRole("button", { name: left }).click({ delay: 200 });
		await adding.getByRole("button", { name: left }).waitFor({ state: "detached" });
	}
	assert.equal(await field.inputValue(), word);

	// One leaves, and finds what one had written.
	await adding.getByRole("button", { name: "Fermer" }).click();
	await link("Ajouter des cartes").click();
	assert.equal(await field.inputValue(), word);
	await adding.getByRole("button", { name: "Créer la carte" }).click();
	await told("en cours");
}

/** What one says aloud makes the same list. The microphone is open only while it says so, and Escape closes only that. */
async function aloud() {
	await page.setViewportSize(WIDTHS.phone);
	await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Ajouter" }).click();
	await shoot("36-add-empty", { phone: WIDTHS.phone });
	await page.setViewportSize(WIDTHS.phone);
	const listening = adding.locator('form[data-ear="listening"]');
	const talk = (name) => adding.getByRole("button", { name }).filter({ visible: true });
	await talk("Dicter").click();
	await listening.waitFor();
	await page.keyboard.press("Escape");
	await listening.waitFor({ state: "detached" });
	assert.equal(await open.count(), 1);
	await talk("Dicter").click();
	await listening.waitFor();
	await page.waitForTimeout(800);
	await shoot("37-listening");
	await page.setViewportSize(WIDTHS.phone);
	await talk("Terminer").click();
	await adding.getByRole("heading", { name: "3 cartes" }).waitFor();
	await shoot("38-understood");
	await page.setViewportSize(WIDTHS.phone);
	assert.ok(await adding.locator("[data-send]").isVisible());
	await adding.getByRole("button", { name: "Retour" }).click();
	await page.setViewportSize(WIDTHS.desktop);
}

/** Opens the page where one chooses among the pictures of `word`, from the bank, once they are there. */
async function choose(word) {
	await bankAt("waiting");
	await page.locator("#waiting a[data-waits=ready]", { hasText: word }).click();
	await page.waitForURL("**/studio/concepts/*");
	await drawn();
}

/** One word after another: typed, drawn, changed, described, kept, taken back, then cropped on its card. */
async function pictures() {
	const word = "sauter dans les flaques";
	await severalCards(word);
	await aloud();
	await choose(word);
	const ideas = page.locator(".idea");
	const keep = page.getByRole("button", { name: "Choisir cette image" });
	assert.deepEqual([await ideas.count(), await keep.count()], [3, 3]);
	await shoot("07-choose");
	await onePictureAtATime();

	// What is asked for leads back to where the pictures wait once they are there.
	await button("Modifier un détail").first().click();
	await open.getByLabel("Détail à modifier").fill("les bottes sont vertes");
	await shoot("08-change");
	await open.getByRole("button", { name: "Modifier l’image" }).click();
	await told("en cours");
	await choose(word);
	await page.getByText("Modification : « les bottes sont vertes »").waitFor();
	assert.equal(await ideas.count(), 4, "those from before are still there");
	await button("Décrire une image").click();
	await open.locator("label.chip", { hasText: "Maman" }).click();
	await shoot("09-describe");
	// It can be said too, and is then read over, and changed. Held as on the live display, the key ends it as one lets go.
	await open.getByRole("button", { name: "Dicter" }).hover();
	await page.mouse.down();
	await open.locator('[data-ear="listening"]').waitFor();
	await page.waitForTimeout(1500);
	await page.mouse.up();
	await page.waitForFunction(() => document.querySelector("dialog[open] textarea").value !== "");
	// What is refused says why in the dialog, over which nothing shows, until one changes it.
	const problem = open.locator(".dialog-problem");
	refusing = true;
	await open.locator("textarea").fill("elle est toute nue");
	await open.getByRole("button", { name: "Créer l’image" }).click();
	await problem.waitFor();
	await shoot("39-refused");
	refusing = false;
	await open.locator("textarea").fill("Vu de dos, avec Papa et Grand frère, sous la pluie");
	assert.equal(await problem.count(), 0);
	await open.getByRole("button", { name: "Créer l’image" }).click();
	await choose(word);
	await page.setViewportSize(WIDTHS.phone);
	const widths = await ideas.evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().width)));
	assert.equal(new Set(widths).size, 1, "each is as large as the others, however many there are");
	await shoot("10-choose-again");
	await button("Créer 3 nouvelles images").click();
	await choose(word);
	assert.equal(await ideas.count(), 8);

	// One click keeps one, and another takes that back.
	await keep.nth(1).click();
	await page.waitForURL("**/studio");
	await told("ajoutée");
	await button("Annuler").click();
	await page.waitForURL("**/studio/concepts/*");
	await keep.nth(1).click();
	await page.waitForURL("**/studio");
	await page.locator("#cards a", { hasText: word }).click();
	await crop();

	// Its card, beside the bank: each word is kept as it is added.
	for (const added of ["saute dans les flaques", "une flaque"]) {
		await page.getByLabel("Mots-clés").fill(added);
		const kept = page.waitForResponse("**/words");
		await page.keyboard.press("Enter");
		assert.ok((await kept).ok());
	}
	await page.reload();
	assert.match((await page.locator(".word-chip").allTextContents()).join(), /saute dans les flaques.*une flaque/s);
	await shoot("13-card");

	// Another picture of a word the child knows is compared with it, and changes nothing until a person says so.
	await button("Créer 3 nouvelles images").click();
	await choose(word);
	await page.getByRole("heading", { name: "Image actuelle" }).waitFor();
	await shoot("12-compare");
	// The card stays as it is in one click, once nothing more is on its way.
	const stay = page.getByRole("button", { name: /^(Garder|Conserver)/ }).filter({ visible: true });
	const asks = (isAsking) => page.locator("#poll").evaluate((poll, on) => poll.toggleAttribute("hx-get", on), isAsking);
	for (const viewport of Object.values(WIDTHS)) {
		await page.setViewportSize(viewport);
		assert.equal(await stay.count(), 1);
		await asks(true);
		assert.equal(await stay.count(), 0);
		await asks(false);
	}
	await page.setViewportSize(WIDTHS.desktop);
	await page.goto("/studio?show=waiting");
	await shoot("14-to-choose");
	await dialogStays();
	await lookAround();
}

/** On a phone, one picture is in sight at a time, and the button at the bottom is the one that keeps it. */
async function onePictureAtATime() {
	await page.setViewportSize(WIDTHS.phone);
	const ideas = page.locator(".idea");
	const keep = page.getByRole("button", { name: "Choisir cette image" });
	/** Waits for the picture at `place` to be the one in sight, against the side of the screen. */
	const seen = (place) =>
		page.waitForFunction((place) => {
			const idea = document.querySelectorAll(".idea")[place];
			const thumb = document.querySelector("[data-see][aria-current=true]");
			const there = Math.abs(idea.getBoundingClientRect().left - 16) < 2;
			return there && idea.hasAttribute("data-seen") && thumb.dataset.see === idea.id;
		}, place);
	await seen(0);
	assert.equal(await keep.filter({ visible: true }).count(), 1);
	await page.locator("[data-see]").nth(1).click();
	await seen(1);
	assert.equal(await keep.filter({ visible: true }).count(), 1);
	// What changes a picture is the foot of its frame, and slides with it.
	const [frame, foot] = await Promise.all(
		[".idea-picture", ".idea-change"].map((part) => ideas.nth(1).locator(part).boundingBox()),
	);
	assert.deepEqual([foot.x, foot.width], [frame.x, frame.width]);
	assert.ok(Math.abs(frame.y + frame.height - foot.y) < 1);
	await page.screenshot({ path: join(OUT, "11-choose-second-phone.png") });
	await page.setViewportSize(WIDTHS.desktop);
}

/** The square a card keeps of its picture: with the mouse, two fingers and the keyboard. */
async function crop() {
	await button("Recadrer").click();
	const stage = open.locator(".cropper-stage");
	const frame = () => stage.getAttribute("viewBox");
	const seen = [await frame()];
	const changes = async (what, act) => {
		await act();
		await page.waitForTimeout(100);
		assert.notEqual(await frame(), seen.at(-1), what);
		seen.push(await frame());
	};
	const box = await stage.boundingBox();
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(x, y);
	await changes("the wheel zooms", () => page.mouse.wheel(0, -200));
	await changes("a drag moves", async () => {
		await page.mouse.down();
		await page.mouse.move(x + 60, y + 40, { steps: 4 });
		await page.mouse.up();
	});
	const fingers = await context.newCDPSession(page);
	const touch = (type, apart) =>
		fingers.send("Input.dispatchTouchEvent", {
			type,
			touchPoints: apart === 0 ? [] : [-apart, apart].map((dx, id) => ({ x: x + dx, y, id })),
		});
	await changes("two fingers zoom", async () => {
		await touch("touchStart", 80);
		for (const apart of [70, 60, 50, 40]) {
			await touch("touchMove", apart);
		}
		await touch("touchEnd", 0);
	});
	await stage.focus();
	await changes("so does a key", () => page.keyboard.press("+"));
	await shoot("24-crop");
	const kept = page.waitForResponse("**/crop");
	await open.getByRole("button", { name: "Appliquer" }).click();
	assert.ok((await kept).ok());
	await open.waitFor({ state: "detached" });
}

/** A page that goes on asking for itself, as it does while a picture is drawn, leaves an open dialog where it is. */
async function dialogStays() {
	await order("faire une cabane");
	await choose("faire une cabane");
	const path = new URL(page.url()).pathname;
	await page.route(`**${path}`, async (route) => {
		const response = await route.fetch();
		const asks = `<div hx-get="${path}/changes?seen=" hx-trigger="every 200ms" hx-swap="none"></div></main>`;
		await route.fulfill({ response, body: (await response.text()).replace("</main>", asks) });
	});
	await page.reload();
	await button("Modifier un détail").first().click();
	const title = page.locator("dialog[open] h2");
	await title.waitFor();
	await page.waitForTimeout(500);
	assert.ok(await title.isVisible(), "a page that changes closes no dialog");
	const answer = page.waitForResponse("**/changes?*");
	await page.keyboard.press("Escape");
	await answer;
	await page.unrouteAll({ behavior: "ignoreErrors" });
}

/** From a word that waits to the next, then back to them all, without deciding on any. */
async function lookAround() {
	const title = page.getByRole("heading", { level: 1 });
	const word = await title.textContent();
	await page.getByText("1 sur 2", { exact: true }).waitFor();
	await link("Carte suivante").click();
	await page.getByText("2 sur 2", { exact: true }).waitFor();
	assert.notEqual(await title.textContent(), word);
	await shoot("42-choose-next");
	await link("À valider").click();
	await bankAt("waiting");
	assert.equal(await page.locator("#waiting a[data-waits]").count(), 2);
}

/** The bank: a card opens beside the others and leaves them in place, and one click takes back what was done. */
async function bank() {
	await page.goto("/studio");
	await shoot("20-bank");
	const panel = page.locator("#panel");
	const tile = page.locator("#cards a[href^='/studio/cards/']").nth(12);
	await tile.scrollIntoViewIfNeeded();
	const word = await tile.locator(".tile-word").innerText();
	const top = async () => (await tile.boundingBox()).y;
	const before = await top();
	await tile.click();
	await panel.getByLabel("Nom de la carte").waitFor();
	assert.equal(await panel.getByLabel("Nom de la carte").inputValue(), word);
	assert.ok(Math.abs((await top()) - before) < 60, "the card one opens stays under the hand");
	await panel.getByRole("link", { name: "Carte suivante" }).click();
	await page.waitForFunction((word) => document.querySelector("#panel #label")?.value !== word, word);
	await page.keyboard.press("ArrowLeft");
	await page.waitForFunction((word) => document.querySelector("#panel #label")?.value === word, word);
	await shownWhole(word);
	await page.goBack();
	await page.waitForURL("**/studio");
	await page.waitForFunction(() => document.getElementById("panel").childElementCount === 0);

	// On a slow line, one goes on while the card takes its new name: nothing one adds or writes meanwhile is lost.
	await tile.click();
	const words = panel.getByLabel("Mots-clés");
	await words.waitFor();
	await page.route("**/studio/cards/**", slow);
	await panel.getByLabel("Nom de la carte").fill("un autre nom");
	await words.fill("un mot de plus");
	await words.press("Enter");
	await words.pressSequentially("puis encore un", { delay: 60 });
	const chips = panel.locator(".word-chip");
	await chips.filter({ hasText: word }).waitFor();
	assert.equal(await words.inputValue(), "puis encore un");
	assert.ok(await words.evaluate((field) => field === document.activeElement), "one goes on typing");
	await words.press("Enter");
	await page.waitForResponse("**/words");
	await page.unroute("**/studio/cards/**", slow);
	await page.reload();
	for (const added of [word, "un mot de plus", "puis encore un"]) {
		await chips.filter({ hasText: added }).waitFor();
	}
	await panel.getByRole("link", { name: "Fermer" }).click();

	const all = page.locator("#filters a").first();
	const cards = await all.textContent();
	await tile.click();
	await button("Retirer de l’imagier").click();
	await page.waitForFunction((cards) => document.querySelector("#filters a").textContent !== cards, cards);
	await shoot("34-taken-out");
	await button("Annuler").click();
	await page.waitForFunction((cards) => document.querySelector("#filters a").textContent === cards, cards);

	// A search looks in everything, and leads to a new card when nothing has the word.
	const search = page.getByLabel("Rechercher une carte");
	await search.fill("flaque");
	await page.waitForFunction(() => document.querySelectorAll("#cards a").length === 1);
	assert.match(page.url(), /\?q=flaque$/);
	await search.fill("trottinette");
	await link("Ajouter « trottinette »").waitFor();
	await shoot("35-nothing-found");
	await button("Effacer la recherche").click();
	await page.waitForFunction(() => document.querySelectorAll("#cards a").length > 1);

	// What one does with the cards is on one line, over them. A phone has the rest in its menu.
	const line = async (one) => (await one.boundingBox()).y;
	const acts = ["Imprimer", "Gérer les cartes", "Ajouter des cartes"];
	const lines = await Promise.all([page.locator(".search"), ...acts.map(link)].map(line));
	assert.equal(new Set(lines).size, 1, `${lines}`);
	await page.setViewportSize(WIDTHS.phone);
	assert.equal(await line(link("Gérer")), await line(page.locator(".search")));
	await page.setViewportSize(WIDTHS.desktop);

	// Several cards at once.
	await link("Gérer les cartes").click();
	const boxes = page.locator("[name=card]");
	assert.ok(await button("Retirer de l’imagier").isDisabled());
	await boxes.first().check();
	await boxes.last().check();
	await page.getByText("2 cartes sélectionnées").waitFor();
	await shoot("26-select");
	await link("Terminer").click();
	await page.waitForURL("**/studio");
	await sheets();
}

/** Cards to print, chosen among several kinds, then seen as they will come out, with their names or without. */
async function sheets() {
	await link("Imprimer").click();
	await page.waitForURL("**/studio/print");
	const boxes = page.locator("input[type=checkbox][name=card]");
	assert.ok(await button("Voir l’aperçu").isDisabled());
	await boxes.first().check();
	await boxes.last().check();
	await page.locator("#filters").getByRole("button", { name: "Lieux" }).click();
	await page.waitForURL("**/studio/print?*show=place*");
	await page.getByText("2 cartes à imprimer").waitFor();
	await boxes.first().check();
	await page.getByText("3 cartes à imprimer").waitFor();
	await shoot("26-to-print");
	await button("Voir l’aperçu").click();

	const names = page.getByLabel("Afficher les noms");
	const name = page.locator(".paper-name").first();
	const picture = page.locator(".paper-picture").nth(2);
	const place = await picture.boundingBox();
	assert.ok(await name.isVisible());
	assert.equal(Math.round(place.width), 302);
	await shoot("27-sheet");
	await names.uncheck();
	assert.ok(!(await name.isVisible()));
	assert.deepEqual(await picture.boundingBox(), place, "no picture moves");
	await link("Modifier la sélection").click();
	await page.getByText("3 cartes à imprimer").waitFor();
	assert.equal(await boxes.and(page.locator(":checked")).count(), 3);
	await button("Voir l’aperçu").click();
	assert.ok(!(await names.isChecked()), "one has said that already");
	await names.check();

	// Nothing of the page around them comes out with the sheets.
	await page.emulateMedia({ media: "print" });
	assert.equal(await page.locator(".menu, .bank-row, .selection, .demo").filter({ visible: true }).count(), 0);
	assert.equal((await page.locator(".paper").first().boundingBox()).y, 0);
	await page.emulateMedia({ media: null });
	const paper = await page.pdf({ preferCSSPageSize: true });
	assert.equal(paper.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length, 1);
}

/** The open card, which is `word`, alone on the whole screen: a touch leaves it there, and one goes back to the card. */
async function shownWhole(word) {
	await button("Montrer en grand").click();
	await open.locator("figcaption", { hasText: word }).waitFor();
	for (const viewport of Object.values(WIDTHS)) {
		await page.setViewportSize(viewport);
		assert.deepEqual(await open.locator("> *").boundingBox(), { x: 0, y: 0, ...viewport });
		await open.locator("figure > svg").click();
		assert.equal(await open.count(), 1, "a child points at the picture");
	}
	await shoot("41-card-whole");
	await page.goBack();
	await open.waitFor({ state: "detached" });
	const name = page.locator("#panel #label");
	await button("Montrer en grand").click();
	await page.keyboard.press("Escape");
	await open.waitFor({ state: "detached" });
	assert.equal(await name.inputValue(), word, "the card under it is still open");

	// The card takes its new name, and is drawn again under it: the child still sees it, and one goes back to it.
	await page.route("**/name", slow);
	for (const renamed of ["un nom bref", word]) {
		await name.fill(renamed);
		await button("Montrer en grand").click();
		await open.locator("figcaption", { hasText: renamed }).waitFor();
		await page.goBack();
		await open.waitFor({ state: "detached" });
		assert.equal(await name.inputValue(), renamed);
	}
	await page.unroute("**/name", slow);
}

/** On a phone, what one opens is a page: it has the whole screen, and the phone's Back closes that and nothing else. */
async function pagesOfAPhone() {
	await page.setViewportSize(WIDTHS.phone);
	await page.goto("/studio");
	await page.evaluate(() => {
		document.documentElement.dataset.same = "true";
		scrollTo({ top: 600, behavior: "instant" });
	});
	const { width, height } = WIDTHS.phone;
	const whole = { x: 0, y: 0, width, height };
	const box = () => open.locator("> *").boundingBox();
	const closed = async () => {
		await page.goBack();
		await open.waitFor({ state: "detached" });
		assert.ok(await page.evaluate(() => document.documentElement.dataset.same === "true"), "the page is still there");
	};
	await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Ajouter" }).click();
	assert.deepEqual(await box(), whole);
	await closed();
	assert.equal(await page.evaluate(() => scrollY), 600);

	await page.locator("#cards a[href^='/studio/cards/']").nth(3).click();
	const panel = page.locator("#panel");
	await panel.getByLabel("Nom de la carte").waitFor();
	await button("Recadrer").click();
	assert.deepEqual(await box(), whole);
	assert.equal(await button("Annuler").filter({ visible: true }).count(), 0, "the arrow is the one way back");
	await shoot("40-crop", { phone: WIDTHS.phone });
	await page.setViewportSize(WIDTHS.phone);
	await closed();
	assert.ok(await panel.getByLabel("Nom de la carte").isVisible(), "the card under it is still open");
	await page.goBack();
	await page.waitForFunction(() => document.getElementById("panel").childElementCount === 0);

	// What asks to confirm stays a dialog, over the page it is about.
	await page.goto("/studio/family/adults/2");
	await button("Retirer").click();
	const cancel = page.getByRole("alertdialog").getByRole("button", { name: "Annuler" });
	await cancel.waitFor();
	assert.ok((await box()).width < width);
	await cancel.click();
	await page.setViewportSize(WIDTHS.desktop);
}

/** Has pictures of whoever or whatever `name` says created, and chooses the first, which its entry then shows. */
async function portray(name, { create, choose }, shot) {
	const entry = page.locator(".entry", { hasText: name });
	const from = page.url();
	await entry.getByRole("button", { name: create }).click();
	await page.waitForURL("**/studio/drafts/*");
	await page.locator("#proposals:not([aria-busy])").waitFor();
	await shoot(shot);
	await button(choose).first().click();
	await page.waitForURL(from);
	await entry.locator(".entry-picture").waitFor();
	assert.equal(await entry.getByRole("button", { name: create }).count(), 0);
}

/** The three pictures of a place start from one of the family's own. While the form has it, all it can do is draw. */
async function drawnFromTheirs(name) {
	await page.locator(".entry", { hasText: name }).getByRole("link", { name: "Modifier" }).click();
	const [save, given] = [button("Enregistrer"), page.locator("[name=drawing]")];
	await given.setInputFiles(file("IMG_1.jpg"));
	await save.waitFor({ state: "hidden" });
	await shoot("17-place-from-picture");
	await button("Retirer l’image").click();
	await save.waitFor();
	await given.setInputFiles(file("IMG_1.jpg"));
	await button("Créer 3 nouvelles images").click();
	await page.waitForURL("**/studio/drafts/*");
	await page.getByText("D’après ton image").waitFor();
	await page.locator("#proposals:not([aria-busy])").waitFor();
	await button("Choisir cette image").first().click();
	await page.waitForURL("**/studio/places");
}

/** Someone changes: the cards that show them are drawn again, and stay until a person has chosen. */
async function family() {
	await page.goto("/studio/family");
	await page.locator("a[href$='/adults/2']").first().click();
	await page.waitForURL("**/studio/family/adults/2");
	const looks = "un homme chauve avec une barbe rousse, pull vert, pantalon gris, chaussures noires";
	await page.getByLabel("Apparence").fill(looks);
	await shoot("15-person");
	await button("Enregistrer").click();
	await page.waitForURL("**/studio/family");
	await portray(looks, { create: "Créer 3 portraits", choose: "Choisir ce portrait" }, "15-portraits");
	await shoot("16-family");
	await page.goto("/studio/places/new");
	await page.getByLabel("Nom", { exact: true }).fill("Jardin");
	await page.getByLabel("Description").fill("un jardin avec une clôture blanche et un grand pommier vert");
	await button("Enregistrer").click();
	await page.waitForURL("**/studio/places");
	await portray("Jardin", { create: "Créer 3 images", choose: "Choisir cette image" }, "16-place-pictures");
	await shoot("17-places");
	await drawnFromTheirs("Jardin");

	await page.goto("/studio/family/child");
	await page.getByLabel("Haut", { exact: true }).fill("pull rouge uni");
	await button("Enregistrer").click();
	const portrait = page.getByRole("button", { name: "Garder le portrait actuel" });
	await portrait.waitFor();
	await shoot("18-child");
	await portrait.click();
	await page.waitForURL("**/studio/family");
	await page.goto("/studio?show=outdated");
	await shoot("19-outdated");
	const outdated = await page.locator("#cards a.tile").count();
	await page.goto("/studio?select=1&show=outdated");
	const boxes = page.locator("[name=card]");
	for (const at of [0, 1, outdated - 1]) {
		await boxes.nth(at).check();
	}
	await button("Mettre à jour les images").click();
	await bankAt("waiting");
	await page.locator("#told", { hasText: "Mise à jour de 3 cartes en cours" }).waitFor();
	await page.locator("#waiting a").nth(2).waitFor();
	await page.goto("/studio?show=outdated");
	assert.equal(await page.locator("#cards a.tile").count(), outdated - 3, "none is asked for twice");
}

/** A picture of the app's, as a file one picks under another `name`. */
const file = (name) => ({ name, mimeType: "image/jpeg", buffer: readFileSync("starter/pictures/sleeping.jpg") });

/** Pictures of one's own: one for the abstract word of this page, then several at once, each with what is done of it. */
async function ownPictures() {
	const importing = page.locator("#import");
	const brought = importing.locator("li");
	await page.locator("#ways input[data-import]").setInputFiles(file("IMG_1.jpg"));
	await importing.getByRole("button", { name: "Importer l’image" }).click();
	await page.waitForURL("**/studio/cards/*");
	await told("Image importée");
	assert.equal(await page.locator("#panel").getByLabel("Nom de la carte").inputValue(), "encore");

	await page.goto("/studio/upload");
	const pick = (...names) => adding.locator("input[data-import][multiple]").setInputFiles(names.map(file));
	await pick("Doudou lapin.jpg", "IMG_2041.jpg", "Notre jardin.jpg", "Valise.jpg");
	await brought.nth(3).waitFor();
	const names = importing.getByLabel("Nom de la carte");
	const written = await names.evaluateAll((all) => all.map(({ value }) => value));
	assert.deepEqual(written, ["doudou lapin", "", "notre jardin", "valise"], "the name a phone gives says nothing");
	await names.nth(1).fill("dormir");
	await brought.nth(1).getByText("Remplace l’image de « dormir »").waitFor();
	await brought.nth(2).getByText("Redessiner").click();
	const frame = () => brought.first().locator("svg").first().getAttribute("viewBox");
	const whole = await frame();
	await brought.first().getByRole("button", { name: "Recadrer" }).click();
	const cropping = page.locator("#import-crop");
	await cropping.getByRole("button", { name: "Zoomer", exact: true }).click();
	await cropping.getByRole("button", { name: "Appliquer" }).click();
	assert.notEqual(await frame(), whole);
	await shoot("25-import");
	// Three are sent at a time: the one that waits for its turn can still be left out.
	const leaveOut = { name: "Retirer l’image" };
	await page.route("**/studio/upload/*", slow);
	await importing.getByRole("button", { name: "Importer 4 images" }).click();
	await brought.nth(3).getByRole("button", leaveOut).click();
	await bankAt("waiting");
	await told("2 images importées");
	await page.locator("#waiting a", { hasText: "notre jardin" }).waitFor();
	await page.getByRole("link", { name: /^Cartes/ }).click();
	// The picture that another took the place of is a small one on the card, to take again.
	await page.locator("#cards a", { has: page.getByText("dormir", { exact: true }) }).click();
	const earlier = page.locator(".earlier button").first();
	await earlier.locator("img").scrollIntoViewIfNeeded();
	assert.equal((await earlier.locator("img").boundingBox()).width, 72);
	await earlier.click();
	await told("Image restaurée");
	await page.goBack();
	await page.waitForURL("**/studio");

	// One closes the import while a picture is refused: the next one opens it again.
	refusing = true;
	await pick("IMG_3.jpg");
	await names.fill("?");
	const refused = page.waitForResponse("**/studio/upload/card");
	await importing.getByRole("button", { name: "Importer l’image" }).click();
	await importing.getByRole("button", { name: "Annuler" }).click();
	await refused;
	await page.unroute("**/studio/upload/*", slow);

	// One is dropped on the bank, and left out again: nothing is left to look over.
	const held = await page.evaluateHandle(() => {
		const transfer = new DataTransfer();
		const canvas = document.createElement("canvas");
		const bytes = atob(canvas.toDataURL("image/png").split(",")[1]);
		const data = Uint8Array.from(bytes, (one) => one.charCodeAt(0));
		transfer.items.add(new File([data], "manège.png", { type: "image/png" }));
		return transfer;
	});
	await page.dispatchEvent("body", "dragover", { dataTransfer: held });
	await page.getByText("Dépose les images ici").waitFor();
	await page.dispatchEvent("body", "drop", { dataTransfer: held });
	await brought.waitFor();
	refusing = false;
	assert.equal(await names.inputValue(), "manège");
	await brought.getByRole("button", leaveOut).click();
	assert.equal(await open.count(), 0);
}

/** What the bank may still take: one ticks a few, with a picture or without, and one button asks for them all. */
async function suggestions() {
	await page.goto("/studio");
	await page.getByRole("link", { name: /^Suggestions/ }).click();
	await bankAt("ready");
	const count = () => page.locator("#parts a[aria-current] span").textContent();
	const offered = page.locator("#cards [name=label]");
	const before = Number(await count());
	assert.equal(await offered.count(), before, "the number is that of what one sees");
	const send = page.locator(".send-ticked button");
	assert.ok(await send.isDisabled());
	await shoot("22-suggestions");
	// On a phone, what sends them is over the menu.
	await page.setViewportSize(WIDTHS.phone);
	const words = page.locator("#cards .chip");
	await words.nth(0).click();
	await words.nth(1).click();
	const { x, y, width, height } = await send.boundingBox();
	const over = await page.evaluate(
		([x, y]) => document.elementFromPoint(x, y).textContent,
		[x + width - 2, y + height - 2],
	);
	assert.match(over, /\(2\)$/);
	await send.click();
	await told("Création de 2 cartes en cours");
	await bankAt("waiting");
	await page.setViewportSize(WIDTHS.desktop);
	await page.goto("/studio?show=ready");
	assert.equal(Number(await count()), before - 2);
}

/** Every other page. */
async function rest() {
	for (const [path, name] of [
		["/studio/history", "21-history"],
		["/studio/settings", "23-settings"],
	]) {
		await page.goto(path);
		await shoot(name);
	}
	// Each picture has a page of its own, which says what was asked for.
	await page.goto("/studio/history");
	await page.locator("#history a.tile").first().click();
	await page.waitForURL("**/studio/history/*");
	await shoot("29-past");
	// On a phone, the menu is at the bottom, with what adds cards and prints them, around what the app is for. The settings
	// are beside the family.
	const menu = page.getByRole("navigation", { name: "Menu" });
	const entries = (size) => menu.locator(`.menu-${size}`).filter({ visible: true }).allTextContents();
	await page.setViewportSize(WIDTHS.desktop);
	assert.deepEqual(await entries("long"), ["Imagier", "Montrer à l’enfant", "Famille et lieux", "Réglages"]);
	await page.setViewportSize(WIDTHS.phone);
	assert.deepEqual(await entries("short"), ["Imagier", "Ajouter", "Montrer", "Imprimer", "Famille"]);
	const middle = await menu.getByRole("link", { name: "Montrer" }).boundingBox();
	assert.equal(middle.x + middle.width / 2, WIDTHS.phone.width / 2);
	await menu.getByRole("link", { name: "Imprimer" }).click();
	await page.waitForURL("**/studio/print");
	await link("Annuler").click();
	await page.waitForURL("**/studio");
	await menu.getByRole("link", { name: "Famille" }).click();
	await link("Réglages").click();
	await page.waitForURL("**/studio/settings");
	assert.deepEqual(await page.locator("nav.segments a").allInnerTexts(), ["Famille", "Lieux", "Réglages"]);
	await menu.getByRole("link", { name: "Ajouter" }).click();
	await page.waitForURL("**/studio/new");
	await adding.getByRole("button", { name: "Retour" }).click();
	// It is over the bank, which stays.
	await page.waitForURL("**/studio");
	assert.equal(await open.count(), 0);
	await page.setViewportSize(WIDTHS.desktop);

	// An abstract word is not drawn: a sign is suggested, or a picture of one's own.
	await order("encore");
	await bankAt("waiting");
	await page.locator("#waiting a", { hasText: "encore" }).click();
	await page.waitForURL("**/studio/concepts/*");
	await page.getByText("Mot abstrait").waitFor();
	assert.equal(await page.locator(".idea").count(), 0);
	await shoot("28-abstract");
	await ownPictures();
	await page.goto("/studio/settings");
	await page.getByLabel("Autoriser l’écoute continue").check();
	await button("Enregistrer").click();
	await page.waitForLoadState("networkidle");
}

/** An iPhone zooms into a field whose text is under 16 px, held sideways too, where it is as wide as a tablet. */
async function fieldsOfAPhone() {
	const held = { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true };
	const sideways = await (await browser.newContext({ baseURL: url, ...held })).newPage();
	const typed = "input:not([type=hidden], [type=checkbox], [type=radio], [type=range], [type=file]), textarea, select";
	for (const path of ["/live", "/studio", "/studio/history", "/studio/settings"]) {
		await sideways.goto(path);
		const sizes = await sideways
			.locator(typed)
			.evaluateAll((fields) => fields.map((field) => Number.parseFloat(getComputedStyle(field).fontSize)));
		assert.ok(sizes.length > 0 && Math.min(...sizes) >= 16, `${path}: ${sizes}`);
	}
	await sideways.context().close();
}

/** The live display: a phrase held by hand or by key, a search, and continuous listening shown for what it is. */
async function display() {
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
	await page.locator(".live-studio").click();
	await page.waitForURL("**/studio");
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
	await shoot("30-live", live);
	await page.setViewportSize(TABLET);
	// The button says what it does, and what goes on. The place of the picture never changes meanwhile.
	const place = async () => JSON.stringify(await page.locator("#stage").boundingBox());
	const before = await place();
	const says = (text) => page.getByText(text, { exact: true }).waitFor();
	const answer = async (heard) => {
		await page.route("**/live/hear", async (route) => {
			await new Promise((resolve) => setTimeout(resolve, 400));
			await route.fulfill({ json: { heard, html: null } });
		});
		await page.mouse.down();
		await says("Relâcher pour afficher");
		assert.ok(await page.getByText("Maintenir pour parler").isHidden());
		assert.equal(await place(), before);
		await page.waitForTimeout(500);
		await page.mouse.up();
		await says("Recherche en cours…");
		assert.equal(await place(), before);
	};
	await says("Maintenir pour parler");
	await page.mouse.move(talk.x + talk.width / 2, talk.y + talk.width / 2);
	await page.mouse.down();
	await page.mouse.up();
	await says("Maintiens le bouton enfoncé pour parler.");
	await answer("on va chez le dentiste");
	await says("Aucun résultat");
	await answer("");
	await says("Aucune voix détectée. Réessaie.");
	await page.unroute("**/live/hear");
	await says("Maintenir pour parler");
	// What the button does is written under it, and pressing there does it too.
	await page.getByText("Maintenir pour parler", { exact: true }).hover();
	await page.mouse.down();
	await says("Relâcher pour afficher");
	await page.waitForTimeout(500);
	await page.mouse.up();
	await page.locator(".live-card").waitFor();
	await page.locator("#stage").click();
	await hold();
	await page.locator(".live-card").waitFor();
	await shoot("31-live-card", live);
	await page.setViewportSize(TABLET);
	await page.locator("#stage").click();
	assert.equal(await page.locator(".live-card").count(), 0);
	// The keys that talk, as the button does, while they are held.
	const talking = () => page.locator("#live").evaluate((one) => one.dataset.ear === "listening");
	for (const key of ["Space", "Enter"]) {
		await page.keyboard.down(key);
		await page.waitForTimeout(800);
		assert.ok(await talking(), key);
		await page.keyboard.up(key);
		await page.locator(".live-card").waitFor();
		assert.ok(!(await talking()), key);
		await page.locator("#stage").click();
	}
	// The other pictures wait in a menu, and on the page of the search: one chosen there is alone on the screen.
	const alone = (word) =>
		page.waitForFunction((word) => {
			const shown = document.querySelector(".live-card figcaption");
			const others = [...document.querySelectorAll("[data-show]")].filter((one) => one.checkVisibility());
			return shown?.textContent.includes(word) && others.length === 0;
		}, word);
	assert.equal(await page.locator("[data-show]:visible").count(), 0);
	await button("Favoris").click();
	await shoot("32-live-favourites", live);
	await page.setViewportSize(TABLET);
	await page.getByRole("button", { name: "dormir" }).click();
	await alone("dormir");
	await button("Favoris").click();
	await page.locator("#stage").click({ position: { x: 20, y: 200 } });
	await alone("dormir");
	// The search has the whole screen, and cards before one types: those that were just shown come first.
	const field = page.getByRole("searchbox", { name: "Rechercher une carte" });
	const cards = page.locator("#results button");
	await button("Favoris").click();
	await button("Rechercher").click();
	await page.getByRole("heading", { name: "Les plus utilisées" }).waitFor();
	assert.ok(await page.locator("#favourites").isHidden(), "one of them at a time");
	assert.ok((await page.locator("[data-first] button").allInnerTexts()).includes("dormir"));
	await shoot("32-live-search-first", live);
	await page.setViewportSize(TABLET);
	assert.ok(await field.evaluate((one) => one === document.activeElement), "one types at once, with a keyboard");
	await page.keyboard.type("flaq");
	await cards.filter({ hasNotText: "flaques" }).first().waitFor({ state: "detached" });
	await shoot("32-live-search", live);
	await page.setViewportSize(TABLET);
	await page.keyboard.press("Enter");
	assert.ok(await cards.first().evaluate((one) => one === document.activeElement), "it is chosen by a second press");
	await page.keyboard.press("Enter");
	await alone("sauter dans les flaques");
	await button("Rechercher").click();
	assert.equal(await field.inputValue(), "", "the next search starts from nothing");
	await cards.first().waitFor();
	await page.goBack();
	await alone("sauter dans les flaques");
	assert.ok(page.url().endsWith("/live"), "Back closes the search, and nothing else");
	// What goes wrong is said where the cards would be.
	refusing = true;
	await page.route("**/live/search*", (route) => route.fulfill({ status: 422, body: "Réessaie plus tard." }));
	await button("Rechercher").click();
	await page.getByRole("alert").getByText("Réessaie plus tard.").waitFor();
	await page.unroute("**/live/search*");
	refusing = false;
	await page.keyboard.press("Escape");
	await hold();
	await alone("");
	// With the keyboard, the menu opens on its first card, and closed gives the focus back.
	await button("Favoris").focus();
	await page.keyboard.press("Enter");
	await page.keyboard.press("Escape");
	assert.equal(await page.evaluate(() => document.activeElement.dataset.menu), "favourites");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await alone("");
	await page.evaluate(() => document.activeElement.blur());
	await button("Écoute continue").click();
	await page.waitForTimeout(500);
	assert.equal(await page.locator("#live").getAttribute("data-listening"), "true");
	await shoot("33-live-continuous", live);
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
}

try {
	await firstSteps();
	await pictures();
	await family();
	await bank();
	await pagesOfAPhone();
	await suggestions();
	await rest();
	await fieldsOfAPhone();
	await display();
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
