// The studio's page: what goes wrong is said, a picture is made smaller before it leaves, what the assistant writes
// goes in the form, and the keyboard decides. The crop is in `crop.js`. Everything else is the server's.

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

// What a page asks for by itself waits while a dialog is open: the answer would take the dialog away with what it is in.
for (const name of ["htmx:beforeRequest", "htmx:beforeSwap"]) {
	document.addEventListener(name, (event) => {
		const asked = event.detail.requestConfig.elt.matches("[hx-trigger^=every]");
		if (asked && document.querySelector("dialog[open]") !== null) {
			event.preventDefault();
		}
	});
}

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

// What a person has written is not lost by a wrong click: a page left with it unsaved asks first.
let unsaved = false;
let leaving = false;
const guard = (element) => {
	unsaved ||= element.closest("form[data-guard]") !== null;
};
document.addEventListener("input", ({ target }) => guard(target));
document.addEventListener("htmx:beforeOnLoad", ({ detail: { xhr } }) => {
	leaving ||= ["HX-Redirect", "HX-Refresh"].some((name) => xhr.getResponseHeader(name) !== null);
});
window.addEventListener("beforeunload", (event) => {
	if (unsaved && !leaving) {
		event.preventDefault();
	}
});

/** The field of `draft` that the assistant knows as `name`. A choice is several, of which one is ticked. */
const fieldsOf = (draft, name) => [...draft.querySelectorAll(`[data-as="${name}"], [name="${name}"]:not([data-as])`)];
function valueIn(draft, name) {
	const fields = fieldsOf(draft, name);
	return (fields[0]?.type === "radio" ? fields.find(({ checked }) => checked) : fields[0])?.value ?? "";
}
function fill(draft, name, value) {
	const fields = fieldsOf(draft, name);
	if (fields[0]?.type === "radio") {
		for (const field of fields) {
			field.checked = field.value === value;
		}
	} else if (fields[0] !== undefined) {
		fields[0].value = value;
		guard(fields[0]);
	}
}

// The assistant is told the fields of the description it stands in, and nothing else of the form.
document.addEventListener("htmx:configRequest", ({ detail }) => {
	if (!detail.elt.matches("[data-assist]")) {
		return;
	}
	const draft = detail.elt.closest("[data-draft]");
	const names = new Set([...draft.querySelectorAll("[name]")].map(({ dataset, name }) => dataset.as ?? name));
	names.delete("name");
	names.delete("drawing");
	const told = new FormData();
	for (const name of names) {
		told.set(name, valueIn(draft, name));
	}
	detail.parameters = told;
});

/** The description that `line`, something the assistant says, is about. */
function draftOf(line) {
	const drafts = [...line.closest("form").querySelectorAll("[data-draft]")].filter(
		(draft) => draft.closest("[data-removed]") === null,
	);
	return line.closest("[data-draft]") ?? drafts[Number(line.dataset.of ?? 0)];
}

/** Puts what `line` suggests in its field, and keeps what was there, to be put back by the same button. */
function swap(line) {
	const { field, value } = line.dataset;
	const draft = draftOf(line);
	line.dataset.value = valueIn(draft, field);
	fill(draft, field, value);
	line.toggleAttribute("data-taken");
}
function takeOrUndo(line) {
	const button = line.querySelector("[data-swap]");
	swap(line);
	const text = button.textContent;
	button.textContent = button.dataset.again;
	button.dataset.again = text;
}
document.addEventListener("htmx:load", ({ detail }) => {
	if (detail.elt.matches?.("[data-apply]")) {
		for (const line of detail.elt.querySelectorAll(".advice-line")) {
			swap(line);
		}
	}
	if (detail.elt.matches?.("[data-checked], [data-apply]")) {
		detail.elt.scrollIntoView({ block: "nearest" });
	}
});

/** What can be ticked in a form that counts it. Its other checkboxes are options. */
const CHOICES = ":is(.tile, .chip) input[type=checkbox]:not(:disabled)";

/** Tells the button that sends what is ticked how much that is. */
function showCount(form) {
	const button = form?.querySelector("button[data-count]");
	if (button) {
		const count = [...form.querySelectorAll(CHOICES)].filter(({ checked }) => checked).length;
		button.textContent = button.dataset.count.replace("{count}", count);
		button.disabled = count === 0;
	}
}
const ticksOf = (button) => [...button.closest("[data-ticks]").querySelectorAll(CHOICES)];
/** Says whether the button ticks them all, or none. */
function showTicks(scope) {
	for (const button of scope.querySelectorAll("[data-tick-all]")) {
		const ticks = ticksOf(button);
		button.textContent = ticks.every(({ checked }) => checked) ? button.dataset.tickNone : button.dataset.tickAll;
	}
}
for (const form of document.querySelectorAll("form[data-ticks]")) {
	showCount(form);
	showTicks(form);
}
document.addEventListener("change", ({ target }) => {
	const form = target.closest("form[data-ticks]");
	if (form !== null) {
		showCount(form);
		showTicks(form);
	}
});

