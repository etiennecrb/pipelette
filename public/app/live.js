// The live display: it listens while the parent holds the button, or keeps listening when the family allows it, sends
// what was said to this app, and shows the picture it answers. When in doubt, the screen stays as it is.

import { stayAwake } from "./awake.js";
import "./clear.js";
import { hasKeyboard, openDialog } from "./dialog.js";
import { BEFORE, ear, heightOf, open, PER_SECOND, send as sendPhrase, VOICED_MIN, whyNot } from "./microphone.js";

/** The button held for fewer chunks was tapped: nobody says a phrase that fast. */
const HOLD_MIN = 3;
/** A phrase ends after this many quiet chunks, and is sent at once past the longest. */
const QUIET_CHUNKS = 7;
const PHRASE_MAX = 15 * PER_SECOND;
const HOLD_MAX = 50 * PER_SECOND;
/** How long a passing word stays in the place of what the button does. */
const BRIEF_MS = 5000;
/** Continuous listening stops by itself after ten minutes with no voice. */
const QUIET_MAX = 10 * 60 * PER_SECOND;

const live = document.getElementById("live");
const stage = document.getElementById("stage");
const status = document.getElementById("status");
const heard = document.getElementById("heard");
const talk = document.getElementById("talk");
const listen = document.getElementById("listen");
const transcript = document.getElementById("transcript");
const search = document.getElementById("search");
const field = search.querySelector("input");
const results = document.getElementById("results");
const texts = live.dataset;

/** Who holds the button, if anyone, whether it keeps listening, and how many phrases wait for their answer. */
let holding;
let continuous;
let searching = 0;

/** Where one is with the button: the microphone opens, it listens, a card is looked for, or it waits. */
function step() {
	if (holding !== undefined) {
		return holding.chunks.length === 0 ? "opening" : "listening";
	}
	return searching > 0 && continuous === undefined ? "searching" : "rest";
}

/** What there is to say when nothing is new: that the microphone stays on, or that a card is looked for. */
function resting() {
	if (continuous !== undefined) {
		return texts.continuousOn;
	}
	return step() === "searching" ? texts.searching : "";
}

let fading;

/** Shows where one is: on the button, and under it, in the place of what it does, which comes back after a `brief` text. */
function say(text = resting(), { brief = false } = {}) {
	clearTimeout(fading);
	status.textContent = text;
	live.dataset.ear = step();
	if (brief) {
		fading = setTimeout(() => say(), BRIEF_MS);
	}
}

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

/** Shows a card that was chosen. What it was chosen from stays until then: the child never sees the one before again. */
async function showCard(id) {
	const turn = ++asked;
	try {
		const response = await fetch(`/live/cards/${id}`, { method: "POST", headers: { "hx-request": "true" } });
		const answer = await response.text();
		if (response.ok) {
			show(answer, turn);
			say();
		} else {
			say(answer);
		}
	} catch {
		say(texts.offline);
	}
	putAway();
}

// The favourites open over the picture, which does not move, and the search over all of the page. A card chosen closes
// them: the child sees that one, and no other beside it.

let menu;

