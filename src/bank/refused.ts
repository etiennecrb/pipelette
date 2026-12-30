import type { Text } from "../i18n.ts";

/** What a person asked for cannot be done, and why, in words the interface has: shown to them, never logged. */
export class Refused extends Error {
	override name = "Refused";
	readonly text: Text;
	readonly values: Record<string, string | number>;

	constructor(text: Text, values: Record<string, string | number> = {}) {
		super(text);
		this.text = text;
		this.values = values;
	}
}

/** A card is called `label` already. The same request with `replace`, which a person then sends, puts it out of the way. */
export class NameTaken extends Refused {
	constructor(label: string) {
		super("alreadyInBank", { label });
	}
}
