/** The most phrases kept, and the longest one worth a card. */
const KEPT = 20;
const WORDS_MAX = 8;

/**
 * What was said and matched no card, for a parent to make one from. In this process's memory alone: never written,
 * never logged, and gone when the app stops.
 */
export class Unmatched {
	#next = 1;
	#phrases: { id: number; text: string }[] = [];

	add(text: string): void {
		const said = text.trim();
		if (said === "" || said.split(/\s+/).length > WORDS_MAX || this.#phrases.some((kept) => kept.text === said)) {
			return;
		}
		this.#phrases = [{ id: this.#next++, text: said }, ...this.#phrases].slice(0, KEPT);
	}

	all(): readonly { id: number; text: string }[] {
		return this.#phrases;
	}

	forget(id: number): void {
		this.#phrases = this.#phrases.filter((kept) => kept.id !== id);
	}
}
