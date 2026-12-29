// Whom of the family a picture shows with the child, and where it happens, as every form that asks for a picture offers
// it. Nothing has to be chosen: the words of the card then decide, as they do for all the rest.

import type { Company } from "../../generate/batches.ts";
import { t } from "../../i18n.ts";
import type { Role } from "../../recipe/recipes.ts";
import type { Language } from "../../shared/language.ts";

/** Who and where there is to choose from, for one card. */
export type Choices = {
	/** `named`: the words of the card name them, so that they are there whatever one ticks. */
	people: readonly { role: Role; id: number; name: string; named: boolean }[];
	/** The places, by their names. */
	places: readonly string[];
};

/** `at` tells the fields of one card of a list from the others': see `companyIn`. */
export function CompanyFields({
	at = "",
	choices: { people, places },
	chosen = {},
	language,
}: {
	at?: string;
	choices: Choices;
	chosen?: Company | undefined;
	language: Language;
}) {
	const id = (name: string) => `company-${name}${at}`;
	return (
		<>
			{people.length > 0 && (
				<fieldset class="company">
					{/* A legend has a line of its own in some browsers. */}
					<legend class="sr-only">{t(language, "people")}</legend>
					<span aria-hidden="true">{t(language, "people")}</span>
					{people.map(({ role, id: number, name, named }) => (
						<label class="chip">
							<input
								id={id(`${role}-${number}`)}
								class="sr-only"
								type="checkbox"
								name={`${role}${at}`}
								value={number}
								checked={named || (chosen[role]?.includes(number) ?? false)}
								disabled={named}
							/>
							{name}
						</label>
					))}
				</fieldset>
			)}
			{places.length > 0 && (
				<label class="company">
					<span>{t(language, "place")}</span>
					<select id={id("place")} class="select" name={`place${at}`}>
						<option value="">{t(language, "automatic")}</option>
						{places.map((name) => (
							<option value={name} selected={name === chosen.place}>
								{name}
							</option>
						))}
					</select>
				</label>
			)}
		</>
	);
}
