// Speaking in the place of typing, in a dialog of the studio, with the key of the live display: one holds it, speaks and
// lets go. What one says here is longer, so one may also press it once, and then again, or fall silent. What was said is
// written down by the server and goes in the field, for the person to read: nothing is done with it before.

import { BEFORE, ear, heightOf, open, PER_SECOND, send, VOICED_MIN, whyNot } from "./microphone.js";

/** Someone looks for their words longer than they breathe: they have finished after this much silence. */
const QUIET_MAX = 3.5 * PER_SECOND;
/** Nobody has said anything. */
const SILENT_MAX = 8 * PER_SECOND;
const SPOKEN_MAX = 50 * PER_SECOND;

/** Who speaks now, if anyone, and for which place of the page: one with `data-speaks` around its field. */
let speaking;

/** Shows where one is: the microphone opens, it listens, what was said is written down, or it is at rest. */
function show(place, state = "rest") {
	place.dataset.ear = state;
	hear(place, []);
}

/** Shows how loud the last chunks were: on the button, and on the bars, from the middle out. */
function hear(place, levels) {
	const heights = levels.map(heightOf);
	place.style.setProperty("--voice", heights[0] ?? 0);
	const bars = [...place.querySelectorAll(".bars > i")];
	for (const [index, bar] of bars.entries()) {
		bar.style.setProperty("--voice", heights[Math.abs(index - (bars.length - 1) / 2)] ?? 0);
	}
}

const warn = (text) => document.dispatchEvent(new CustomEvent("warn", { detail: text }));

/** `held`: the key is down, and a silence ends nothing until one lets it go. */
async function start(place, held) {
	const mine = { place, held, chunks: [], first: undefined, last: 0, voiced: 0, released: 0 };
	const hears = ear();
	const levels = [];
	speaking = mine;
	show(place, "opening");
	const heed = (chunk) => {
		const { level, voice } = hears(chunk);
		if (mine.chunks.push(chunk) === 1) {
			show(place, "listening");
		}
		levels.unshift(level);
		hear(place, levels);
		if (voice) {
			mine.voiced++;
			mine.first ??= mine.chunks.length - 1;
			mine.last = mine.chunks.length;
		}
		const sure = mine.voiced >= VOICED_MIN;
		const quiet = mine.chunks.length - Math.max(mine.last, mine.released);
		const fellSilent = !mine.held && quiet >= (sure ? QUIET_MAX : SILENT_MAX);
		if (fellSilent || mine.chunks.length >= SPOKEN_MAX) {
			finish({ sure });
		}
	};
	try {
		mine.microphone = await open(place.dataset.recorder, heed, () => speaking === mine);
	} catch (error) {
		if (speaking === mine) {
			speaking = undefined;
			show(place);
			warn(place.dataset[whyNot(error)]);
		}
	}
}

/** Closes the microphone, and gives who was speaking. */
function stop() {
	const mine = speaking;
	speaking = undefined;
	mine?.microphone?.close();
	return mine;
}

/** Gives up what is being said, or written down. */
function drop() {
	const mine = stop();
	if (mine !== undefined) {
		show(mine.place);
	}
}

/** Has what was said written down. `sure`: someone spoke, or says that they did. */
async function finish({ sure = true } = {}) {
	const { place, chunks, first = 0, last } = stop();
	if (!sure || chunks.length <= VOICED_MIN) {
		show(place);
		if (!sure) {
			warn(place.dataset.speakNothing);
		}
		return;
	}
	// The silence around it is not worth sending.
	const said = chunks.slice(Math.max(0, first - BEFORE), last === 0 ? undefined : last + PER_SECOND);
	const writing = { place };
	speaking = writing;
	show(place, "writing");
	let heard = "";
	let problem;
	try {
		const response = await send("/studio/hear", said);
		if (response.ok) {
			({ heard } = await response.json());
		} else {
			problem = await response.text();
		}
	} catch {
		problem = place.dataset.offline;
	}
	if (speaking !== writing) {
		return;
	}
	speaking = undefined;
	show(place);
	if (heard === "") {
		warn(problem ?? place.dataset.speakNothing);
	} else {
		put(place.querySelector("textarea"), heard);
	}
}

/** Adds what was heard to what `field` says already. */
function put(field, heard) {
	const before = field.value.trimEnd();
	const between = /[,.;:!?…]$/.test(before) ? " " : ", ";
	field.value = before === "" ? heard : before + between + heard;
	field.dispatchEvent(new CustomEvent("heard", { bubbles: true, detail: heard }));
}

/** The place whose key `target` is on, if it is on one. */
const placeOf = (target) => target.closest("[data-speak]")?.closest("[data-speaks]") ?? undefined;

/** The last press opened the microphone: the click it ends with is not another one. */
let opened = false;
document.addEventListener("pointerdown", ({ target, button }) => {
	const place = placeOf(target);
	opened = place !== undefined && speaking === undefined && button === 0;
	if (opened) {
		start(place, true);
	}
});
/** Who has spoken while they held the key has finished. Who has not only pressed it, and goes on with their hands free. */
function letGo() {
	if (speaking?.held) {
		speaking.held = false;
		speaking.released = speaking.chunks.length;
		if (speaking.voiced >= VOICED_MIN) {
			finish();
		}
	}
}
document.addEventListener("pointerup", letGo);
document.addEventListener("pointercancel", letGo);
document.addEventListener("contextmenu", (event) => {
	// A finger that stays on the key asks for nothing else.
	if (placeOf(event.target) !== undefined) {
		event.preventDefault();
	}
});
document.addEventListener("click", ({ target, detail }) => {
	const place = placeOf(target);
	// A click without a press is one of the keyboard.
	if (place === undefined || (opened && detail > 0)) {
		return;
	}
	if (speaking === undefined) {
		start(place, false);
	} else if (place.dataset.ear === "listening") {
		finish();
	} else if (place.dataset.ear === "opening") {
		drop();
	}
});
// Leaving the dialog gives it up, and Escape only that. These events stay on the dialog: they are heard on their way in.
document.addEventListener(
	"cancel",
	(event) => {
		if (speaking !== undefined) {
			event.preventDefault();
			drop();
		}
	},
	true,
);
document.addEventListener("close", drop, true);
// A page nobody sees does not listen.
document.addEventListener("visibilitychange", () => {
	if (document.visibilityState === "hidden" && speaking?.microphone !== undefined) {
		finish();
	}
});
