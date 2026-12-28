// A picture made ready to leave the page: smaller, upright, and without what a phone writes in it, such as the place. It
// adds nothing to a page by itself, so a script imports it.

/** The longest side of a picture that leaves the page. */
const SIDE_MAX = 1600;

/** `file` drawn again as a JPEG. Of a `square`, given in parts of the shorter side, nothing around it leaves the page. */
export async function shrink(file, square) {
	const image = await createImageBitmap(file, { imageOrientation: "from-image" });
	const side = Math.min(image.width, image.height);
	const { x, y, size } = square ?? {};
	const [left, top, width, height] =
		square === undefined
			? [0, 0, image.width, image.height]
			: [x, y, size, size].map((part) => Math.round(part * side));
	const scale = Math.min(1, SIDE_MAX / Math.max(width, height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(width * scale);
	canvas.height = Math.round(height * scale);
	const context = canvas.getContext("2d");
	context.fillStyle = "#ffffff";
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(image, left, top, width, height, 0, 0, canvas.width, canvas.height);
	image.close();
	const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
	return new File([blob], "picture.jpg", { type: "image/jpeg" });
}

/** `file` as an address. The page's policy allows a picture written in it, not one behind a blob's address. */
export function written(file) {
	const reader = new FileReader();
	return new Promise((resolve) => {
		reader.onload = () => resolve(reader.result);
		reader.readAsDataURL(file);
	});
}
