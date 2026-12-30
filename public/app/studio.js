// What every page of the studio does: it says what goes wrong, and what was done, with a way to take it back; it makes a
// picture smaller before it leaves, puts in the form what the assistant writes, counts what one ticks, and keeps what fills
// a phone's screen clear of its keyboard. The crop is in `crop.js`, and the bank in `bank.js`. Everything else is the
// server's.

import { mayRest, stayAwake } from "./awake.js";
import { openDialog } from "./dialog.js";

/** The page is on its way to another, as the server asked. */
let leaving = false;

const problem = document.getElementById("problem");
const told = document.getElementById("told");
let hiding;

/** Shows one of the two notices, for as long as it takes to read it, or to reach its button. */
function show(notice, ms) {
	problem.hidden = notice !== problem;
	told.hidden = notice !== told;
	clearTimeout(hiding);
	hiding = setTimeout(() => {
		notice.hidden = true;
	}, ms);
}
/** What was refused because a card has that name already: a click asks for it again, in the place of that card. */
let taken;
/** Says what went wrong: over the page, or in the dialog that hides it, just above what one can do there. */
function warn(text, request) {
	const dialog = document.querySelector("dialog[open]");
	if (dialog === null) {
		taken = request;
		problem.querySelector("span").textContent = text;
		problem.querySelector("button").hidden = request === undefined;
		show(problem, 9000);
		return;
	}
	forget(dialog);
	const note = document.createElement("p");
	note.className = "dialog-problem";
	note.role = "alert";
	note.textContent = text;
	const acts = dialog.querySelector("[data-acts], footer");
	if (acts === null) {
		dialog.firstElementChild.append(note);
	} else {
		acts.before(note);
	}
	note.scrollIntoView({ block: "nearest" });
}
/** What went wrong in `dialog` is no longer worth saying: one tries again, or gives up. */
function forget(dialog) {
	dialog?.querySelector(".dialog-problem")?.remove();
}
document.addEventListener("input", ({ target }) => forget(target.closest("dialog")));
document.addEventListener("htmx:beforeRequest", ({ target }) => forget(target.closest("dialog")));
document.addEventListener("close", ({ target }) => forget(target), true);

// htmx swaps no refused answer: what the server says is shown here, as text.
document.addEventListener("htmx:responseError", ({ detail: { xhr, requestConfig } }) =>
	warn(xhr.responseText, xhr.status === 409 ? requestConfig : undefined),
);
document.addEventListener("htmx:sendError", () => warn(problem.dataset.offline));
// So is what another script of the page has to say.
document.addEventListener("warn", ({ detail }) => warn(detail));

/** What a click takes back, as the server named it. */
let undo = {};
/** Says what was done, with a way to take it back when there is one. */
function tell(done) {
	undo = done.undo ?? {};
	const back = Object.values(undo).some(({ length }) => length > 0);
	told.querySelector("span").textContent = done.text;
	told.querySelector("button").hidden = !back;
	show(told, back ? 9000 : 4500);
}
// What was done is said where one arrives, when the page goes elsewhere at once.
const TELL = "pipelette-tell";
document.addEventListener("tell", ({ detail: { text, undo } }) => {
	if (leaving) {
		sessionStorage.setItem(TELL, JSON.stringify({ text, undo }));
	} else {
		tell({ text, undo });
	}
});
const waiting = sessionStorage.getItem(TELL);
if (waiting !== null) {
	sessionStorage.removeItem(TELL);
	tell(JSON.parse(waiting));
}

// What a page asks for by itself waits while a dialog is open: the answer would take the dialog away with what it is in.
for (const name of ["htmx:beforeRequest", "htmx:beforeSwap"]) {
	document.addEventListener(name, (event) => {
		const asked = event.detail.requestConfig.elt.matches("[hx-trigger^=every]");
		if (asked && document.querySelector("dialog[open]") !== null) {
			event.preventDefault();
		}
	});
}

/** What makes a picture smaller, and shows it: most pages never pick any. */
const pictures = () => import("./shrink.js");

/** Shows the picture `input` will send, with what takes it away again, or neither. */
async function showPicked(input, file) {
	const isPicked = input.files.length > 0;
	offerToDraw(input.form, isPicked);
	const picture = input.parentElement.querySelector("img");
	if (file !== undefined) {
		picture.src = await (await pictures()).written(file);
	}
	picture.hidden = file === undefined;
	input.closest(".file-pick").querySelector("[data-unpick]").hidden = !isPicked;
}
/** A form with a picture to draw from has only that to do: the button that draws takes the place of the one that saves. */
function offerToDraw(form, isAlone) {
	const draw = form.querySelector("[data-other]");
	if (draw !== null) {
		form.querySelector("[data-main]").hidden = isAlone;
		draw.dataset.variant = isAlone ? "primary" : "outline";
	}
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
	shrinking = pictures()
		.then(({ shrink }) => shrink(file))
		.then((small) => {
			const files = new DataTransfer();
			files.items.add(small);
			target.files = files.files;
			return showPicked(target, small);
		})
		// A file the browser cannot read goes as it is: the server says it is not a picture.
		.catch(() => showPicked(target));
});
document.addEventListener("htmx:confirm", (event) => {
	if (event.target.matches("form:has(input[data-shrink])")) {
		event.preventDefault();
		shrinking.then(() => event.detail.issueRequest());
	}
});

// What a person has written is not lost by a wrong click: a page left with it unsaved asks first.
let unsaved = false;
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

