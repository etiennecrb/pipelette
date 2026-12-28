// The dialog that adds cards. The server reads what is typed or said as a list of cards, and draws it: this only opens the
// dialog, tells the server what was said aloud, and puts back in the field the words of the list.

const dialog = document.getElementById("add");
const form = dialog.querySelector("form");
const field = document.getElementById("want");
const wanted = document.getElementById("wanted");
const ADD = "/studio/new";
/** What the field held when the list was last asked for: one may go on typing meanwhile. */
let asked = "";

const read = () => window.htmx.trigger(wanted, "read");
/** With a mouse there is a keyboard, and nothing of a phone's that would come over the microphone. */
const hasKeyboard = matchMedia("(hover: hover) and (pointer: fine)").matches;

function open(words = "") {
	if (words !== "" && !field.value.includes(words)) {
		field.value = field.value.trim() === "" ? words : `${field.value.trim()}, ${words}`;
	}
	dialog.showModal();
	if (hasKeyboard || form.dataset.speaks === undefined) {
		field.focus();
		field.setSelectionRange(field.value.length, field.value.length);
	}
	// What was heard since the page was drawn, and what is left of the day.
	read();
}

document.addEventListener("click", (event) => {
	const link = event.target.closest(`a[href^="${ADD}"]`);
	if (link === null || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
		return;
	}
	event.preventDefault();
	open(new URL(link.href).searchParams.get("label") ?? "");
});
if (dialog.dataset.now !== undefined) {
	open();
}
dialog.addEventListener("close", () => {
	if (location.pathname === ADD) {
		history.replaceState(null, "", "/studio");
	}
});

field.addEventListener("input", ({ inputType }) => {
	// A line is ended: it is a card, without waiting for the next.
	if (inputType === "insertLineBreak") {
		read();
	}
});
form.addEventListener("keydown", (event) => {
	const { key, target, isComposing } = event;
	if (key !== "Enter" || isComposing) {
		return;
	}
	if (target === field && (event.ctrlKey || event.metaKey)) {
		event.preventDefault();
		form.requestSubmit();
	} else if (target.matches("[name=label]")) {
		// It ends the word one corrects, and does not send the whole list.
		event.preventDefault();
		target.blur();
	}
});

field.addEventListener("heard", ({ detail }) => {
	form.elements.spoken.value = detail;
	form.dataset.ear = "reading";
	read();
});

wanted.addEventListener("htmx:beforeRequest", (event) => {
	// The list is on its way already.
	if (form.classList.contains("htmx-request")) {
		event.preventDefault();
	}
	asked = field.value;
});
/** The word of a card is being corrected: another list would take away what one types. */
const isCorrecting = () => {
	const word = document.activeElement;
	return wanted.contains(word) && word.matches("[name=label]") && word.value !== word.defaultValue;
};
wanted.addEventListener("htmx:beforeSwap", (event) => {
	if (isCorrecting()) {
		event.detail.shouldSwap = false;
	}
});
// A press on a button would end that word, and the list that comes then would take the button away before the click: it is
// the click that ends it.
wanted.addEventListener("mousedown", (event) => {
	if (isCorrecting() && event.target.closest("a, button") !== null) {
		event.preventDefault();
	}
});
const endWord = () => {
	if (isCorrecting()) {
		document.activeElement.blur();
	}
};
wanted.addEventListener("click", endWord, { capture: true });
wanted.addEventListener("htmx:afterRequest", () => {
	form.elements.spoken.value = "";
	if (form.dataset.ear === "reading") {
		form.dataset.ear = "rest";
	}
});
wanted.addEventListener("htmx:afterSwap", ({ target }) => {
	const list = target.querySelector(".wanted");
	// What was said takes the words it was understood by, and a card one leaves out takes its own with it.
	if (list !== null && field.value === asked && list.dataset.text !== asked.trim()) {
		field.value = list.dataset.text;
	}
	dialog.querySelector("[data-want-said]").textContent = list?.querySelector("h3")?.textContent ?? "";
});
