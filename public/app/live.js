// The live display: it listens while the parent holds the button, or keeps listening when the family allows it, sends
// what was said to this app, and shows the picture it answers. When in doubt, the screen stays as it is.

const RATE = 16_000;
/** Chunks a second (`recorder.js`), and how many are kept from before a voice is heard. */
const PER_SECOND = 10;
const BEFORE = 5;
/** A phrase ends after this many quiet chunks, and is sent at once past the longest. */
const QUIET_CHUNKS = 7;
const PHRASE_MAX = 15 * PER_SECOND;
const HOLD_MAX = 50 * PER_SECOND;
/** The chunks with a voice a phrase needs: a door or a cup has fewer. */
const VOICED_MIN = 3;
/** Continuous listening stops by itself after ten minutes with no voice. */
const QUIET_MAX = 10 * 60 * PER_SECOND;

const live = document.getElementById("live");
const stage = document.getElementById("stage");
const status = document.getElementById("status");
const heard = document.getElementById("heard");
const talk = document.getElementById("talk");
const listen = document.getElementById("listen");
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
		if (response.ok) {
			show(await response.text(), turn);
		}
	} catch {
		say(texts.hearFailed);
	}
}

// The sound.

/** A phrase's chunks as a WAV file, 16 bits. */
function wav(chunks) {
	const samples = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
	const bytes = new DataView(new ArrayBuffer(44 + samples * 2));
	const tag = (at, text) => {
		for (let index = 0; index < text.length; index++) {
			bytes.setUint8(at + index, text.charCodeAt(index));
		}
	};
	tag(0, "RIFF");
	bytes.setUint32(4, 36 + samples * 2, true);
	tag(8, "WAVEfmt ");
	bytes.setUint32(16, 16, true);
	bytes.setUint16(20, 1, true);
	bytes.setUint16(22, 1, true);
	bytes.setUint32(24, RATE, true);
	bytes.setUint32(28, RATE * 2, true);
	bytes.setUint16(32, 2, true);
	bytes.setUint16(34, 16, true);
	tag(36, "data");
	bytes.setUint32(40, samples * 2, true);
	let at = 44;
	for (const chunk of chunks) {
		for (const sample of chunk) {
			bytes.setInt16(at, Math.max(-1, Math.min(1, sample)) * 32_767, true);
			at += 2;
		}
	}
	return bytes.buffer;
}

async function send(chunks) {
	const turn = ++asked;
	say(texts.thinking);
	try {
		const response = await fetch("/live/hear", {
			method: "POST",
			headers: { "hx-request": "true", "content-type": "audio/wav" },
			body: wav(chunks),
		});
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

/** Opens the microphone, whose chunks go to `heed`. Rejects, with nothing left open, when it cannot be used. */
async function open(heed) {
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
	});
	let context;
	let recorder;
	const close = async () => {
		if (recorder !== undefined) {
			recorder.port.onmessage = null;
		}
		for (const track of stream.getTracks()) {
			track.stop();
		}
		await context?.close();
	};
	try {
		context = new AudioContext();
		await context.audioWorklet.addModule(texts.recorder);
		const source = context.createMediaStreamSource(stream);
		recorder = new AudioWorkletNode(context, "recorder", { numberOfOutputs: 0 });
		recorder.port.onmessage = ({ data }) => heed(data);
		source.connect(recorder);
		await context.resume();
	} catch (error) {
		await close();
		throw error;
	}
	return { close };
}

function whyNot(error) {
	if (!window.isSecureContext) {
		return texts.micInsecure;
	}
	return error?.name === "NotFoundError" ? texts.micMissing : texts.micDenied;
}

/** How loud a chunk is, and whether that is a voice: well above the quietest of late, which is the room. */
let room = 0.01;
/** A room is never silent: after a muted stretch, any noise would pass for a voice, and for long. */
const ROOM_MIN = 0.004;
function isVoice(chunk) {
	const level = Math.sqrt(chunk.reduce((sum, sample) => sum + sample * sample, 0) / chunk.length);
	room = Math.max(ROOM_MIN, level < room ? room * 0.7 + level * 0.3 : room * 1.005);
	return level > Math.max(0.012, room * 3);
}

// Hold to talk: the microphone is open only while the button is down.

let holding;

async function startHolding() {
	if (holding !== undefined || continuous !== undefined) {
		return;
	}
	const mine = { chunks: [], ended: false };
	holding = mine;
	talk.dataset.on = "true";
	say(texts.hearing);
	try {
		const opened = await open((chunk) => {
			mine.chunks.push(chunk);
			if (mine.chunks.length >= HOLD_MAX) {
				stopHolding();
			}
		});
		// Let go before the microphone was open, as the first time, when the browser asks.
		if (mine.ended) {
			await opened.close();
		} else {
			mine.microphone = opened;
		}
	} catch (error) {
		if (holding === mine) {
			holding = undefined;
		}
		delete talk.dataset.on;
		say(whyNot(error));
	}
}

function stopHolding() {
	const mine = holding;
	if (mine === undefined) {
		return;
	}
	holding = undefined;
	mine.ended = true;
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
		const voice = isVoice(chunk);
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
	const mine = {};
	continuous = mine;
	listen.setAttribute("aria-pressed", "true");
	live.dataset.listening = "true";
	talk.disabled = true;
	say(texts.continuousOn);
	try {
		const opened = await open(heedPhrases());
		if (continuous === mine) {
			mine.microphone = opened;
		} else {
			await opened.close();
		}
	} catch (error) {
		stopListening(whyNot(error));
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

stage.addEventListener("click", clear);
document.addEventListener("click", ({ target }) => {
	const card = target.closest("[data-show]");
	if (card !== null) {
		showCard(card.dataset.show);
		return;
	}
	const toggle = target.closest("[data-toggle]");
	if (toggle !== null) {
		const panel = document.getElementById(toggle.dataset.toggle);
		panel.hidden = !panel.hidden;
		toggle.setAttribute("aria-expanded", String(!panel.hidden));
		if (panel === heard && heard.textContent === "") {
			heard.textContent = texts.heardNothing;
		}
		panel.querySelector("input")?.focus();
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
