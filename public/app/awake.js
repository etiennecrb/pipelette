// Keeps the screen awake while a child looks at it: a phone would dim it in the middle of a sentence. The browser drops
// the lock whenever the page is hidden, so it is asked for again as one comes back.

let wanted = false;
let lock;

async function ask() {
	if (!wanted || document.visibilityState !== "visible") {
		return;
	}
	const given = await navigator.wakeLock?.request("screen").catch(() => undefined);
	// It takes the place of one that was asked for before.
	lock?.release();
	lock = given;
	if (!wanted) {
		// One closed it before the browser answered.
		mayRest();
	}
}
document.addEventListener("visibilitychange", ask);

export function stayAwake() {
	wanted = true;
	ask();
}

export function mayRest() {
	wanted = false;
	lock?.release();
	lock = undefined;
}
