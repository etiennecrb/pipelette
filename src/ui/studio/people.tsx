// The fields that describe the child, someone of the family or a place, and the assistant that helps to fill them in:
// the same ones in the first steps (`start.tsx`) and in the family's pages (`family.tsx`).

import type { Child as Node } from "hono/jsx";
import { type Advice, NOTE_MAX } from "../../generate/assistant.ts";
import { type Text, t } from "../../i18n.ts";
import type { Remark, Subject } from "../../recipe/advice.ts";
import { SUIT_COLOURS, type SuitColour } from "../../recipe/decency.ts";
import { PLACE_LOOKS_MAX, PLACE_NAME_MAX } from "../../recipe/places.ts";
import {
	type Child,
	type ChildText,
	FIELD_MAX,
	PRONOUNS,
	type Pronoun,
	RELATIVE_NAME_MAX,
	type Role,
	STYLE_MAX,
} from "../../recipe/recipes.ts";
import type { Language } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { Choice, Field, FilePick, Fold } from "./layout.tsx";

const PRONOUN_TEXT = { she: "genderGirl", he: "genderBoy", they: "genderNone" } as const satisfies Record<
	Pronoun,
	Text
>;
const COLOUR_TEXT = {
	orange: "colourOrange",
	red: "colourRed",
	yellow: "colourYellow",
	green: "colourGreen",
	pink: "colourPink",
	purple: "colourPurple",
} as const satisfies Record<SuitColour, Text>;

/** The name of each field of a child, as its form and its remarks say it. */
export const CHILD_FIELD = {
	description: "childLooks",
	pronoun: "gender",
	top: "clothesTop",
	bottom: "clothesBottom",
	shoes: "clothesShoes",
	pyjamas: "clothesPyjamas",
	coat: "clothesCoat",
	hat: "clothesHat",
	gloves: "clothesGloves",
	swimsuit: "clothesSwimsuit",
} as const satisfies Record<keyof Child, Text>;

/** A field that grows with what is written in it. */
function Words({
	id,
	name,
	value,
	max = FIELD_MAX,
	rows = 1,
	required = true,
	placeholder,
	as,
}: {
	id: string;
	name: string;
	/** What the field is to the assistant, when its form names it otherwise. */
	as?: string;
	value: string;
	max?: number;
	rows?: number;
	required?: boolean;
	placeholder?: string;
}) {
	return (
		<textarea
			id={id}
			class="textarea grow-field"
			name={name}
			rows={rows}
			maxlength={max}
			required={required}
			placeholder={placeholder}
			data-as={as}
		>
			{value}
		</textarea>
	);
}

/**
 * The button that has the assistant complete and reword what is written, and where it says what it changed. It reads
 * and fills the fields of the nearest `data-draft`. `who` is the number of an adult or a sibling who has one.
 */
export function Assist({ subject, who, language }: { subject: Subject; who?: number; language: Language }) {
	return (
		<div class="grid gap-3">
			<button
				class="btn w-fit"
				data-variant="outline"
				type="button"
				hx-post={`/studio/advice/${subject}${who === undefined ? "" : `?who=${who}`}`}
				data-assist
				hx-target="next [data-advice]"
				hx-disabled-elt="this"
			>
				<Icon name="assistant" />
				{t(language, "assist")}
			</button>
			<div data-advice aria-live="polite" />
		</div>
	);
}

/** The name of a field that a remark or a suggestion is about. */
function fieldName(subject: Subject, field: string, language: Language): string {
	if (subject === "child") {
		return t(language, CHILD_FIELD[field as keyof Child]);
	}
	return t(language, subject === "place" ? "placeLooks" : "looks");
}

const valueName = (field: string, value: string, language: Language): string => {
	if (field === "pronoun") {
		return t(language, PRONOUN_TEXT[value as Pronoun]);
	}
	return field === "swimsuit" ? t(language, COLOUR_TEXT[value as SuitColour]) : value;
};

