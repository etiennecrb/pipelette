import type { Child } from "hono/jsx";
import { type Text, t } from "../../i18n.ts";
import { SUIT_COLOURS, type SuitColour } from "../../recipe/decency.ts";
import type { KeptPlace } from "../../recipe/places.ts";
import {
	type Character,
	FIELD_MAX,
	PRONOUNS,
	RELATIVE_NAME_MAX,
	type Recipe,
	type Relative,
	ROLES,
	type Role,
	STYLE_MAX,
} from "../../recipe/recipes.ts";
import { dollars, type Language, locale } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView, type Shown } from "../picture.tsx";
import { Field, FilePick, Fold, type Frame, Heading, Studio, Tip } from "./layout.tsx";
import { type BatchView, NoPicture, Paused } from "./review.tsx";

const SUIT_TEXT = {
	orange: "colourOrange",
	red: "colourRed",
	yellow: "colourYellow",
	green: "colourGreen",
	pink: "colourPink",
	purple: "colourPurple",
} as const satisfies Record<SuitColour, Text>;

const PRONOUN_TEXT = { she: "pronounShe", he: "pronounHe", they: "pronounThey" } as const satisfies Record<
	Character["pronoun"],
	Text
>;

/** What a family describes: its people, and its places. */
type Part = Role | "place";

function RelativeFields({
	part,
	relative,
	disabled,
	language,
}: {
	part: Part;
	relative: Relative | undefined;
	disabled: boolean;
	language: Language;
}) {
	return (
		<div class="relative-row grid gap-3">
			<div class="flex items-end gap-3">
				<label class="grid min-w-0 flex-1 gap-2 text-sm font-medium">
					{t(language, "adultName")}
					<input type="hidden" name={`${part}Id`} value={relative?.id ?? ""} disabled={disabled} />
					<input
						class="input font-normal"
						type="text"
						name={`${part}Name`}
						value={relative?.name ?? ""}
						placeholder={t(language, `${part}NameExample`)}
						maxlength={RELATIVE_NAME_MAX}
						required
						disabled={disabled}
						autocomplete="off"
					/>
				</label>
				{!disabled && (
					<button
						class="btn"
						data-variant="ghost"
						data-size="icon"
						type="button"
						aria-label={t(language, `${part}Remove`)}
						data-remove=".relative-row"
					>
						<Icon name="close" />
					</button>
				)}
			</div>
			<label class="grid gap-2 text-sm font-medium">
				{t(language, part === "place" ? "placeLooks" : "adultLooks")}
				<textarea
					class="textarea font-normal"
					name={`${part}Looks`}
					rows={2}
					placeholder={t(language, `${part}LooksExample`)}
					maxlength={FIELD_MAX}
					required
					disabled={disabled}
				>
					{relative?.description ?? ""}
				</textarea>
			</label>
		</div>
	);
}

/** What looks the same in every picture, in the family's own words. A page has each part once. */
function Relatives({
	part,
	relatives,
	disabled,
	language,
}: {
	part: Part;
	relatives: readonly Relative[];
	disabled: boolean;
	language: Language;
}) {
	// There is always an adult to describe. Another child or a place, only for who has one.
	const shown = relatives.length > 0 || disabled || part !== "adult" ? relatives : [undefined];
	return (
		<fieldset id={`${part}s`} class="grid min-w-0 gap-6">
			{/* The places are in a fold that has this title already. */}
			<legend class={part === "place" ? "sr-only" : "flex items-center gap-1.5 pb-3 font-semibold"}>
				{t(language, `${part}s`)}
				{part !== "place" && <Tip>{t(language, `${part}sTip`)}</Tip>}
			</legend>
			{shown.map((relative) => (
				<RelativeFields part={part} relative={relative} disabled={disabled} language={language} />
			))}
			{!disabled && (
				<>
					<template id={`one-${part}`}>
						<RelativeFields part={part} relative={undefined} disabled={false} language={language} />
					</template>
					<button class="btn w-fit" data-variant="outline" data-size="sm" type="button" data-add={`one-${part}`}>
						<Icon name="add" />
						{t(language, `${part}Add`)}
					</button>
				</>
			)}
		</fieldset>
	);
}

/** Who is with the child: any family. */
function Family({ of, disabled, language }: { of?: Character; disabled: boolean; language: Language }) {
	return ROLES.filter((role) => role === "adult" || !disabled || (of?.siblings.length ?? 0) > 0).map((role) => (
		<Relatives part={role} relatives={of?.[`${role}s`] ?? []} disabled={disabled} language={language} />
	));
}

