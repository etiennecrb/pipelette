// What the family chose for its installation, kept in the database and changed by the owner on the settings page. The
// character and the style are not here: they are the recipe's (`recipe/recipes.ts`). What the machine and the
// providers need is in the environment (`config.ts`).

import type { Database } from "../db/database.ts";
import { isLanguage, type Language } from "../shared/language.ts";
import { isSpokenLanguage, type SpokenLanguage } from "../shared/speech/index.ts";
import { ALIAS_MAX } from "./bank.ts";

export type Settings = {
	/** What the family calls the app. */
	appName: string;
	/** The interface's language; each browser's own until the owner picks one. */
	interfaceLanguage: Language | undefined;
	/** The language spoken to the child, which the matcher reads. */
	spokenLanguage: SpokenLanguage;
	/** The live display's favourites, by an alias of the card each one shows. They were buttons always in sight, once. */
	quickButtons: string[];
	/** Whether the live display writes the word under its picture. */
	showWord: boolean;
	/** `hold` to talk, or `continuous`, which also offers to keep listening. */
	listening: "hold" | "continuous";
	/** The most the providers may cost in a day, in US dollars. */
	dailyLimit: number;
};

export const DEFAULT_SETTINGS: Settings = {
	appName: "Pipelette",
	interfaceLanguage: undefined,
	spokenLanguage: "fr",
	quickButtons: ["manger", "boire", "dormir", "toilettes"],
	showWord: true,
	listening: "hold",
	dailyLimit: 2,
};

export const APP_NAME_MAX = 40;
export const QUICK_BUTTONS_MAX = 8;
export const DAILY_LIMIT_MAX = 1000;

/** Whether each setting's value is one it takes. */
const VALID: { [K in keyof Settings]: (value: unknown) => boolean } = {
	appName: (value) => typeof value === "string" && value.trim() !== "" && value.length <= APP_NAME_MAX,
	interfaceLanguage: (value) => value === undefined || isLanguage(value),
	spokenLanguage: isSpokenLanguage,
	quickButtons: (value) =>
		Array.isArray(value) &&
		value.length <= QUICK_BUTTONS_MAX &&
		value.every((alias) => typeof alias === "string" && alias !== "" && alias.length <= ALIAS_MAX),
	showWord: (value) => typeof value === "boolean",
	listening: (value) => value === "hold" || value === "continuous",
	dailyLimit: (value) => typeof value === "number" && value >= 0 && value <= DAILY_LIMIT_MAX,
};

/** The settings as the family left them, each at its default until it is changed. */
export function readSettings(db: Database): Settings {
	const kept: Record<string, unknown> = {};
	for (const { name, value } of db.all<{ name: string; value: string }>("SELECT name, value FROM settings")) {
		if (Object.hasOwn(VALID, name)) {
			kept[name] = JSON.parse(value);
		}
	}
	return { ...DEFAULT_SETTINGS, ...kept };
}

/** Changes the settings given, and no other. One whose value it does not take changes nothing at all. */
export function changeSettings(db: Database, changes: Partial<Settings>): void {
	db.transaction(() => {
		for (const [name, value] of Object.entries(changes)) {
			if (!VALID[name as keyof Settings](value)) {
				throw new RangeError(`the setting ${name} does not take this value`);
			}
			if (value === undefined) {
				db.run("DELETE FROM settings WHERE name = :name", { name });
				continue;
			}
			db.run("INSERT INTO settings (name, value) VALUES (:name, :value) ON CONFLICT DO UPDATE SET value = :value", {
				name,
				value: JSON.stringify(value),
			});
		}
	});
}
