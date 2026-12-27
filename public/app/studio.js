// The studio's page: what goes wrong is said, a picture is made smaller before it leaves, the crop shows as it moves,
// and the keyboard decides. Everything else is the server's.

const problem = document.getElementById("problem");
const saved = document.getElementById("saved");
let hiding;

function say(element, text) {
	if (text !== undefined) {
		element.textContent = text;
	}
	problem.hidden = element !== problem;
	saved.hidden = element !== saved;
	clearTimeout(hiding);
	hiding = setTimeout(
		() => {
			element.hidden = true;
		},
		element === saved ? 2000 : 9000,
	);
}

// htmx swaps no refused answer: what the server says is shown here, as text.
document.addEventListener("htmx:responseError", ({ detail }) => say(problem, detail.xhr.responseText));
document.addEventListener("htmx:sendError", () => say(problem, problem.dataset.offline));
document.addEventListener("saved", () => say(saved));

/** The longest side of a picture that leaves the page. */
const SIDE_MAX = 1600;

/** `file` drawn again as a JPEG: smaller, upright, and without what a phone writes in it, such as the place. */
async function shrink(file) {
	const image = await createImageBitmap(file, { imageOrientation: "from-image" });
	const scale = Math.min(1, SIDE_MAX / Math.max(image.width, image.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(image.width * scale);
	canvas.height = Math.round(image.height * scale);
	const context = canvas.getContext("2d");
	context.fillStyle = "#ffffff";
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(image, 0, 0, canvas.width, canvas.height);
	image.close();
	const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
	return new File([blob], "picture.jpg", { type: "image/jpeg" });
}

/** Shows the picture `input` will send, with what takes it away again, or neither. */
async function showPicked(input, file) {
	const picture = input.parentElement.querySelector("img");
	if (file !== undefined) {
		// The page's policy allows a picture written in it, not one behind a blob's address.
		const reader = new FileReader();
		await new Promise((resolve) => {
			reader.onload = resolve;
			reader.readAsDataURL(file);
		});
		picture.src = reader.result;
	}
	picture.hidden = file === undefined;
	input.closest(".file-pick").querySelector("[data-unpick]").hidden = input.files.length === 0;
}

/** What is being made smaller: a form waits for it. */
let shrinking = Promise.resolve();
document.addEventListener("change", ({ target }) => {
	if (!target.matches("input[data-shrink]")) {
		return;
	}
	const [file] = target.files;
	if (file === undefined) {
		showPicked(target);
		return;
	}
	shrinking = shrink(file).then(
		(small) => {
			const files = new DataTransfer();
			files.items.add(small);
			target.files = files.files;
			return showPicked(target, small);
		},
		// A file the browser cannot read goes as it is: the server says it is not a picture.
		() => showPicked(target),
	);
});
document.addEventListener("htmx:confirm", (event) => {
	if (event.target.matches("form:has(input[data-shrink])")) {
		event.preventDefault();
		shrinking.then(() => event.detail.issueRequest());
	}
});

/** Shows the square the ranges of `fields` choose, as the server will read it (`cropFrom`). */
function showCrop(fields) {
	const width = Number(fields.dataset.width);
	const height = Number(fields.dataset.height);
	const side = Math.min(width, height);
	const value = (name) => Number(fields.querySelector(`[name=${name}]`).value);
	const size = value("size") * side;
	const box = [value("x") * (width - size), value("y") * (height - size), size, size].join(" ");
	const target = fields.dataset.crop;
	for (const picture of document.querySelectorAll(`#${target} svg, [data-crop-too="${target}"] svg`)) {
		picture.setAttribute("viewBox", box);
	}
}

/** The cost of what is ticked, at most. */
function showTotal(form) {
	const total = form.querySelector("[data-total]");
	if (total === null) {
		return;
	}
	const ticked = [...form.querySelectorAll("[data-cost]:checked")];
	const cost = ticked.reduce((sum, { dataset }) => sum + Number(dataset.cost), 0);
	const money = new Intl.NumberFormat(document.documentElement.lang, { style: "currency", currency: "USD" });
	total.dataset.none ??= total.textContent;
	total.textContent =
		ticked.length === 0
			? total.dataset.none
			: total.dataset.total.replace("{count}", ticked.length).replace("{cost}", money.format(cost));
}

document.addEventListener("input", ({ target }) => {
	const fields = target.closest("[data-crop]");
	if (fields !== null) {
		fields.querySelector("[name=cropped]").value = "1";
		showCrop(fields);
	}
	if (target.matches("[data-cost]")) {
		showTotal(target.form);
	}
});

/** What a button of the page does, by the attribute it has. */
const ACTIONS = {
	open: (button) => document.getElementById(button.dataset.open).showModal(),
	scene({ dataset }) {
		const sheet = document.getElementById("scene-sheet");
		sheet.querySelector("textarea").value = dataset.scene;
		sheet.querySelector("[name=withCharacter]").checked = dataset.character === "1";
		const adult = sheet.querySelector("[name=adult]");
		if (adult !== null) {
			adult.value = dataset.adult;
			adult.closest(".field").hidden = dataset.adult === "";
		}
		sheet.showModal();
	},
	close: (button) => button.closest("dialog").close(),
	add(button) {
		button.before(document.getElementById(button.dataset.add).content.cloneNode(true));
		button.previousElementSibling.querySelector("[name=adultName]").focus();
	},
	remove: (button) => button.closest(button.dataset.remove).remove(),
	print: () => window.print(),
	menu: () => document.getElementById("sidebar").toggle(),
	reveal(button) {
		const panel = document.getElementById(button.getAttribute("aria-controls"));
		panel.hidden = !panel.hidden;
		button.setAttribute("aria-expanded", String(!panel.hidden));
	},
	unpick(button) {
		const input = button.closest(".file-pick").querySelector("input");
		input.value = "";
		showPicked(input);
		input.focus();
	},
};
document.addEventListener("click", ({ target }) => {
	// Outside the panel of a sheet or a dialog, its backdrop closes it.
	if (target.matches("dialog")) {
		target.close();
	}
	const button = target.closest("button");
	for (const [name, act] of Object.entries(ACTIONS)) {
		if (button?.dataset[name] !== undefined) {
			act(button);
		}
	}
});

/** Moves to the picture before or after, or to the first. */
function move(by) {
	// Not those in a closed fold, which cannot take the focus.
	const all = [...document.querySelectorAll("[data-candidate]")].filter((one) => one.checkVisibility());
	const at = all.indexOf(document.activeElement.closest("[data-candidate]"));
	const next = all[at < 0 ? 0 : Math.min(all.length - 1, Math.max(0, at + by))];
	next?.focus();
	next?.scrollIntoView({ block: "nearest" });
}

document.addEventListener("keydown", (event) => {
	const { target, key } = event;
	const typing = target.matches("input:not([type=checkbox]), textarea, select") || target.closest("dialog") !== null;
	if (typing || event.ctrlKey || event.metaKey || event.altKey) {
		return;
	}
	if (key === "ArrowRight" || key === "ArrowLeft") {
		move(key === "ArrowRight" ? 1 : -1);
		return;
	}
	const candidate = target.closest("[data-candidate]");
	const button = /^[arf]$/i.test(key) ? candidate?.querySelector(`[data-key=${key.toLowerCase()}]`) : undefined;
	if (button) {
		event.preventDefault();
		button.click();
		return;
	}
	const reasons = candidate?.querySelectorAll("[data-key=r][aria-expanded=true] + [data-popover] button") ?? [];
	reasons[Number(key) - 1]?.click();
});
