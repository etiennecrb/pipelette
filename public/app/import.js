// The import: pictures that one picks, takes, drops on the bank or pastes. Each has a row in a dialog, with the name of its
// card, and all of them are sent at once, each by itself: one that the server refuses stays there, and says why.

const dialog = document.getElementById("import");
const form = dialog.querySelector("form");
const rows = form.querySelector("ul");
const template = dialog.querySelector("template");
const title = dialog.querySelector("h2");
const send = form.querySelector("[type=submit]");
const cropper = document.querySelector("#import-crop .cropper");
const drop = document.getElementById("import-drop");

/** How many are sent side by side. */
const AT_ONCE = 3;
/** What was picked for each row: the file itself, and the smaller one that a card is made of. */
const picked = new WeakMap();
/** What came of the pictures sent, until the server is asked what to say of them all. */
const came = { added: [], removed: [], drawing: [] };
let numbered = 0;
/** Pictures are being "read", or "sent": one thing at a time. */
let doing;
/** The rows still to send. */
let waiting = [];

const warn = (detail) => document.dispatchEvent(new CustomEvent("warn", { detail }));
const { offline } = document.getElementById("problem").dataset;

/** Says on the button what it would do, or that it is being done. */
function showCount() {
	const count = rows.childElementCount;
	const { one, many = one, sending } = send.dataset;
	const text = count === 1 ? one : many.replace("{count}", count);
	send.textContent = doing === "sent" ? sending : text;
	send.disabled = doing !== undefined || count === 0;
}
function setDoing(what) {
	doing = what;
	showCount();
}

/** How the names that phones, screenshots and the web give begin. */
const MADE = /^(image|img|photo|picture|pic|screen|capture|untitled|sans titre|unnamed|download|telecharge)/;
/** The name a person gave to `file`, or nothing when a machine did. */
function nameOf({ name }) {
	const words = name
		.replace(/\.\w+$/, "")
		.replaceAll(/[\s._-]+/g, " ")
		.trim()
		.toLocaleLowerCase();
	const plain = words.normalize("NFD").replaceAll(/\p{Mn}/gu, "");
	return /\d/.test(plain) || MADE.test(plain) ? "" : words;
}

/** Adds the row of `file`, or gives `false` when the browser cannot read it. `name` is that of its card, once known. */
async function addRow(file, name) {
	const { shrink, written } = await import("./shrink.js");
	const small = await shrink(file).catch(() => undefined);
	if (small === undefined) {
		return false;
	}
	const picture = new Image();
	picture.src = await written(small);
	await picture.decode();
	const row = template.content.firstElementChild.cloneNode(true);
	numbered++;
	row.id = `import-${numbered}`;
	picked.set(row, { file, small });
	const [svg, image] = [row.querySelector("svg"), row.querySelector("image")];
	svg.parentElement.dataset.cropped = row.id;
	svg.setAttribute("viewBox", `0 0 ${picture.naturalWidth} ${picture.naturalHeight}`);
	image.setAttribute("href", picture.src);
	image.setAttribute("width", picture.naturalWidth);
	image.setAttribute("height", picture.naturalHeight);
	for (const way of row.querySelectorAll("[name=way]")) {
		way.name = `way-${numbered}`;
	}
	const label = row.querySelector("[name=label]");
	label.value = (name ?? nameOf(file)).slice(0, label.maxLength);
	label.readOnly = name !== undefined;
	rows.append(row);
	window.htmx.process(row);
	if (label.value !== "") {
		window.htmx.trigger(label, "known");
	}
	return true;
}

/** Opens the dialog with a row for each of `files`, below those that are there. */
async function bring(files, name) {
	if (files.length === 0 || doing !== undefined) {
		return;
	}
	setDoing("read");
	title.textContent = name === undefined ? title.dataset.many : title.dataset.one;
	const lost = [];
	let opened = dialog.open;
	try {
		// One by one: a phone's photos are large, and all of them at once would fill its memory.
		for (const file of files) {
			const isRead = await addRow(file, name);
			if (opened && !dialog.open) {
				// It was closed meanwhile: nothing brings it back.
				rows.replaceChildren();
				break;
			}
			if (!isRead) {
				lost.push(file.name);
			} else if (!opened) {
				opened = true;
				dialog.showModal();
				title.tabIndex = -1;
				title.focus();
			}
			showCount();
		}
	} catch {
		// What reads them is fetched with the first one, and the connection was lost.
		warn(offline);
	} finally {
		setDoing(undefined);
	}
	if (lost.length > 0) {
		warn(`${lost.join(", ")} – ${dialog.dataset.unreadable}`);
	}
	if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
		[...rows.querySelectorAll("[name=label]")].find(({ value }) => value === "")?.focus();
	}
}

document.addEventListener("change", ({ target }) => {
	if (target.matches("input[data-import]")) {
		const name = target.dataset.import;
		bring([...target.files], name === "" ? undefined : name);
		// The same one may be picked again.
		target.value = "";
	}
});

