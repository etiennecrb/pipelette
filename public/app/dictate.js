// Speaking in the place of typing, in a dialog of the studio: one press opens the microphone, and another one closes it, or
// a silence does. What was said is written down by the server and goes in the field, for the person to read: nothing is
// done with it before.

import { BEFORE, ear, open, PER_SECOND, send, VOICED_MIN, whyNot } from "./microphone.js";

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
	// Twice as loud a voice does not sound it: a quiet one is still seen.
	const heights = levels.map((level) => Math.min(1, Math.sqrt(level * 6)).toFixed(2));
	place.style.setProperty("--voice", heights[0] ?? 0);
	const bars = [...place.querySelectorAll(".bars > i")];
	for (const [index, bar] of bars.entries()) {
		bar.style.setProperty("--voice", heights[Math.abs(index - (bars.length - 1) / 2)] ?? 0);
	}
}

const warn = (text) => document.dispatchEvent(new CustomEvent("warn", { detail: text }));

async function start(place) {
	const mine = { place, chunks: [], first: undefined, last: 0, voiced: 0 };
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
		const quiet = mine.chunks.length - mine.last;
		if (mine.voiced < VOICED_MIN ? quiet >= SILENT_MAX : quiet >= QUIET_MAX || mine.chunks.length >= SPOKEN_MAX) {
			finish({ sure: mine.voiced >= VOICED_MIN });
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

document.addEventListener("click", ({ target }) => {
	const place = target.closest("[data-speak]")?.closest("[data-speaks]");
	if (place === undefined || place === null) {
		return;
	}
	if (speaking === undefined) {
		start(place);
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
