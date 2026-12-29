// The drawing style is Pipelette's own, in words that come with the app. It is a setting of the family all the same:
// once they change it, it is theirs, and no release touches it.

import type { Bytes, Picture } from "../bank/pictures.ts";
import type { Database } from "../db/database.ts";
import { addRecipe, currentRecipe, type StarterConcept, starterPicture, starterRecipe } from "./recipes.ts";
import { fromWording } from "./wording.ts";

/**
 * A page of the app's own book, for the model that draws to match, when `style` is the app's of today: it would go
 * against any other. Nobody is in it, whose face could slip into the picture. `shown` is the starter's concept of what is
 * drawn: its own ready picture is never the one, since the scene would be copied. Nor is `other`, a picture that goes with
 * the same request for what it shows, such as the farm where one feeds the hens.
 */
export function stylePicture(
	db: Database,
	style: string,
	shown: StarterConcept | undefined,
	other?: Picture,
): Picture | undefined {
	const starter = starterRecipe();
	if (fromWording(db, style) !== starter.style) {
		return undefined;
	}
	const isOther = (data: Bytes) => other !== undefined && Buffer.compare(data, other.data) === 0;
	const data = starter.stylePictures
		.filter((name) => name !== shown?.picture)
		.map(starterPicture)
		.find((one) => !isOther(one));
	return data && { type: "image/jpeg", data };
}

/** Who made a version of the recipe that nobody asked for. */
const BY_THE_APP = "Pipelette";

/** The setting that says which of its styles the app last gave the bank. */
const GIVEN = "styleGiven";

/** Whether `style` is one the app had before, in either language. */
export function isFormerStyle(db: Database, style: string): boolean {
	const english = fromWording(db, style);
	return english !== undefined && starterRecipe().formerStyles.includes(english);
}

/**
 * Gives the app's style of today to a bank that still has the one the app gave it before, word for word, in either
 * language: once, as a new version of the recipe. It is no migration, so that an older app still opens the bank. An
 * owner who then puts the old words back keeps them, even when the app has another style again.
 */
export function renewStyle(db: Database): void {
	const { style } = starterRecipe();
	db.transaction(() => {
		const row = db.get<{ value: string }>("SELECT value FROM settings WHERE name = :GIVEN", { GIVEN });
		const given = row === undefined ? undefined : (JSON.parse(row.value) as string);
		if (given === style) {
			return;
		}
		const now = currentRecipe(db);
		if (
			now !== undefined &&
			isFormerStyle(db, now.style) &&
			(given === undefined || given === fromWording(db, now.style))
		) {
			addRecipe(db, { style, by: BY_THE_APP });
		}
		db.run("INSERT INTO settings (name, value) VALUES (:GIVEN, :value) ON CONFLICT DO UPDATE SET value = :value", {
			GIVEN,
			value: JSON.stringify(style),
		});
	});
}