/** Where the row's own picture is framed: the dialog is the same for them all, and is told of this one as it opens. */
function frame(row) {
	const image = row.querySelector("image");
	const [width, height] = [image.getAttribute("width"), image.getAttribute("height")];
	const kept = Object.fromEntries(
		[...row.querySelectorAll("[data-crop-value]")].map(({ dataset, value }) => [dataset.cropValue, Number(value)]),
	);
	Object.assign(cropper.dataset, { cropper: row.id, width, height });
	cropper.querySelector(".cropper-stage").replaceChildren(image.cloneNode());
	// The fields of a picture that nobody framed are empty.
	cropper.dispatchEvent(new CustomEvent("framed", { bubbles: true, detail: kept.size > 0 ? kept : undefined }));
}
rows.addEventListener("click", ({ target }) => {
	const row = target.closest("li");
	if (target.closest("[data-open]") !== null) {
		frame(row);
	} else if (target.closest("[data-leave-out]") !== null) {
		const next = row.nextElementSibling ?? row.previousElementSibling;
		waiting = waiting.filter((one) => one !== row);
		row.remove();
		showCount();
		if (next === null) {
			dialog.close();
		} else {
			next.querySelector("[data-leave-out]").focus();
		}
	}
});
rows.addEventListener("keydown", (event) => {
	const { key, target, isComposing } = event;
	if (key === "Enter" && !isComposing && target.matches("[name=label]")) {
		// It goes on to the next picture, and does not send them all.
		event.preventDefault();
		const next = target.closest("li").nextElementSibling?.querySelector("[name=label]");
		(next ?? send).focus();
	}
});

function refuse(row, text) {
	const problem = row.querySelector("[data-problem]");
	problem.textContent = text;
	problem.hidden = false;
	row.querySelector("[name=label]").setAttribute("aria-invalid", "true");
	// A card may have come with that name meanwhile.
	window.htmx.trigger(row.querySelector("[name=label]"), "known");
}
rows.addEventListener("input", ({ target }) => {
	const row = target.closest("li");
	row.querySelector("[data-problem]").hidden = true;
	row.querySelector("[name=label]").removeAttribute("aria-invalid");
});

/** Sends the picture of `row`, which leaves the list once the server has it. */
async function sendRow(row) {
	const { file, small } = picked.get(row);
	const values = new FormData();
	for (const { name, value } of row.querySelectorAll("[name=label], input[type=hidden]")) {
		values.set(name, value);
	}
	const way = row.querySelector("[type=radio]:checked")?.value ?? "card";
	row.setAttribute("aria-busy", "true");
	try {
		if (way === "order" && values.get("size") !== "") {
			// What was cropped away, such as someone beside the place, leaves the page with nobody.
			const { shrink } = await import("./shrink.js");
			const square = Object.fromEntries(["x", "y", "size"].map((name) => [name, Number(values.get(name))]));
			values.set("picture", await shrink(file, square));
		} else {
			values.set("picture", small);
		}
		const answer = await fetch(`/studio/upload/${way}`, {
			method: "POST",
			headers: { "hx-request": "true" },
			body: values,
		});
		if (!answer.ok) {
			refuse(row, await answer.text());
			return;
		}
		const its = await answer.json();
		for (const name of Object.keys(came)) {
			came[name].push(...(its[name] ?? []));
		}
		row.remove();
	} catch {
		refuse(row, offline);
	} finally {
		row.removeAttribute("aria-busy");
	}
}

/** Asks the server what to say of the pictures it has, and where to go. The page is another one then. */
async function finish(alone) {
	if (Object.values(came).every(({ length }) => length === 0)) {
		setDoing(undefined);
		return;
	}
	const values = { ...came, ...(alone ? { alone: "1" } : {}) };
	try {
		await window.htmx.ajax("POST", "/studio/upload/done", { values, swap: "none" });
	} catch {
		// The connection was lost, which is said already: the pictures are in the bank all the same.
		setDoing(undefined);
	}
}

form.addEventListener("submit", async (event) => {
	event.preventDefault();
	if (doing !== undefined) {
		return;
	}
	// The one picture for a card whose name is known.
	const alone = rows.querySelector("[name=label][readonly]") !== null;
	waiting = [...rows.children];
	setDoing("sent");
	const sendNext = async () => {
		for (let row = waiting.shift(); row !== undefined; row = waiting.shift()) {
			await sendRow(row);
		}
	};
	await Promise.all(Array.from({ length: AT_ONCE }, sendNext));
	if (rows.childElementCount === 0 || !dialog.open) {
		rows.replaceChildren();
		await finish(alone);
		return;
	}
	setDoing(undefined);
	rows.querySelector("[data-problem]:not([hidden])")?.closest("li").scrollIntoView({ block: "nearest" });
});
dialog.addEventListener("close", () => {
	// Those that are not sent yet stay here. What the server has already is said, and can be taken back.
	waiting = [];
	if (doing === undefined) {
		rows.replaceChildren();
		finish(false);
	}
});

if (dialog.dataset.anywhere !== undefined) {
	const isImage = ({ type }) => type.startsWith("image/");
	let over;
	const hideDrop = () => drop.togglePopover(false);
	document.addEventListener("dragover", (event) => {
		if (!event.dataTransfer.types.includes("Files")) {
			return;
		}
		event.preventDefault();
		drop.hidden = false;
		drop.togglePopover(true);
		// It comes many times a second for as long as something is held over the page.
		clearTimeout(over);
		over = setTimeout(hideDrop, 700);
	});
	document.addEventListener("drop", (event) => {
		if (!event.dataTransfer.types.includes("Files")) {
			return;
		}
		event.preventDefault();
		clearTimeout(over);
		hideDrop();
		const files = [...event.dataTransfer.files];
		const images = files.filter(isImage);
		bring(images);
		if (images.length < files.length) {
			warn(dialog.dataset.unreadable);
		}
	});
	document.addEventListener("paste", (event) => {
		const { files, types } = event.clipboardData;
		const images = [...files].filter(isImage);
		// Some apps copy a text with a picture of it: in a field, it is the text one wants.
		const isText = types.includes("text/plain") && event.target.matches("input, textarea");
		if (images.length > 0 && !isText) {
			event.preventDefault();
			bring(images);
		}
	});
}
