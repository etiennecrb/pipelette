// A recording as the live display's page sends it: WAV, 16 kHz, mono, 16 bits. Its length is read from its own bytes,
// so that what it costs never depends on what a page says.

import type { Bytes } from "../bank/pictures.ts";

export const RATE = 16_000;
const HEADER = 44;
const BYTES_PER_SECOND = RATE * 2;
/** Shorter than this, there is no word in it. */
const SECONDS_MIN = 0.2;
export const SECONDS_MAX = 60;

export type Recording = { bytes: Bytes; seconds: number };

const tag = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

/** `bytes` as a recording, or `undefined` when it is not one the page makes. */
export function readRecording(bytes: Bytes): Recording | undefined {
	if (bytes.length <= HEADER || tag(bytes, 0) !== "RIFF" || tag(bytes, 8) !== "WAVE" || tag(bytes, 36) !== "data") {
		return undefined;
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const plain =
		view.getUint16(20, true) === 1 &&
		view.getUint16(22, true) === 1 &&
		view.getUint32(24, true) === RATE &&
		view.getUint16(34, true) === 16;
	const seconds = (bytes.length - HEADER) / BYTES_PER_SECOND;
	return plain && seconds >= SECONDS_MIN && seconds <= SECONDS_MAX ? { bytes, seconds } : undefined;
}

/** A recording of `seconds` of silence, to try a provider with. */
export function silence(seconds: number): Recording {
	const size = Math.round(seconds * BYTES_PER_SECOND);
	const bytes = new Uint8Array(HEADER + size);
	const view = new DataView(bytes.buffer);
	for (const [at, text] of [
		[0, "RIFF"],
		[8, "WAVE"],
		[12, "fmt "],
		[36, "data"],
	] as const) {
		bytes.set(Buffer.from(text, "latin1"), at);
	}
	view.setUint32(4, 36 + size, true);
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, RATE, true);
	view.setUint32(28, BYTES_PER_SECOND, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	view.setUint32(40, size, true);
	return { bytes, seconds };
}
