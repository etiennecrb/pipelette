// The live display: it listens while the parent holds the button, or keeps listening when the family allows it, sends
// what was said to this app, and shows the picture it answers. When in doubt, the screen stays as it is.

import { BEFORE, ear, open, PER_SECOND, send as sendPhrase, VOICED_MIN, whyNot } from "./microphone.js";

/** A phrase ends after this many quiet chunks, and is sent at once past the longest. */
const QUIET_CHUNKS = 7;
const PHRASE_MAX = 15 * PER_SECOND;
const HOLD_MAX = 50 * PER_SECOND;
/** Continuous listening stops by itself after ten minutes with no voice. */
const QUIET_MAX = 10 * 60 * PER_SECOND;

const live = document.getElementById("live");
const stage = document.getElementById("stage");
const status = document.getElementById("status");
const heard = document.getElementById("heard");
const talk = document.getElementById("talk");
const listen = document.getElementById("listen");
const transcript = document.getElementById("transcript");
const texts = live.dataset;

const say = (text) => {
	status.textContent = text ?? "";
};

// What is shown. Each request has a number: an answer that comes after a later one's is dropped.

let asked = 0;
let shown = 0;

function show(html, turn) {
	if (turn > shown) {
		shown = turn;
		// The app's own page, which it escaped: no script in it would run.
		stage.innerHTML = html;
	}
}

function clear() {
	shown = ++asked;
	stage.replaceChildren();
}

async function showCard(id) {
	const turn = ++asked;
	try {
		const response = await fetch(`/live/cards/${id}`);
		const answer = await response.text();
		if (response.ok) {
			show(answer, turn);
			say(resting());
		} else {
			say(answer);
		}
	} catch {
		say(texts.offline);
	}
}

// The favourites and the search open over the picture, which does not move, one at a time. A card chosen closes them: the
// child sees that one, and no other beside it.

let menu;

function openMenu(toggle, byKeyboard) {
	closeMenu();
	const panel = document.getElementById(toggle.dataset.menu);
	menu = { toggle, panel, byKeyboard };
	panel.hidden = false;
	toggle.setAttribute("aria-expanded", "true");
	const field = panel.querySelector("input");
	if (field !== null || byKeyboard) {
		(field ?? panel.querySelector("button")).focus();
	}
}

/** Only who opened it with the keyboard gets the focus back on its button: for others, the space bar talks. */
function closeMenu() {
	if (menu === undefined) {
		return;
	}
	const { toggle, panel, byKeyboard } = menu;
	menu = undefined;
	const focused = panel.contains(document.activeElement);
	panel.hidden = true;
	toggle.setAttribute("aria-expanded", "false");
	const field = panel.querySelector("input");
	if (field !== null && field.value !== "") {
		// The next search starts from nothing. htmx is told, so that an answer still on its way does not stay.
		field.value = "";
		field.dispatchEvent(new Event("input"));
		document.getElementById("results").replaceChildren();
	}
	if (byKeyboard && focused) {
		toggle.focus();
	}
}

// The sound.

async function send(chunks) {
	const turn = ++asked;
	say(texts.thinking);
	try {
		const response = await sendPhrase("/live/hear", chunks);
		if (!response.ok) {
			say(await response.text());
			return;
		}
		const answer = await response.json();
		heard.textContent = answer.heard;
		// Nothing matched: the picture stays.
		if (answer.html !== null) {
			show(answer.html, turn);
		}
		say(resting());
	} catch {
		say(texts.hearFailed);
	}
}

/** What the status says when nothing happens: that the microphone is on, when it stays on. */
const resting = () => (continuous === undefined ? "" : texts.continuousOn);

// Hold to talk: the microphone is open only while the button is down.

let holding;

async function startHolding() {
	if (holding !== undefined || continuous !== undefined) {
		return;
	}
	closeMenu();
	const mine = { chunks: [] };
	const heed = (chunk) => {
		mine.chunks.push(chunk);
		if (mine.chunks.length >= HOLD_MAX) {
			stopHolding();
		}
	};
	holding = mine;
	talk.dataset.on = "true";
	say(texts.hearing);
	try {
		mine.microphone = await open(texts.recorder, heed, () => holding === mine);
	} catch (error) {
		if (holding === mine) {
			holding = undefined;
		}
		delete talk.dataset.on;
		say(texts[whyNot(error)]);
	}
}

function stopHolding() {
	const mine = holding;
	if (mine === undefined) {
		return;
	}
	holding = undefined;
	delete talk.dataset.on;
	mine.microphone?.close();
	if (mine.chunks.length > 2) {
		send(mine.chunks);
	} else {
		say("");
	}
}