/** What the assistant wrote, which the page's script puts in the form at once: each one may be taken back. */
export function Assisted({
	subject,
	advice,
	before,
	language,
}: {
	subject: Subject;
	advice: Advice;
	before: Readonly<Record<string, string>>;
	language: Language;
}) {
	const changes = Object.entries(advice.fields).filter(([name, text]) => text !== (before[name] ?? "").trim());
	if (changes.length === 0) {
		return (
			<p class="flex items-center gap-2 text-sm font-medium text-success">
				<Icon name="done" />
				{t(language, "assistNothing")}
			</p>
		);
	}
	return (
		<div class="advice" data-apply>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<p class="font-medium">{t(language, "assisted")}</p>
				<button class="btn" data-variant="outline" data-size="sm" type="button" data-undo-all>
					<Icon name="undo" />
					{t(language, "assistUndoAll")}
				</button>
			</div>
			<ul class="grid gap-2">
				{changes.map(([name, text]) => (
					<li class="advice-line" data-field={name} data-value={text}>
						<p>
							<span class="font-medium">{fieldName(subject, name, language)}</span>{" "}
							{(before[name] ?? "").trim() !== "" && (
								<>
									<del>{valueName(name, before[name] ?? "", language)}</del>{" "}
								</>
							)}
							<ins>{valueName(name, text, language)}</ins>
						</p>
						<button
							class="btn"
							data-variant="ghost"
							data-size="sm"
							type="button"
							data-swap
							data-again={t(language, "assistTake")}
						>
							{t(language, "assistUndo")}
						</button>
					</li>
				))}
			</ul>
		</div>
	);
}

/** What was found in one description. `of` says whose it is, in a form that has several. */
export type Found = {
	subject: Subject;
	remarks: readonly Remark[];
	advice: Advice;
	of?: { name: string; at: number };
};

/** Whether there is anything to say before the description is used. */
export const hasRemarks = ({ remarks, advice }: Found): boolean => remarks.length + advice.problems.length > 0;

/**
 * What to say of each field, once: the assistant says it better than plain code, but for the gender, of which it only
 * knows the values the app has for it.
 */
function said({ remarks, advice }: Found, language: Language): [field: string, text: string][] {
	const texts = new Map(remarks.map(({ field, text, values }) => [field, t(language, text, values)]));
	for (const { field, text } of advice.problems) {
		texts.set(field, field === "pronoun" ? t(language, "adviceGender") : text);
	}
	const order = Object.keys(CHILD_FIELD);
	return [...texts].sort(([one], [other]) => order.indexOf(one) - order.indexOf(other));
}

/** What to look at before a description is used, with what the assistant would write. The person has the last word. */
export function Checked({
	found,
	language,
	children,
}: {
	found: readonly Found[];
	language: Language;
	/** What sends the form all the same. */
	children: Node;
}) {
	const lines = found.flatMap((one) => said(one, language).map(([field, text]) => ({ field, text, ...one })));
	return (
		<div class="advice" data-tone="attention" data-checked>
			<p class="font-medium">{t(language, "checkTitle")}</p>
			<ul class="grid gap-3">
				{lines.map(({ field, text, advice, subject, of }) => (
					<li class="advice-line" data-field={field} data-value={advice.fields[field]} data-of={of?.at}>
						<div>
							<p>
								<span class="block font-medium">{of?.name ?? fieldName(subject, field, language)}</span>
								{text}
							</p>
							{advice.fields[field] !== undefined && (
								<p class="mt-1">
									{t(language, "checkSuggestion")} <ins>{valueName(field, advice.fields[field], language)}</ins>
								</p>
							)}
						</div>
						{advice.fields[field] !== undefined && (
							<button
								class="btn"
								data-variant="outline"
								data-size="sm"
								type="button"
								data-swap
								data-again={t(language, "assistUndo")}
							>
								{t(language, "assistTake")}
							</button>
						)}
					</li>
				))}
			</ul>
			<div class="flex flex-wrap gap-2">{children}</div>
		</div>
	);
}

