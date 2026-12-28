// Choosing the square a card keeps of a picture. The picture moves under a frame that stays: a finger or the mouse
// drags it, two fingers or the wheel make it larger, and the buttons, the range and the keyboard do the same.
//
// The square is kept in the dialog's own fields, in parts of the picture's shorter side, as the server reads it
// (`cropFrom`). It goes to the server at once, or to the form that `data-cropper` names, which sends it later.

const sidesOf = ({ dataset }) => {
	const [width, height] = [Number(dataset.width), Number(dataset.height)];
	const side = Math.min(width, height);
	return { side, across: width / side, down: height / side, least: Number(dataset.min) };
};
const cropField = (cropper, name) => cropper.querySelector(`input[name=${name}]`);
const readCrop = (cropper) => ({
	x: Number(cropField(cropper, "x").value),
	y: Number(cropField(cropper, "y").value),
	size: Number(cropField(cropper, "size").value),
});
const within = (value, least, most) => Math.min(most, Math.max(least, value));
/** The largest square, in the middle of the picture. */
const largest = (cropper) => {
	const { across, down } = sidesOf(cropper);
	return { x: (across - 1) / 2, y: (down - 1) / 2, size: 1 };
};

/** Keeps `crop` inside the picture, and shows it. */
function setCrop(cropper, { x, y, size }) {
	const { side, across, down, least } = sidesOf(cropper);
	const kept = within(size, least, 1);
	const square = { x: within(x, 0, across - kept), y: within(y, 0, down - kept), size: kept };
	for (const [name, value] of Object.entries(square)) {
		cropField(cropper, name).value = String(Math.round(value * 10000) / 10000);
	}
	const box = [square.x, square.y, square.size, square.size].map((part) => part * side);
	cropper.querySelector(".cropper-stage").setAttribute("viewBox", box.join(" "));
	cropper.querySelector("[data-zoom-range]").value = String((1 - kept) / (1 - least));
}

/** Makes the picture `factor` times larger around a point of the frame, given as parts of its side. */
function zoomBy(cropper, factor, at = { x: 0.5, y: 0.5 }) {
	const { x, y, size } = readCrop(cropper);
	const next = within(size / factor, sidesOf(cropper).least, 1);
	setCrop(cropper, { x: x + at.x * (size - next), y: y + at.y * (size - next), size: next });
}

// One dialog frames several pictures, one after the other (`import.js`): it is told the square of the one it opens for.
document.addEventListener("framed", ({ target, detail }) => setCrop(target, detail ?? largest(target)));

/** The fingers, or the mouse, that hold a picture now. */
const fingers = new Map();
const partOf = (stage, { clientX, clientY }) => {
	const box = stage.getBoundingClientRect();
	return { x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height };
};
const middle = ([one, other = one]) => ({ x: (one.x + other.x) / 2, y: (one.y + other.y) / 2 });
const apart = ([one, other]) => (other === undefined ? 1 : Math.hypot(one.x - other.x, one.y - other.y));

document.addEventListener("pointerdown", (event) => {
	const stage = event.target.closest(".cropper-stage");
	if (stage !== null && fingers.size < 2) {
		stage.setPointerCapture(event.pointerId);
		fingers.set(event.pointerId, partOf(stage, event));
	}
});
document.addEventListener("pointermove", (event) => {
	const stage = event.target.closest?.(".cropper-stage") ?? null;
	if (stage === null || !fingers.has(event.pointerId)) {
		return;
	}
	const cropper = stage.closest(".cropper");
	const before = [...fingers.values()];
	fingers.set(event.pointerId, partOf(stage, event));
	const after = [...fingers.values()];
	const { x, y, size } = readCrop(cropper);
	const [from, to] = [middle(before), middle(after)];
	setCrop(cropper, { x: x + (from.x - to.x) * size, y: y + (from.y - to.y) * size, size });
	zoomBy(cropper, apart(after) / Math.max(0.01, apart(before)), to);
});
for (const name of ["pointerup", "pointercancel"]) {
	document.addEventListener(name, ({ pointerId }) => fingers.delete(pointerId));
}
document.addEventListener(
	"wheel",
	(event) => {
		const stage = event.target.closest(".cropper-stage");
		if (stage !== null) {
			event.preventDefault();
			zoomBy(stage.closest(".cropper"), Math.exp(-event.deltaY / 400), partOf(stage, event));
		}
	},
	{ passive: false },
);
document.addEventListener("keydown", (event) => {
	const cropper = event.target.closest?.(".cropper-stage")?.closest(".cropper");
	const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
	if (cropper === undefined || cropper === null) {
		return;
	}
	if (event.key in moves) {
		const [across, down] = moves[event.key];
		const { x, y, size } = readCrop(cropper);
		setCrop(cropper, { x: x + across * 0.02, y: y + down * 0.02, size });
	} else if (event.key === "+" || event.key === "=") {
		zoomBy(cropper, 1.1);
	} else if (event.key === "-") {
		zoomBy(cropper, 1 / 1.1);
	} else {
		return;
	}
	event.preventDefault();
});
document.addEventListener("click", ({ target }) => {
	const button = target.closest("[data-zoom]");
	if (button !== null) {
		zoomBy(button.closest(".cropper"), button.dataset.zoom === "1" ? 1.2 : 1 / 1.2);
	}
});
document.addEventListener("input", ({ target }) => {
	if (target.matches("[data-zoom-range]")) {
		const cropper = target.closest(".cropper");
		const size = 1 - Number(target.value) * (1 - sidesOf(cropper).least);
		zoomBy(cropper, readCrop(cropper).size / size);
	}
});

// The square of a picture that is not a card yet waits in the form that will add it.
document.addEventListener("submit", (event) => {
	const cropper = event.target;
	if (!cropper.matches(".cropper") || cropper.dataset.cropper === "") {
		return;
	}
	event.preventDefault();
	const { side, across, down } = sidesOf(cropper);
	const whole = event.submitter?.name === "whole";
	const square = readCrop(cropper);
	for (const input of document.getElementById(cropper.dataset.cropper).querySelectorAll("[data-crop-value]")) {
		input.value = whole ? "" : String(square[input.dataset.cropValue]);
	}
	const box = whole ? [0, 0, across, down] : [square.x, square.y, square.size, square.size];
	for (const picture of document.querySelectorAll(`[data-cropped="${cropper.dataset.cropper}"] > svg`)) {
		picture.setAttribute("viewBox", box.map((part) => part * side).join(" "));
	}
	if (whole) {
		setCrop(cropper, largest(cropper));
	}
	cropper.closest("dialog").close();
});