function openMenu(toggle, byKeyboard) {
	const panel = document.getElementById(toggle.dataset.menu);
	menu = { toggle, panel, byKeyboard };
	panel.hidden = false;
	toggle.setAttribute("aria-expanded", "true");
	if (byKeyboard) {
		panel.querySelector("button").focus();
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
	if (byKeyboard && focused) {
		toggle.focus();
	}
}

/** Its cards come anew each time: which ones are used most changes, and so does the bank. */
function openSearch() {
	closeMenu();
	openDialog(search);
	if (hasKeyboard) {
		field.focus();
	}
	window.htmx.trigger(field, "opened");
}
search.addEventListener("close", () => {
	// The next search starts from nothing.
	window.htmx.trigger(field, "htmx:abort");
	field.value = "";
	results.replaceChildren();
});

function putAway() {
	closeMenu();
	search.close();
}

// A phone's keyboard hides half of the cards: it goes once one has typed, or looks through them.
results.addEventListener("touchmove", () => field.blur(), { passive: true });
field.form.addEventListener("submit", (event) => {
	event.preventDefault();
	if (hasKeyboard) {
		results.querySelector("button")?.focus();
	} else {
		field.blur();
	}
});

/** Says why no card comes, where they would be. */
function failed(text) {
	const note = document.createElement("p");
	note.role = "alert";
	note.textContent = text;
	results.replaceChildren(note);
}
search.addEventListener("htmx:responseError", ({ detail }) => failed(detail.xhr.responseText));
search.addEventListener("htmx:sendError", () => failed(texts.offline));

// The sound.

async function send(chunks) {
	const turn = ++asked;
	let problem;
	let nothing;
	searching++;
	say();
	try {
		const response = await sendPhrase("/live/hear", chunks);
		if (response.ok) {
			const answer = await response.json();
			heard.textContent = answer.heard;
			if (answer.html === null) {
				// Nothing matched: the picture stays.
				nothing = answer.heard === "" ? texts.speakNothing : texts.searchNothing;
			} else {
				show(answer.html, turn);
			}
		} else {
			problem = await response.text();
		}
	} catch {
		problem = texts.hearFailed;
	}
	searching--;
	// Who held the button is told why no picture came. Who keeps it listening says many things that have no card.
	if (nothing !== undefined && continuous === undefined && step() === "rest") {
		say(nothing, { brief: true });
	} else {
		say(problem);
	}
}

// Hold to talk: the microphone is open only while the button is down. The button goes down at once, and turns red once the
// microphone hears: what is said before is lost.

async function startHolding() {
	if (holding !== undefined || continuous !== undefined) {
		return;
	}
	putAway();
	const mine = { chunks: [] };
	const hears = ear();
	const heed = (chunk) => {
		if (holding !== mine) {
			return;
		}
		talk.style.setProperty("--voice", heightOf(hears(chunk).level));
		if (mine.chunks.push(chunk) === 1) {
			say();
		}
		if (mine.chunks.length >= HOLD_MAX) {
			stopHolding();
		}
	};
	holding = mine;
	say();
	try {
		mine.microphone = await open(texts.recorder, heed, () => holding === mine);
	} catch (error) {
		if (holding === mine) {
			holding = undefined;
		}
		say(texts[whyNot(error)]);
	}
}

function stopHolding() {
	const mine = holding;
	if (mine === undefined) {
		return;
	}
	holding = undefined;
	mine.microphone?.close();
	if (mine.chunks.length >= HOLD_MIN) {
		send(mine.chunks);
	} else {
		say(texts.holdLonger, { brief: true });
	}
}

if (talk !== null) {
	// What the button does is written under it, and one may well press there.
	for (const part of [talk, document.getElementById("does")]) {
		part.addEventListener("pointerdown", (event) => {
			part.setPointerCapture(event.pointerId);
			startHolding();
		});
		part.addEventListener("pointerup", stopHolding);
		part.addEventListener("pointercancel", stopHolding);
		part.addEventListener("contextmenu", (event) => event.preventDefault());
	}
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
	say();
	try {
		mine.microphone = await open(texts.recorder, heedPhrases(), () => continuous === mine);
	} catch (error) {
		stopListening(texts[whyNot(error)]);
	}
}

function stopListening(why) {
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
	if (toggle !== null && opened === undefined) {
		openMenu(toggle, detail === 0);
	} else if (card !== null) {
		showCard(card.dataset.show);
	} else if (target.closest("[data-open]") !== null) {
		openSearch();
	} else if (target.closest("[data-close]") !== null) {
		search.close();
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

document.addEventListener("visibilitychange", () => {
	// A page nobody sees does not listen.
	if (document.visibilityState === "hidden") {
		stopHolding();
		if (continuous !== undefined) {
			stopListening();
		}
	}
});
// Some browsers want a touch first.
document.addEventListener("pointerdown", stayAwake, { once: true });
stayAwake();