/** What one can tick in the form or the group of `element`. */
const ticksOf = (element) => [
	...element.closest("[data-ticks]").querySelectorAll("input[type=checkbox]:not(:disabled)"),
];
const isTicked = ({ checked }) => checked;

/**
 * Says how much is ticked in `form`, on the button that sends it or beside, and leaves nothing to send when it is none. A
 * button that ticks them all says whether it does that now, or the contrary. What was ticked before a filter left it out
 * counts too.
 */
function showTicks(form) {
	const count = ticksOf(form).filter(isTicked).length + form.querySelectorAll("[data-ticked-before]").length;
	for (const button of form.querySelectorAll("button[data-count]")) {
		button.textContent = button.dataset.count.replace("{count}", count);
		button.disabled = count === 0;
	}
	for (const button of form.querySelectorAll("button[data-needs-ticks]")) {
		button.disabled = count === 0;
	}
	for (const text of form.querySelectorAll("[data-ticked]")) {
		const { ticked, one, many } = text.dataset;
		text.textContent = [ticked, one][count] ?? many.replace("{count}", count);
	}
	for (const button of form.querySelectorAll("[data-tick-all]")) {
		button.textContent = ticksOf(button).every(isTicked) ? button.dataset.tickNone : button.dataset.tickAll;
	}
}
const showAllTicks = (page) => {
	for (const form of page.querySelectorAll("form[data-ticks]")) {
		showTicks(form);
	}
};
showAllTicks(document);
// So does a list that is drawn again.
document.addEventListener("htmx:load", ({ detail }) => showAllTicks(detail.elt));
document.addEventListener("change", ({ target }) => {
	const form = target.closest("form[data-ticks]");
	if (form !== null) {
		showTicks(form);
	}
});

// Whether what is printed has its names stays as it was chosen while the app is open: one goes back and forth between the
// sheets and the cards to print.
const NAMES = "pipelette-names";
const withNames = document.querySelector("[data-names]");
if (withNames !== null) {
	withNames.checked = sessionStorage.getItem(NAMES) !== "off";
	withNames.addEventListener("change", () => sessionStorage.setItem(NAMES, withNames.checked ? "on" : "off"));
}

/** The words of a list, without those that were taken away. */
const wordsIn = (box) => [...box.querySelectorAll(".word-chip:not([hidden])")];
/** Makes words of what is typed in `input`. */
function addWords(input) {
	const box = input.closest("[data-words]");
	const had = wordsIn(box).map((chip) => chip.querySelector("input").value.toLowerCase());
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
	wordsChanged(box);
}
/** Takes a word away. The form goes on saying which: the server may have others that the page does not show yet. */
function dropWord(chip) {
	chip.hidden = true;
	chip.querySelector("input").name += "Gone";
	wordsChanged(chip.closest("[data-words]"));
}
/** Tells the form around that its words are others: some forms keep them at once. */
const wordsChanged = (box) => box.dispatchEvent(new Event("words", { bubbles: true }));
document.addEventListener("focusout", ({ target }) => {
	if (target.matches("[data-words] > input[type=text]") && target.value.trim() !== "") {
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
		const last = wordsIn(target.closest("[data-words]")).at(-1);
		if (last !== undefined) {
			dropWord(last);
		}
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
	open(button) {
		const dialog = document.getElementById(button.dataset.open);
		openDialog(dialog);
		if (dialog.dataset.awake !== undefined) {
			stayAwake();
			dialog.addEventListener("close", mayRest, { once: true });
		}
	},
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
	unword: (button) => dropWord(button.closest(".word-chip")),
	swap: (button) => takeOrUndo(button.closest(".advice-line")),
	undoAll(button) {
		for (const line of button.closest("[data-apply]").querySelectorAll(".advice-line:not([data-taken])")) {
			takeOrUndo(line);
		}
	},
	tickAll(button) {
		const ticks = ticksOf(button);
		const all = !ticks.every(isTicked);
		for (const tick of ticks) {
			tick.checked = all;
		}
		showTicks(button.closest("form"));
	},
	print: () => window.print(),
	takeBack() {
		told.hidden = true;
		window.htmx.ajax("POST", "/studio/undo", { values: undo, swap: "none" });
	},
	replace() {
		problem.hidden = true;
		const { path, formData } = taken;
		formData.set("replace", "1");
		window.htmx.ajax("POST", path, { values: formData, swap: "none" });
	},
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
	// Outside the panel of a sheet or a dialog, its backdrop closes it: not when what one selects or drags ends there, nor
	// when there is more in it than one would write again.
	if (target.matches("dialog:not([data-keeps])") && pressed === target) {
		target.close();
	}
	const button = target.closest("button");
	for (const [name, act] of Object.entries(ACTIONS)) {
		if (button?.dataset[name] !== undefined) {
			act(button);
		}
	}
});

// A phone's keyboard comes over the page, and may push it up: what fills the screen keeps to what is in sight, its title at
// the top and its button on the keyboard.
const sight = window.visualViewport;
function keepInSight() {
	const { style, dataset } = document.documentElement;
	// Seen from nearer, what is out of sight is not under a keyboard.
	const [height, top] = sight.scale > 1.01 ? [window.innerHeight, 0] : [sight.height, sight.offsetTop];
	const [above, below] = [top, window.innerHeight - height - top].map((side) => Math.max(0, Math.round(side)));
	style.setProperty("--above", `${above}px`);
	style.setProperty("--below", `${below}px`);
	if (above + below > 0) {
		dataset.keyboard = "true";
	} else {
		delete dataset.keyboard;
	}
}
sight?.addEventListener("resize", keepInSight);
sight?.addEventListener("scroll", keepInSight);