/** Makes words of what is typed in `input`. */
function addWords(input) {
	const box = input.closest("[data-words]");
	const had = [...box.querySelectorAll("input[type=hidden]")].map(({ value }) => value.toLowerCase());
	for (const word of input.value.split(/[,;\n]/).map((one) => one.trim())) {
		if (word !== "" && !had.includes(word.toLowerCase())) {
			const chip = box.querySelector("template").content.cloneNode(true);
			chip.querySelector("[data-text]").textContent = word;
			chip.querySelector("input").value = word;
			const remove = chip.querySelector("[data-unword]");
			remove.setAttribute("aria-label", remove.getAttribute("aria-label").replace("{word}", word));
			input.before(chip);
		}
	}
	input.value = "";
}
document.addEventListener("focusout", ({ target }) => {
	if (target.matches("[data-words] > input[type=text]")) {
		addWords(target);
	}
});
document.addEventListener("keydown", (event) => {
	const { target, key } = event;
	if (!target.matches("[data-words] > input[type=text]") || event.isComposing) {
		return;
	}
	if ((key === "Enter" || key === ",") && target.value.trim() !== "") {
		event.preventDefault();
		addWords(target);
	} else if (key === "Backspace" && target.value === "") {
		target.previousElementSibling?.closest(".word-chip")?.remove();
	}
});

/** Someone taken out of a form: their fields are not sent, and one click puts them back. */
function removed(person, out) {
	person.toggleAttribute("data-removed", out);
	person.querySelector("[data-gone]").hidden = !out;
	person.querySelector("[data-gone-name]").textContent = person.querySelector("[name$=Name]").value;
	person.querySelector("[data-here]").hidden = out;
	for (const field of person.querySelectorAll("[data-here] :is(input, textarea)")) {
		field.disabled = out;
	}
	guard(person);
}

let added = 0;
/** What a button of the page does, by the attribute it has. */
const ACTIONS = {
	open: (button) => document.getElementById(button.dataset.open).showModal(),
	close: (button) => button.closest("dialog").close(),
	add(button) {
		const piece = document.getElementById(button.dataset.add).content.cloneNode(true);
		added++;
		for (const field of piece.querySelectorAll("[id], label[for]")) {
			const name = field.id === "" ? "htmlFor" : "id";
			field[name] = `${field[name]}-${added}`;
		}
		button.before(piece);
		const person = button.previousElementSibling;
		window.htmx.process(person);
		person.querySelector("[name$=Name]").focus();
	},
	remove: (button) => removed(button.closest("[data-person]"), true),
	putBack: (button) => removed(button.closest("[data-person]"), false),
	unword: (button) => button.closest(".word-chip").remove(),
	swap: (button) => takeOrUndo(button.closest(".advice-line")),
	undoAll(button) {
		for (const line of button.closest("[data-apply]").querySelectorAll(".advice-line:not([data-taken])")) {
			takeOrUndo(line);
		}
	},
	tickAll(button) {
		const ticks = ticksOf(button);
		const all = !ticks.every(({ checked }) => checked);
		for (const tick of ticks) {
			tick.checked = all;
		}
		showCount(button.closest("form"));
		showTicks(button.closest("form"));
	},
	print: () => window.print(),
	menu: () => document.getElementById("sidebar").toggle(),
	unpick(button) {
		const input = button.closest(".file-pick").querySelector("input");
		input.value = "";
		showPicked(input);
		input.focus();
	},
};
let pressed;
document.addEventListener("pointerdown", ({ target }) => {
	pressed = target;
});
document.addEventListener("click", ({ target }) => {
	// Outside the panel of a sheet or a dialog, its backdrop closes it: not when what one selects or drags ends there.
	if (target.matches("dialog") && pressed === target) {
		target.close();
	}
	const button = target.closest("button");
	for (const [name, act] of Object.entries(ACTIONS)) {
		if (button?.dataset[name] !== undefined) {
			act(button);
		}
	}
});
// A dialog that asked for a picture closes once it is on its way.
document.addEventListener("htmx:afterRequest", ({ detail }) => {
	if (detail.successful && detail.elt.matches("form[data-closes]")) {
		detail.elt.closest("dialog").close();
		detail.elt.reset();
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
	const button = /^[amr]$/i.test(key)
		? target.closest("[data-candidate]")?.querySelector(`[data-key=${key.toLowerCase()}]`)
		: undefined;
	if (button) {
		event.preventDefault();
		button.click();
	}
});