function CharacterFields({
	character,
	style,
	id,
	disabled = false,
	language,
}: {
	character: Partial<Character> | undefined;
	style: string;
	id: string;
	disabled?: boolean;
	language: Language;
}) {
	const line = (name: Exclude<keyof Character, "pronoun" | "swimsuit" | "adults" | "siblings">, label: Text) => (
		<Field id={`${id}-${name}`} label={t(language, label)}>
			<input
				id={`${id}-${name}`}
				class="input"
				type="text"
				name={name}
				value={character?.[name] ?? ""}
				maxlength={FIELD_MAX}
				required
				disabled={disabled}
			/>
		</Field>
	);
	return (
		<>
			<p class="text-sm text-muted-foreground">{t(language, "characterEnglish")}</p>
			{line("description", "characterDescription")}
			<Field id={`${id}-pronoun`} label={t(language, "pronoun")}>
				<select id={`${id}-pronoun`} class="select" name="pronoun" disabled={disabled}>
					{PRONOUNS.map((pronoun) => (
						<option value={pronoun} selected={pronoun === character?.pronoun}>
							{t(language, PRONOUN_TEXT[pronoun])}
						</option>
					))}
				</select>
			</Field>
			<div class="grid gap-4 sm:grid-cols-3">
				{line("top", "clothesTop")}
				{line("bottom", "clothesBottom")}
				{line("shoes", "clothesShoes")}
				{line("pyjamas", "clothesPyjamas")}
				{line("coat", "clothesCoat")}
				{line("hat", "clothesHat")}
				{line("gloves", "clothesGloves")}
				<Field id={`${id}-swimsuit`} label={t(language, "clothesSwimsuit")}>
					<select id={`${id}-swimsuit`} class="select w-full" name="swimsuit" disabled={disabled}>
						{SUIT_COLOURS.map((colour) => (
							<option value={colour} selected={colour === character?.swimsuit}>
								{t(language, SUIT_TEXT[colour])}
							</option>
						))}
					</select>
				</Field>
			</div>
			<Field id={`${id}-style`} label={t(language, "style")}>
				<textarea
					id={`${id}-style`}
					class="textarea"
					name="style"
					rows={4}
					maxlength={STYLE_MAX}
					required
					disabled={disabled}
				>
					{style}
				</textarea>
			</Field>
		</>
	);
}

/** A family's own character: described, or drawn, then chosen among proposals. */
function OwnCharacter({
	starter: { character, style },
	cost,
	canDraw,
	imagesHost,
	language,
}: {
	starter: { character: Character; style: string };
	cost: number;
	canDraw: boolean;
	imagesHost: string;
	language: Language;
}) {
	if (!canDraw) {
		return <p>{t(language, "noImages")}</p>;
	}
	// Something to change rather than to make up. What the child wears by day shows in the pictures to choose from.
	const { pyjamas, coat, hat, gloves, swimsuit } = character;
	return (
		<form
			class="grid gap-5"
			hx-post="/studio/upload/character"
			hx-include="#adults, #siblings"
			hx-encoding="multipart/form-data"
			hx-disabled-elt="find button[type=submit]"
		>
			<CharacterFields
				id="own"
				character={{ pyjamas, coat, hat, gloves, swimsuit }}
				style={style}
				language={language}
			/>
			<div class="grid gap-3">
				<FilePick name="drawing" label={t(language, "characterDrawing")} language={language} />
				<p class="text-sm text-muted-foreground">{t(language, "characterDrawingGoes", { host: imagesHost })}</p>
			</div>
			<button class="btn w-fit" type="submit">
				{t(language, "characterPropose", { cost: dollars(cost, language) })}
			</button>
		</form>
	);
}

