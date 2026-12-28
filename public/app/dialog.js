// What opens over a page. A large screen shows it as a dialog. On a phone it is a page like any other, which has the whole
// screen (`.dialog` in `styles/app.css`): the phone's own way back closes it then, as the arrow before its title does. For
// that, each one open is a step in the history, which goes away with it.

/** With a mouse there is a keyboard. A phone has its own, which hides half of what one opens. */
export const hasKeyboard = matchMedia("(hover: hover) and (pointer: fine)").matches;

/** Whether a click on a link is to go there from this page, and not in a tab or a window of its own. */
export const isPlain = ({ button, ctrlKey, metaKey, shiftKey, altKey }) =>
	button === 0 && !(ctrlKey || metaKey || shiftKey || altKey);

/** Those that are open as pages, the last on top, and the address of the page under them. */
let pages = [];
let address = location.href;
/** The history is on its way to another step, and says once it is there: what waits for it. */
let moving = false;
const waiting = [];

/** The styles decide which are pages: those whose arrow is in sight. */
function isPage(dialog) {
	const back = dialog.querySelector(".dialog-back");
	return back !== null && getComputedStyle(back).display !== "none";
}

/** Gives the history a step for each page open, and no other. */
function follow() {
	if (moving) {
		return;
	}
	const step = history.state?.step ?? 0;
	if (step > pages.length) {
		moving = true;
		history.go(pages.length - step);
	} else if (step < pages.length) {
		history.pushState({ ...history.state, step: step + 1 }, "");
		follow();
	}
}

/** Resolves once the history is where it goes. It is not waited for long: nothing else would be done. */
const settled = () =>
	new Promise((resolve) => {
		waiting.push(resolve);
		setTimeout(resolve, 500);
	});

/** Closes the pages above `step`, where someone went back to, as Escape would: one that listens may stay. */
function backTo(step) {
	for (const page of pages.slice(step).reverse()) {
		if (!page.dispatchEvent(new Event("cancel", { cancelable: true }))) {
			return;
		}
		pages.pop();
		page.close();
	}
}

// Heard before the page's own scripts: the page under these is where it was, and has nothing to draw again.
window.addEventListener(
	"popstate",
	(event) => {
		const step = event.state?.step ?? 0;
		if (!moving && step === pages.length) {
			return;
		}
		if (location.href === address) {
			event.stopImmediatePropagation();
		}
		if (moving) {
			moving = false;
		} else {
			backTo(step);
		}
		follow();
		if (!moving) {
			for (const resolve of waiting.splice(0)) {
				resolve();
			}
		}
	},
	true,
);
document.addEventListener(
	"close",
	({ target }) => {
		if (pages.includes(target)) {
			pages = pages.filter((page) => page !== target);
			follow();
		}
	},
	true,
);

/**
 * Opens `dialog`, with the focus in its field, or on its title where that would bring a keyboard over it. `own`: the
 * address of the page is that of the dialog itself, and to go back from there is to leave.
 */
export function openDialog(dialog, { own = false } = {}) {
	if (isPage(dialog) && !own) {
		address = location.href;
		pages.push(dialog);
		follow();
	}
	dialog.showModal();
	if (!hasKeyboard) {
		dialog.querySelector("h2").focus();
	}
}

/**
 * Goes to what takes the place of the page. What is open over it stays in sight until then, and its steps go first: Back
 * would lead from there to a page with nothing open.
 */
export async function leave(go) {
	pages = [];
	follow();
	if (moving) {
		await settled();
	}
	go();
}
window.htmx.location = {
	set href(path) {
		leave(() => location.assign(path));
	},
	reload: () => leave(() => location.reload()),
};

// The page was drawn again with something open: its step is left from before.
follow();
