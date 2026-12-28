// On a phone, the pictures to choose from slide sideways, one at a time: the button at the bottom is that of the one in
// sight, and the small pictures under it lead to the others. On a larger screen they are side by side, and nothing here
// shows.

const strip = document.getElementById("ideas");
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

/** How far a picture is from the middle of what one sees. */
const away = ({ offsetLeft, offsetWidth }) =>
	Math.abs(offsetLeft + offsetWidth / 2 - strip.offsetLeft - strip.scrollLeft - strip.clientWidth / 2);

/** Says which picture is in sight. */
function mark() {
	const ideas = [...strip.children];
	const seen = ideas.reduce((nearest, idea) => (away(idea) < away(nearest) ? idea : nearest));
	for (const idea of ideas) {
		idea.toggleAttribute("data-seen", idea === seen);
	}
	for (const thumb of document.querySelectorAll("[data-see]")) {
		if (thumb.dataset.see !== seen.id) {
			thumb.removeAttribute("aria-current");
		} else if (!thumb.hasAttribute("aria-current")) {
			thumb.setAttribute("aria-current", "true");
			// A row of many slides too.
			const row = thumb.parentElement;
			row.scrollLeft = thumb.offsetLeft - row.offsetLeft - (row.clientWidth - thumb.offsetWidth) / 2;
		}
	}
}

if (strip !== null) {
	strip.addEventListener("scroll", mark, { passive: true });
	document.addEventListener("click", ({ target }) => {
		const thumb = target.closest("[data-see]");
		if (thumb !== null) {
			const idea = document.getElementById(thumb.dataset.see);
			strip.scrollTo({
				left: strip.scrollLeft + idea.getBoundingClientRect().left - strip.getBoundingClientRect().left - 16,
				behavior: calm.matches ? "instant" : "smooth",
			});
		}
	});
	// A picture that has just come takes the place of what stood for it, and knows nothing of where one is.
	document.addEventListener("htmx:afterSettle", mark);
	document.addEventListener("htmx:oobAfterSwap", mark);
	// A phone one turns has them side by side, or one at a time again.
	window.addEventListener("resize", mark);
	mark();
}
