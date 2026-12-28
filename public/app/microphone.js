// The microphone, for any page that listens: what opens it, what is a voice, and a phrase as a file. It adds nothing to a
// page by itself, so a script imports it.

const RATE = 16_000;
/** How many chunks of sound come each second (`recorder.js`). */
export const PER_SECOND = 10;
/** The chunks with a voice a phrase needs: a door or a cup has fewer. */
export const VOICED_MIN = 3;
/** How many chunks are kept from before a voice is heard, for its first sound. */
export const BEFORE = 5;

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

/** Sends a phrase to `path`, which answers what it makes of it. */
export const send = (path, chunks) =>
	fetch(path, {
		method: "POST",
		headers: { "hx-request": "true", "content-type": "audio/wav" },
		body: wav(chunks),
	});

/**
 * Opens the microphone, whose chunks go to `heed`. `recorder` is the address of what cuts them. Rejects, with nothing left
 * open, when it cannot be used. It takes a while, above all the first time, when the browser asks: if `isWanted` says no
 * by then, it is closed at once, and there is nothing to give.
 */
export async function open(recorder, heed, isWanted) {
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
	});
	let context;
	let node;
	const close = async () => {
		if (node !== undefined) {
			node.port.onmessage = null;
		}
		for (const track of stream.getTracks()) {
			track.stop();
		}
		await context?.close();
	};
	try {
		context = new AudioContext();
		await context.audioWorklet.addModule(recorder);
		const source = context.createMediaStreamSource(stream);
		node = new AudioWorkletNode(context, "recorder", { numberOfOutputs: 0 });
		node.port.onmessage = ({ data }) => heed(data);
		source.connect(node);
		await context.resume();
	} catch (error) {
		await close();
		throw error;
	}
	if (!isWanted()) {
		await close();
		return undefined;
	}
	return { close };
}

/** Why it could not be opened, as the name of the text that says so. */
export function whyNot(error) {
	if (!window.isSecureContext) {
		return "micInsecure";
	}
	return error?.name === "NotFoundError" ? "micMissing" : "micDenied";
}

/** How high to show a level, from 0 to 1. Twice as loud a voice does not sound it: a quiet one is still seen. */
export const heightOf = (level) => Math.min(1, Math.sqrt(level * 6)).toFixed(2);

/** A room is never silent: after a muted stretch, any noise would pass for a voice, and for long. */
const ROOM_MIN = 0.004;

/** Tells how loud each chunk is, and whether that is a voice: well above the quietest of late, which is the room. */
export function ear() {
	let room = 0.01;
	return (chunk) => {
		const level = Math.sqrt(chunk.reduce((sum, sample) => sum + sample * sample, 0) / chunk.length);
		room = Math.max(ROOM_MIN, level < room ? room * 0.7 + level * 0.3 : room * 1.005);
		return { level, voice: level > Math.max(0.012, room * 3) };
	};
}
