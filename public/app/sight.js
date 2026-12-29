// Keeps what fills a phone's screen to what is in sight: clear of its keyboard, and in its place once it was turned.

const sight = window.visualViewport;
const root = document.documentElement;
/** In the app on an iPhone's or an iPad's home screen: Safari puts its own pages right. */
const installed = navigator.standalone === true;

/** The page is whole: installed, seen from no nearer, and with no keyboard over it. */
let whole = false;
/** The phone has the page lower than its place. */
let low = false;
/** Someone took the field that has the focus, which brings a keyboard up: a page that opens on a field does not. */
let taken = false;

const isTyped = (element) =>
	element?.matches(
		"textarea, input:not([type=checkbox], [type=radio], [type=range], [type=file], [type=button], [type=submit])",
	) ?? false;

// A phone's keyboard comes over the page, and may push it up: what fills the screen keeps to what is in sight, its title at
// the top and its button on the keyboard.
function keepInSight() {
	const { scale, height, offsetTop, pageTop } = sight;
	const screen = window.innerHeight;
	// Seen from nearer, what is out of sight is not under a keyboard.
	const near = scale > 1.01;
	// Once turned, an iPhone may go on telling the height a keyboard had left (https://webkit.org/b/259902), or tell
	// nothing of one that is up (https://webkit.org/b/336381). There is none without a field to type in.
	const short = height < screen * 0.8;
	whole = installed && !near && !(isTyped(document.activeElement) && (short || taken));
	// It may tell so by either number, and the second counts what was scrolled.
	low = whole && Math.min(offsetTop, pageTop, pageTop - window.scrollY) <= -1;
	const wrong = whole && (short || offsetTop >= 1);
	const [shown, top] = near || wrong ? [screen, 0] : [height, offsetTop];
	const [above, below] = [top, screen - shown - top].map((side) => Math.max(0, Math.round(side)));
	root.style.setProperty("--above", `${above}px`);
	root.style.setProperty("--below", `${below}px`);
	if (above + below > 0) {
		root.dataset.keyboard = "true";
	} else {
		delete root.dataset.keyboard;
	}
}

/** When to look again after a turn: an iPhone tells its new sizes in no set order, and the last it tells may be old. */
const SETTLED_MS = [400, 1000, 2000];
/** How long after a turn, or a return to the app, the page may still need to be put right. */
const TURNED_MS = 3000;
/** A page that has not moved for this long is not being scrolled. */
const STILL_MS = 200;
/** How long the phone has to do one thing before it is asked to undo it. */
const DONE_MS = 50;

let looks = [];
let turnedAt = Number.NEGATIVE_INFINITY;
let movedAt = Number.NEGATIVE_INFINITY;

/** Scrolls the page at once: the theme has it glide. */
const goTo = (top) => window.scrollTo({ top, behavior: "instant" });

// A phone that was turned can leave the document scrolled by the height of the status bar, where the page does not know
// of it: all looks right, and each tap lands that much lower than the finger, until a keyboard comes up. To scroll to where
// the page takes itself to be may do nothing, so it goes one pixel away first, then back. A page with nothing to scroll is
// made taller for that time.
let waiting;
function scrollBack() {
	clearTimeout(waiting);
	if (!whole || low) {
		return;
	}
	if (performance.now() - movedAt < STILL_MS) {
		waiting = setTimeout(scrollBack, STILL_MS);
		return;
	}
	const from = Math.max(0, window.scrollY);
	const away = from >= 1 ? from - 1 : from + 1;
	root.style.minHeight = "calc(100% + 1px)";
	goTo(away);
	setTimeout(() => {
		// Someone who scrolls meanwhile is not pulled back.
		if (Math.abs(window.scrollY - away) < 1) {
			goTo(from);
		}
		root.style.minHeight = "";
		keepInSight();
	}, DONE_MS);
}

// It can also leave the whole page lower than its place, with taps beside what they aim at, until it lays the page out
// anew (https://webkit.org/b/322083): it does when the page's viewport is written again, as something else, then as it was.
// That may change the size of the window, which has the page look again: so only a few times for each turn.
const viewport = document.querySelector("meta[name=viewport]");
const written = viewport.content;
const MOST_TRIES = 3;
let tries = 0;
function layOutAgain() {
	if (!low || tries === MOST_TRIES) {
		return;
	}
	tries++;
	viewport.content = written.replace("viewport-fit=cover", "viewport-fit=auto");
	setTimeout(() => {
		viewport.content = written;
		setTimeout(look, SETTLED_MS[0], { again: false });
	}, DONE_MS);
}

function look({ again = true } = {}) {
	keepInSight();
	if (again) {
		layOutAgain();
	}
	if (performance.now() - turnedAt < TURNED_MS) {
		scrollBack();
	}
}
function lookAgain() {
	for (const one of looks) {
		clearTimeout(one);
	}
	looks = SETTLED_MS.map((ms) => setTimeout(look, ms));
}
function turned() {
	tries = 0;
	turnedAt = performance.now();
	lookAgain();
}

if (sight) {
	sight.addEventListener("resize", keepInSight);
	sight.addEventListener("scroll", keepInSight);
}
if (sight && installed) {
	window.addEventListener("orientationchange", turned);
	document.addEventListener("visibilitychange", turned);
	window.addEventListener("resize", lookAgain);
	window.addEventListener("scroll", () => {
		movedAt = performance.now();
	});
	// A tap may land in a field, or on a button that puts the focus in one: a keyboard comes up for either.
	const takes = ({ target }) => {
		taken ||= target === document.activeElement && isTyped(target) && (navigator.userActivation?.isActive ?? true);
	};
	document.addEventListener("click", takes);
	document.addEventListener("focusin", (event) => {
		takes(event);
		lookAgain();
	});
	document.addEventListener("focusout", () => {
		taken = false;
		lookAgain();
	});
	lookAgain();
}
