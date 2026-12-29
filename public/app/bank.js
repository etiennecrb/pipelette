// The bank's page. A card opens beside the others, or over them on a phone, and leaves them where they were: the address
// follows what one sees, and Back closes the card. What is shown always comes from the server.

import { isPlain, leave } from "./dialog.js";

const panel = document.getElementById("panel");
const CARD = "/studio/cards/";
const isCard = () => location.pathname.startsWith(CARD);

/** The cards as they are shown now, in their order. */
const tiles = () => [...document.querySelectorAll(`#cards a.tile[href^="${CARD}"]`)];
/** Where the bank is without a card open: its filter, or what is searched. */
const address = () => document.getElementById("cards").getAttribute("hx-get");
const topOf = (tile) => tile?.getBoundingClientRect().top ?? 0;
/** Puts `tile` back where it was on the screen, at once: the cards around it have more room, or less. */
function hold(tile, top) {
	window.scrollBy({ top: topOf(tile) - top, behavior: "instant" });
	tile?.scrollIntoView({ block: "nearest", behavior: "instant" });
}

/** Marks the open card among the others, and says where it is, with the one before and the one after. */
function mark() {
	const all = tiles();
	const at = all.findIndex(({ pathname }) => pathname === location.pathname);
	for (const [index, tile] of all.entries()) {
		if (index === at) {
			tile.setAttribute("aria-current", "true");
		} else {
			tile.removeAttribute("aria-current");
		}
	}
	const place = panel.querySelector("[data-place]");
	if (place !== null) {
		place.hidden = at < 0 || all.length < 2;
		place.querySelector("span").textContent = place.dataset.place
			.replace("{at}", at + 1)
			.replace("{count}", all.length);
		for (const link of place.querySelectorAll("[data-step]")) {
			link.href = all[(at + Number(link.dataset.step) + all.length) % all.length]?.href ?? link.href;
		}
	}
	return all[at];
}

/** Resolves once something of the open card was kept, or refused. */
const kept = () => new Promise((resolve) => panel.addEventListener("htmx:afterRequest", resolve, { once: true }));

/** Draws the card the address names. `again`: it was there already, and one stays where one was in it. */
async function draw({ again = false } = {}) {
	const before = topOf(mark());
	// Looked at as it is drawn, not as it is asked for: one goes on meanwhile.
	let [scrolled, field, early, whole] = [0, "", false, false];
	const arrives = ({ target, detail }) => {
		if (target === panel) {
			scrolled = panel.scrollTop;
			field = panel.contains(document.activeElement) ? document.activeElement.id : "";
			whole = panel.querySelector("#whole[open]") !== null;
			// It would come without what is just being kept.
			early = again && panel.querySelector("[data-saves].htmx-request") !== null;
			detail.shouldSwap &&= !early;
		}
	};
	// The child is looking at the card alone: it stays on the screen, as it is now.
	const stays = ({ target }) => {
		if (target === panel && whole) {
			panel.querySelector("[data-open=whole]").click();
		}
	};
	panel.addEventListener("htmx:beforeSwap", arrives);
	panel.addEventListener("htmx:afterSwap", stays);
	// It hears what one does from the moment it is there.
	const swap = "innerHTML settle:0ms";
	try {
		await window.htmx.ajax("GET", location.pathname, { source: panel, target: panel, swap });
	} catch {
		// It was said already, or another card took its place.
		return;
	} finally {
		panel.removeEventListener("htmx:beforeSwap", arrives);
		panel.removeEventListener("htmx:afterSwap", stays);
	}
	if (early) {
		await kept();
		if (isCard()) {
			draw({ again });
		}
		return;
	}
	const tile = mark();
	if (again) {
		panel.scrollTop = scrolled;
		if (field !== "") {
			document.getElementById(field)?.focus({ preventScroll: true });
		}
		return;
	}
	hold(tile, before);
	panel.scrollTop = 0;
	panel.focus({ preventScroll: true });
}

/** Takes the card out of the panel. What is open over it is told that it closes: the screen may rest again. */
function clear() {
	panel.querySelector("dialog[open]")?.close();
	panel.replaceChildren();
}

/** Takes the card away, and leaves one at its place among the others. */
function empty() {
	// What one was writing in it is kept first.
	document.activeElement.blur();
	const tile = document.querySelector("#cards [aria-current]");
	const before = topOf(tile);
	clear();
	mark();
	hold(tile, before);
	tile?.focus({ preventScroll: true });
}

/** Closes the card: as Back does when it was opened from here, so that Back never opens it again. */
function shut() {
	if (history.state?.card === true) {
		history.back();
	} else {
		history.replaceState(null, "", address());
		empty();
	}
}

/** Opens the card at `path`. From another card, the way back stays to the bank. */
function show(path) {
	if (isCard()) {
		history.replaceState(history.state, "", path);
	} else {
		history.pushState({ card: true }, "", path);
	}
	draw();
}

if (panel !== null) {
	window.addEventListener("popstate", () => {
		if (isCard()) {
			draw();
		} else if (location.pathname + location.search === address()) {
			empty();
		} else {
			location.reload();
		}
	});
	document.addEventListener("click", (event) => {
		const link = event.target.closest("a");
		if (link === null || !isPlain(event)) {
			return;
		}
		if (link.matches("[data-shut]")) {
			event.preventDefault();
			shut();
		} else if (link.matches(`#cards a.tile[href^="${CARD}"], #panel [data-step]`)) {
			event.preventDefault();
			show(new URL(link.href).pathname);
		}
	});
	document.addEventListener("keydown", (event) => {
		const { target, key } = event;
		const elsewhere = target.matches("input, textarea, select") || document.querySelector("dialog[open]") !== null;
		if (!isCard() || elsewhere || event.ctrlKey || event.metaKey || event.altKey) {
			return;
		}
		if (key === "Escape") {
			shut();
		} else if (key === "ArrowLeft" || key === "ArrowRight") {
			panel.querySelector(`[data-place]:not([hidden]) [data-step="${key === "ArrowLeft" ? -1 : 1}"]`)?.click();
		}
	});
	// The open card is another one now, such as an earlier picture of it, or it is out of the bank.
	document.addEventListener("card", ({ detail: { was, now } }) => {
		if (location.pathname !== CARD + was) {
			return;
		}
		// What is open is a part of the card, and goes with it.
		leave(() => {
			if (now === null) {
				shut();
			} else {
				history.replaceState(history.state, "", CARD + now);
				draw({ again: now === was });
			}
		});
	});
	// What the server refused to keep is shown again as it has it.
	document.addEventListener("htmx:responseError", ({ detail }) => {
		if (isCard() && detail.elt.matches("[data-saves]")) {
			leave(() => draw({ again: true }));
		}
	});
	// A search changes the address, for Back or a link to find it again, and closes the card.
	document.addEventListener("htmx:afterSwap", ({ detail }) => {
		if (detail.requestConfig?.elt.matches(".search")) {
			clear();
			history.replaceState(null, "", address());
		}
	});
}

document.addEventListener("htmx:load", () => {
	if (panel !== null) {
		mark();
	}
	// The filter one is at is in sight, in a row that may be longer than the screen.
	const chosen = document.querySelector("#filters [aria-current]");
	const row = chosen?.parentElement;
	row?.scrollTo({ left: chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2 });
});

for (const button of document.querySelectorAll("[data-clear]")) {
	button.addEventListener("click", () => {
		const field = button.parentElement.querySelector("input[type=search]");
		field.value = "";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		field.focus();
	});
}
