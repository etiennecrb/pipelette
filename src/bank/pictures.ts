// Every picture the app keeps, as bytes in the database. What it says it is comes from its own bytes, never from a
// name or a header, and one that is not what it should be is refused.

import type { Database } from "../db/database.ts";
import { Refused } from "./refused.ts";

export type PictureType = "image/jpeg" | "image/png" | "image/webp";
/** Where a picture comes from, which says who may be sent it (`modelPicture`). */
export type Origin = "generated" | "starter" | "drawing" | "upload" | "arasaac";
export type Bytes = Uint8Array<ArrayBuffer>;
export type Picture = { type: PictureType; data: Bytes };

/** The widest and tallest a picture may be: a phone's photo is, and a file made to fill the memory is not. */
const SIDE_MAX = 12_000;

const text = (data: Uint8Array, start: number, end: number) =>
	String.fromCharCode(...data.subarray(start, Math.min(end, data.length)));

type Size = { width: number; height: number };

function jpegSize(data: Uint8Array): Size | undefined {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	let at = 2;
	while (at + 9 < data.length && data[at] === 0xff) {
		const marker = data[at + 1] ?? 0;
		// The frame's header, which holds the size: SOF0 to SOF15, but the three markers among them that are not one.
		if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
			return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
		}
		at += marker === 0xff ? 1 : 2 + view.getUint16(at + 2);
	}
	return undefined;
}

function pngSize(data: Uint8Array): Size | undefined {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	return data.length < 24 ? undefined : { width: view.getUint32(16), height: view.getUint32(20) };
}

function webpSize(data: Uint8Array): Size | undefined {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	if (data.length < 30) {
		return undefined;
	}
	switch (text(data, 12, 16)) {
		case "VP8 ":
			return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
		case "VP8L": {
			const bits = view.getUint32(21, true);
			return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
		}
		case "VP8X":
			return {
				width: 1 + (view.getUint16(24, true) | ((data[26] ?? 0) << 16)),
				height: 1 + (view.getUint16(27, true) | ((data[29] ?? 0) << 16)),
			};
		default:
			return undefined;
	}
}

/** What `data` is and its size, read from its bytes, or `undefined` when it is no picture the app takes. */
export function readPicture(data: Bytes): (Picture & Size) | undefined {
	let type: PictureType;
	let size: Size | undefined;
	if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
		type = "image/jpeg";
		size = jpegSize(data);
	} else if (text(data, 0, 8) === "\x89PNG\r\n\x1a\n") {
		type = "image/png";
		size = pngSize(data);
	} else if (text(data, 0, 4) === "RIFF" && text(data, 8, 12) === "WEBP") {
		type = "image/webp";
		size = webpSize(data);
	} else {
		return undefined;
	}
	const fits = (side: number) => side > 0 && side <= SIDE_MAX;
	return size !== undefined && fits(size.width) && fits(size.height) ? { type, data, ...size } : undefined;
}

/** Keeps `data` as a picture from `origin`, and gives its id. One of the starter's is kept once, however often it is used. */
export function keepPicture(db: Database, origin: Origin, data: Bytes): number {
	const picture = readPicture(data);
	if (picture === undefined) {
		throw new Refused("notAPicture");
	}
	if (origin === "starter") {
		const same = db.get<{ id: number }>("SELECT id FROM pictures WHERE origin = 'starter' AND data = :data", { data });
		if (same !== undefined) {
			return same.id;
		}
	}
	return db.insert(
		`INSERT INTO pictures (origin, type, width, height, data, created_at)
		 VALUES (:origin, :type, :width, :height, :data, :now)`,
		{ origin, ...picture, now: new Date().toISOString() },
	);
}

export function pictureOf(db: Database, id: number): Picture | undefined {
	return db.get<Picture>("SELECT type, data FROM pictures WHERE id = :id", { id });
}

/**
 * Picture `id` as a model may be sent it: one a model made, the starter's, or a drawing given for that. A family's own
 * picture and an ARASAAC pictogram never leave the app, whoever asks.
 */
export function modelPicture(db: Database, id: number): Picture {
	const picture = db.get<Picture & { origin: Origin }>("SELECT origin, type, data FROM pictures WHERE id = :id", {
		id,
	});
	if (picture === undefined || picture.origin === "upload" || picture.origin === "arasaac") {
		throw new Error(`picture ${id} is not one a model may be sent`);
	}
	return { type: picture.type, data: picture.data };
}

/** `data`, a JPEG, without what a camera writes in it, such as where it was taken. Any other picture is refused. */
export function withoutMetadata(data: Bytes): Bytes {
	if (readPicture(data)?.type !== "image/jpeg") {
		throw new Refused("notAPicture");
	}
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const kept: Uint8Array[] = [data.subarray(0, 2)];
	let at = 2;
	while (at + 4 <= data.length && data[at] === 0xff) {
		const marker = data[at + 1] ?? 0;
		if (marker === 0xff) {
			at += 1;
			continue;
		}
		// The picture itself starts here, and nothing after it is a header.
		if (marker === 0xda) {
			kept.push(data.subarray(at));
			break;
		}
		const end = at + 2 + view.getUint16(at + 2);
		// APP1 to APP15 and comments: Exif, XMP, a maker's notes. APP0 and the tables stay.
		if (!((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe)) {
			kept.push(data.subarray(at, end));
		}
		at = end;
	}
	return new Uint8Array(Buffer.concat(kept));
}
