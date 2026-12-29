// Pictures without a provider, for a first look and for the tests: a plain figure, or a plain house, in colours that
// change with each request. Nobody would take one for a real picture.

import { randomInt } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import type { Bytes } from "../../bank/pictures.ts";
import type { Drawn, ImageProvider, ImageRequest } from "./provider.ts";

const SIDE = 256;
type Color = readonly [number, number, number];
/** Whether a point is in a shape, and the shape's colour. The last shape that holds a point wins. */
type Shape = { color: Color; holds: (x: number, y: number) => boolean };

const SKIN: Color = [236, 200, 170];
const HAIR: Color = [110, 78, 52];
const COLORS: readonly Color[] = [
	[242, 201, 76],
	[86, 156, 214],
	[214, 92, 82],
	[96, 170, 112],
	[160, 122, 196],
];

const box = (color: Color, left: number, top: number, right: number, bottom: number): Shape => ({
	color,
	holds: (x, y) => x >= left && x < right && y >= top && y < bottom,
});
const disc = (color: Color, cx: number, cy: number, radius: number): Shape => ({
	color,
	holds: (x, y) => (x - cx) ** 2 + (y - cy) ** 2 < radius ** 2,
});

const pick = (): Color => COLORS[randomInt(COLORS.length)] ?? HAIR;

/** A child, dressed, one arm raised by a different amount each time. */
function figure(): Shape[] {
	const top = pick();
	const raised = randomInt(20, 90);
	return [
		disc(HAIR, 128, 66, 38),
		disc(SKIN, 128, 74, 30),
		disc(HAIR, 118, 72, 3),
		disc(HAIR, 138, 72, 3),
		box(pick(), 106, 170, 150, 232),
		box(top, 100, 104, 156, 176),
		box(top, 74, 110, 100, 126),
		disc(SKIN, 72, 118, 9),
		box(top, 156, 134 - raised / 2, 182, 150 - raised / 2),
		disc(SKIN, 184, 142 - raised / 2, 9),
		box([170, 50, 45], 100, 226, 126, 240),
		box([170, 50, 45], 130, 226, 156, 240),
	];
}

function house(): Shape[] {
	const roof = pick();
	return [
		box([244, 236, 220], 66, 120, 190, 220),
		{ color: roof, holds: (x, y) => y >= 60 && y < 122 && Math.abs(x - 128) < (y - 56) * 1.2 },
		box(pick(), 114, 162, 142, 220),
		box([176, 212, 232], 78, 138, 102, 162),
		box([176, 212, 232], 154, 138, 178, 162),
	];
}

function chunk(type: string, data: Buffer): Buffer {
	const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
	const framed = Buffer.alloc(body.length + 8);
	framed.writeUInt32BE(data.length, 0);
	body.copy(framed, 4);
	framed.writeUInt32BE(crc32(body), body.length + 4);
	return framed;
}

/** `shapes` on white, as a PNG. */
function png(shapes: readonly Shape[]): Bytes {
	const rows = Buffer.alloc((SIDE * 3 + 1) * SIDE, 255);
	for (let y = 0; y < SIDE; y++) {
		rows[y * (SIDE * 3 + 1)] = 0;
		for (let x = 0; x < SIDE; x++) {
			const color = shapes.findLast((shape) => shape.holds(x, y))?.color;
			if (color !== undefined) {
				rows.set(color, y * (SIDE * 3 + 1) + 1 + x * 3);
			}
		}
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(SIDE, 0);
	header.writeUInt32BE(SIDE, 4);
	header.set([8, 2, 0, 0, 0], 8);
	return new Uint8Array(
		Buffer.concat([
			Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
			chunk("IHDR", header),
			chunk("IDAT", deflateSync(rows)),
			chunk("IEND", Buffer.alloc(0)),
		]),
	);
}

export class FakeImages implements ImageProvider {
	readonly name = "fake";
	readonly model = "fake";
	readonly highest = 0;
	readonly takesStylePicture = true;

	async draw({ prompt }: ImageRequest): Promise<Drawn> {
		return { data: png(prompt.includes("There is nobody in the picture") ? house() : figure()) };
	}
}