if (talk !== null) {
	talk.addEventListener("pointerdown", (event) => {
		talk.setPointerCapture(event.pointerId);
		startHolding();
	});
	talk.addEventListener("pointerup", stopHolding);
	talk.addEventListener("pointercancel", stopHolding);
	talk.addEventListener("contextmenu", (event) => event.preventDefault());
	// The space bar and Enter are the button too, wherever the page is: nobody has to look for it with the mouse. They
	// keep their own meaning in a field, and on a button someone reached with the keyboard.
	const isTalkKey = ({ key }) => key === " " || key === "Enter";
	document.addEventListener("keydown", (event) => {
		const { target } = event;
		const theirs = target !== talk && target.closest("input, button:focus-visible, a:focus-visible") !== null;
		if (!isTalkKey(event) || theirs || event.ctrlKey || event.metaKey || event.altKey) {
			return;
		}
		event.preventDefault();
		if (!event.repeat) {
			startHolding();
		}
	});
	document.addEventListener("keyup", (event) => {
		if (isTalkKey(event)) {
			stopHolding();
		}
	});
	// A button pressed with the mouse keeps the focus, and the next space bar would press it again.
	document.addEventListener("click", ({ detail }) => {
		if (detail > 0 && document.activeElement instanceof HTMLButtonElement) {
			document.activeElement.blur();
		}
	});
	window.addEventListener("blur", stopHolding);
}

// Continuous listening: only the stretches with a voice are sent, and it stops by itself.

let continuous;

function heedPhrases() {
	const hears = ear();
	let phrase = [];
	let voiced = 0;
	let quiet = 0;
	let silent = 0;
	const end = () => {
		if (voiced >= VOICED_MIN) {
			send(phrase);
		}
		phrase = [];
		voiced = 0;
	};
	return (chunk) => {
		const { voice } = hears(chunk);
		silent = voice ? 0 : silent + 1;
		if (silent >= QUIET_MAX) {
			stopListening(texts.continuousEnded);
			return;
		}
		phrase.push(chunk);
		if (voice) {
			voiced++;
			quiet = 0;
		} else if (voiced === 0) {
			// Nobody speaks: only the last half second is kept, for a phrase's first sound.
			phrase = phrase.slice(-BEFORE);
		} else if (++quiet >= QUIET_CHUNKS) {
			end();
		}
		if (phrase.length >= PHRASE_MAX) {
			end();
		}
	};
}

async function startListening() {
	// A finger may still be on the button.
	stopHolding();
	closeMenu();
	const mine = {};
	continuous = mine;
	listen.setAttribute("aria-pressed", "true");
	live.dataset.listening = "true";
	talk.disabled = true;
	say(texts.continuousOn);
	try {
		mine.microphone = await open(texts.recorder, heedPhrases(), () => continuous === mine);
	} catch (error) {
		stopListening(texts[whyNot(error)]);
	}
}

function stopListening(why = "") {
	continuous?.microphone?.close();
	continuous = undefined;
	listen.setAttribute("aria-pressed", "false");
	delete live.dataset.listening;
	talk.disabled = false;
	say(why);
}

listen?.addEventListener("click", () => (continuous === undefined ? startListening() : stopListening()));

// The rest of the page.

document.addEventListener("click", ({ target, detail }) => {
	const opened = menu;
	const toggle = target.closest("[data-menu]");
	const card = target.closest("[data-show]");
	if (toggle !== null && toggle !== opened?.toggle) {
		openMenu(toggle, detail === 0);
	} else if (card !== null) {
		showCard(card.dataset.show);
		closeMenu();
	} else if (opened !== undefined && !opened.panel.contains(target)) {
		// Beside a menu, a tap closes it and does nothing else: the picture under it stays.
		closeMenu();
	} else if (target.closest("#stage") !== null) {
		clear();
	}
});
document.addEventListener("keydown", ({ key }) => {
	if (key === "Escape") {
		closeMenu();
	}
});

transcript?.addEventListener("click", () => {
	heard.hidden = !heard.hidden;
	transcript.setAttribute("aria-expanded", String(!heard.hidden));
	if (heard.textContent === "") {
		heard.textContent = texts.heardNothing;
	}
});

// The screen stays awake while the page is in front. The browser drops the lock when it is hidden.
async function stayAwake() {
	if (document.visibilityState === "visible") {
		await navigator.wakeLock?.request("screen").catch(() => {});
	}
}
document.addEventListener("visibilitychange", () => {
	stayAwake();
	// A page nobody sees does not listen.
	if (document.visibilityState === "hidden") {
		stopHolding();
		if (continuous !== undefined) {
			stopListening();
		}
	}
});
document.addEventListener("pointerdown", stayAwake, { once: true });
stayAwake();