/** The child, piece by piece. What a family seldom changes is filled in already, and folded. */
export function ChildFields({
	child,
	style,
	assistant,
	imagesHost,
	language,
}: {
	child: Partial<Child>;
	style: string;
	/** An assistant can fill the fields in from a few words. */
	assistant: boolean;
	/** Where a drawing to start from goes, when it can go anywhere. */
	imagesHost: string | undefined;
	language: Language;
}) {
	const piece = (name: ChildText, placeholder?: Text) => (
		<Field id={name} label={t(language, CHILD_FIELD[name])}>
			<Words id={name} name={name} value={child[name] ?? ""} placeholder={placeholder && t(language, placeholder)} />
		</Field>
	);
	return (
		<div class="grid gap-8" data-draft>
			{assistant && (
				<section class="sheet-paper grid gap-4">
					<Field id="note" label={t(language, "note")} hint={t(language, "noteHint")}>
						<Words
							id="note"
							name="note"
							value=""
							rows={2}
							max={NOTE_MAX}
							required={false}
							placeholder={t(language, "noteExample")}
						/>
					</Field>
					<Assist subject="child" language={language} />
				</section>
			)}
			<section class="grid gap-5">
				<h2 class="text-lg font-semibold">{t(language, "childWho")}</h2>
				<Choice
					name="pronoun"
					label={t(language, "gender")}
					chosen={child.pronoun ?? "they"}
					options={PRONOUNS.map((value) => ({ value, label: t(language, PRONOUN_TEXT[value]) }))}
				/>
				<Field id="description" label={t(language, "childLooks")} hint={t(language, "childLooksHint")}>
					<Words
						id="description"
						name="description"
						rows={2}
						value={child.description ?? ""}
						placeholder={t(language, "childLooksExample")}
					/>
				</Field>
			</section>
			<section class="grid gap-5">
				<div>
					<h2 class="text-lg font-semibold">{t(language, "childClothes")}</h2>
					<p class="text-sm text-muted-foreground">{t(language, "childClothesHint")}</p>
				</div>
				{piece("top", "clothesTopExample")}
				{piece("bottom", "clothesBottomExample")}
				{piece("shoes", "clothesShoesExample")}
			</section>
			<div class="grid gap-3">
				<Fold title={t(language, "childMoments")}>
					<div class="grid gap-5">
						<p class="text-sm text-muted-foreground">{t(language, "childMomentsHint")}</p>
						{piece("pyjamas")}
						{piece("coat")}
						{piece("hat")}
						{piece("gloves")}
						<Choice
							name="swimsuit"
							label={t(language, "clothesSwimsuit")}
							hint={t(language, "clothesSwimsuitHint")}
							chosen={child.swimsuit ?? "orange"}
							options={SUIT_COLOURS.map((value) => ({ value, label: t(language, COLOUR_TEXT[value]) }))}
						/>
					</div>
				</Fold>
				<Fold title={t(language, "style")}>
					<Field id="style" label={t(language, "style")} hint={t(language, "styleHint")}>
						<Words id="style" name="style" value={style} rows={3} max={STYLE_MAX} />
					</Field>
				</Fold>
				{imagesHost !== undefined && (
					<Fold title={t(language, "childDrawing")}>
						<div class="grid gap-3">
							<FilePick name="drawing" label={t(language, "childDrawingPick")} language={language} />
							<p class="text-sm text-muted-foreground">{t(language, "childDrawingGoes", { host: imagesHost })}</p>
						</div>
					</Fold>
				)}
			</div>
		</div>
	);
}

/** Someone who may be with the child: what the child calls them, and what they look like. */
export function PersonFields({
	who: role,
	person = { name: "", description: "" },
	many = false,
	assistant,
	language,
}: {
	who: Role;
	person?: { id?: number; name: string; description: string };
	/** Whether the form has several people. */
	many?: boolean;
	assistant: boolean;
	language: Language;
}) {
	const id = `${role}${person.id ?? ""}`;
	return (
		<div class="grid gap-5" data-draft>
			<Field id={`${id}-name`} label={t(language, "personName")} hint={t(language, "personNameHint")}>
				<input
					id={`${id}-name`}
					class="input"
					type="text"
					name={many ? `${role}Name` : "name"}
					data-as={many ? "name" : undefined}
					value={person.name}
					placeholder={t(language, role === "adult" ? "adultNameExample" : "siblingNameExample")}
					maxlength={RELATIVE_NAME_MAX}
					required
					autocomplete="off"
				/>
			</Field>
			<Field id={`${id}-looks`} label={t(language, "looks")} hint={t(language, `${role}LooksHint`)}>
				<Words
					id={`${id}-looks`}
					name={many ? `${role}Looks` : "description"}
					as={many ? "description" : undefined}
					rows={2}
					value={person.description}
					placeholder={t(language, `${role}LooksExample`)}
				/>
			</Field>
			{assistant && <Assist subject={role} who={person.id} language={language} />}
		</div>
	);
}

/** A place of the pictures: its name, and what is always there. */
export function PlaceFields({
	place = { name: "", description: "" },
	assistant,
	language,
}: {
	place?: { name: string; description: string };
	assistant: boolean;
	language: Language;
}) {
	return (
		<div class="grid gap-5" data-draft>
			<Field id="name" label={t(language, "placeName")}>
				<input
					id="name"
					class="input"
					type="text"
					name="name"
					value={place.name}
					placeholder={t(language, "placeNameExample")}
					maxlength={PLACE_NAME_MAX}
					required
					autocomplete="off"
				/>
			</Field>
			<Field id="description" label={t(language, "placeLooks")} hint={t(language, "placeLooksHint")}>
				<Words
					id="description"
					name="description"
					rows={2}
					max={PLACE_LOOKS_MAX}
					value={place.description}
					placeholder={t(language, "placeLooksExample")}
				/>
			</Field>
			{assistant && <Assist subject="place" language={language} />}
		</div>
	);
}