export function RecipePage({
	frame,
	recipe,
	places,
	earlier,
	reference,
	starter,
	cost,
	canDraw,
	imagesHost,
}: {
	frame: Frame;
	recipe: Recipe | undefined;
	places: readonly KeptPlace[];
	earlier: readonly Recipe[];
	reference: Shown | undefined;
	starter: { character: Character; style: string };
	cost: number;
	canDraw: boolean;
	imagesHost: string;
}) {
	const { language, owner } = frame;
	const day = (at: string) => new Intl.DateTimeFormat(locale(language), { dateStyle: "long" }).format(new Date(at));
	const own = (
		<OwnCharacter starter={starter} cost={cost} canDraw={canDraw} imagesHost={imagesHost} language={language} />
	);
	if (recipe === undefined) {
		return (
			<Studio frame={frame} title={t(language, "characterChoose")} at="/studio/recipe">
				<div class="mx-auto grid max-w-lg gap-8">
					<div class="grid justify-items-center gap-5 text-center">
						<div class="tile w-full max-w-xs">
							<img class="aspect-square w-full" src="/studio/starter-pictures/putting-on-shoes.jpg" alt="" />
						</div>
						<h1 class="text-2xl font-semibold tracking-tight">{t(language, "characterChoose")}</h1>
						<p class="text-balance text-muted-foreground">{t(language, owner ? "characterChooseWhy" : "ownerOnly")}</p>
					</div>
					{owner && (
						<form class="grid gap-6" hx-post="/studio/recipe/starter">
							<Family disabled={false} language={language} />
							<button class="btn" data-size="lg" type="submit">
								{t(language, "characterStarterUse")}
							</button>
						</form>
					)}
					{owner && <Fold title={t(language, "characterOwn")}>{own}</Fold>}
				</div>
			</Studio>
		);
	}
	return (
		<Studio frame={frame} title={t(language, "character")} at="/studio/recipe">
			<Heading title={t(language, "character")} tip={t(language, owner ? "characterTip" : "ownerOnly")} />
			<div class="grid items-start gap-8 md:grid-cols-[2fr_3fr] lg:gap-12">
				{reference !== undefined && (
					<div class="tile">
						<PictureView shown={reference} label={recipe.character.description} from="/studio" />
					</div>
				)}
				<div class="grid gap-8">
					<form class="grid gap-5" hx-post="/studio/recipe">
						<CharacterFields
							id="current"
							character={recipe.character}
							style={recipe.style}
							disabled={!owner}
							language={language}
						/>
						<Family of={recipe.character} disabled={!owner} language={language} />
						{owner && (
							<button class="btn w-fit" type="submit">
								{t(language, "save")}
							</button>
						)}
					</form>
					<div class="grid gap-3">
						{owner && <Fold title={t(language, "characterOther")}>{own}</Fold>}
						{(owner || places.length > 0) && (
							<Fold title={t(language, "places")}>
								<form class="grid gap-5" hx-post="/studio/recipe/places">
									<Relatives part="place" relatives={places} disabled={!owner} language={language} />
									{owner && (
										<div class="flex items-center gap-1.5">
											<button class="btn w-fit" data-variant="outline" type="submit">
												{t(language, "placesSave")}
											</button>
											<Tip>{t(language, "placesTip")}</Tip>
										</div>
									)}
								</form>
							</Fold>
						)}
						<Fold title={t(language, "recipeRules")}>
							<pre class="rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap">{recipe.rules}</pre>
						</Fold>
						{earlier.length > 0 && (
							<Fold title={t(language, "recipeEarlier")}>
								<ul class="grid gap-4 text-sm">
									{earlier.map(({ version, createdAt, character }) => (
										<li>
											<h3 class="font-medium">{t(language, "versionOf", { version, day: day(createdAt) })}</h3>
											<p class="text-muted-foreground">{character.description}</p>
										</li>
									))}
								</ul>
							</Fold>
						)}
					</div>
				</div>
			</div>
		</Studio>
	);
}

/** The proposals for a new character. It asks for itself again while they are drawn. */
export function Proposals({
	draftId,
	view,
	version,
	limit,
	language,
}: {
	draftId: number;
	view: BatchView;
	version: string;
	limit: number;
	language: Language;
}) {
	const { batch, candidates } = view;
	const running = batch.state === "running";
	return (
		<div
			id="proposals"
			class="grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
			hx-get={running ? `/studio/drafts/${draftId}/proposals?seen=${version}` : undefined}
			hx-trigger={running ? "every 2s" : undefined}
			hx-swap={running ? "outerHTML" : undefined}
		>
			{batch.state === "paused" && (
				<div class="sm:col-span-2 lg:col-span-4">
					<Paused batch={batch} limit={limit} language={language} />
				</div>
			)}
			{candidates.map((candidate) => {
				const { id, shown, state } = candidate;
				if (shown === undefined) {
					return <NoPicture candidate={candidate} language={language} />;
				}
				return (
					<article class="grid content-start gap-3">
						<div class="tile">
							<PictureView shown={shown} label={t(language, "candidate", { id })} from="/studio" />
						</div>
						<button
							class="btn"
							data-variant="outline"
							type="button"
							hx-post={`/studio/drafts/${draftId}/choose`}
							hx-vals={JSON.stringify({ candidate: String(id) })}
							disabled={state !== "ready"}
						>
							{t(language, "characterChooseThis")}
						</button>
					</article>
				);
			})}
		</div>
	);
}

export function DraftPage({ frame, children }: { frame: Frame; children: Child }) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={t(language, "characterProposals")} at="/studio/recipe">
			<Heading
				title={t(language, "characterProposals")}
				tip={t(language, "characterProposalsTip")}
				back={{ href: "/studio/recipe", label: t(language, "character") }}
			/>
			{children}
		</Studio>
	);
}
