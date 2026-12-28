// Who and what every picture shows: the child, the adults, the other children, and the places. Each has a card, and a
// page of its own with one button that saves it.

import type { Child as Node } from "hono/jsx";
import type { Card } from "../../bank/bank.ts";
import { PROPOSALS } from "../../generate/harness.ts";
import { type Text, t } from "../../i18n.ts";
import type { KeptPlace } from "../../recipe/places.ts";
import type { Character, Child, Relative, Role } from "../../recipe/recipes.ts";
import { type Language, locale } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView, type Shown } from "../picture.tsx";
import { CardPick, GRID } from "./bank.tsx";
import { type At, CheckedForm, ConfirmDialog, type Frame, Heading, Notice, SectionHead, Studio } from "./layout.tsx";
import { ChildFields, PersonFields, PlaceFields } from "./people.tsx";
import { NoPicture, Paused, type ReviewView } from "./review.tsx";

/** An adult of the family, or another child: the segment of their addresses. */
export const ROLE_PATH = { adult: "adults", sibling: "siblings" } as const satisfies Record<Role, string>;

/** One person or one place: who, what they look like, and the way to change it. */
function Entry({
	name,
	description,
	href,
	language,
	icon,
}: {
	name: string;
	description: string;
	href: string | undefined;
	language: Language;
	icon: "character" | "place";
}) {
	return (
		<article class="entry">
			<span class="entry-mark">
				<Icon name={icon} class="size-5" />
			</span>
			<div class="min-w-0 flex-1">
				<h3 class="font-semibold">{name}</h3>
				<p class="text-sm text-muted-foreground">{description}</p>
			</div>
			{href !== undefined && (
				<a class="btn" data-variant="outline" data-size="sm" href={href} aria-label={t(language, "changeOf", { name })}>
					{t(language, "change")}
				</a>
			)}
		</article>
	);
}

/** A group of entries, with what they are for, and how to add one. */
function Group({
	title,
	text,
	add,
	children,
}: {
	title: string;
	text: string;
	add: { href: string; label: string } | undefined;
	children: Node;
}) {
	return (
		<section class="grid gap-4">
			<div class="flex flex-wrap items-end justify-between gap-3">
				<SectionHead title={title} text={text} />
				{add !== undefined && (
					<a class="btn" data-variant="outline" href={add.href}>
						<Icon name="add" />
						{add.label}
					</a>
				)}
			</div>
			<div class="grid gap-3 sm:grid-cols-2">{children}</div>
		</section>
	);
}

/** An earlier child, with the version of the recipe that has them. */
export type EarlierChild = { version: number; createdAt: string; description: string; shown: Shown | undefined };

export function FamilyPage({
	frame,
	character,
	portrait,
	outdated,
	earlier,
}: {
	frame: Frame;
	character: Character;
	portrait: Shown | undefined;
	/** How many cards still show the family as it was. */
	outdated: number;
	earlier: readonly EarlierChild[];
}) {
	const { language, owner } = frame;
	const { description, top, bottom, shoes } = character;
	const group = (role: Role, title: Text, text: Text, add: Text) => (
		<Group
			title={t(language, title)}
			text={t(language, text)}
			add={owner ? { href: `/studio/family/${ROLE_PATH[role]}/new`, label: t(language, add) } : undefined}
		>
			{character[`${role}s`].map(({ id, name, description: looks }) => (
				<Entry
					name={name}
					description={looks}
					icon="character"
					href={owner ? `/studio/family/${ROLE_PATH[role]}/${id}` : undefined}
					language={language}
				/>
			))}
		</Group>
	);
	const day = new Intl.DateTimeFormat(locale(language), { dateStyle: "long" });
	return (
		<Studio frame={frame} title={t(language, "family")} at="/studio/family">
			<Heading title={t(language, "family")} text={t(language, "familyText")} />
			<div class="grid gap-12">
				{outdated > 0 && <OutdatedNotice count={outdated} language={language} />}
				<section class="grid gap-4">
					<h2 class="text-lg font-semibold">{t(language, "child")}</h2>
					<article class="entry items-start gap-5 p-4 max-sm:flex-col">
						{portrait !== undefined && (
							<PictureView
								shown={portrait}
								label={t(language, "child")}
								from="/studio"
								class="aspect-square w-full rounded-lg sm:w-56"
							/>
						)}
						<div class="grid flex-1 gap-4">
							<div class="grid gap-1.5">
								<p class="text-lg font-medium">{description}</p>
								<p class="text-muted-foreground">{[top, bottom, shoes].join(", ")}</p>
							</div>
							{owner && (
								<div class="flex flex-wrap gap-2">
									<a class="btn" data-variant="outline" href="/studio/family/child">
										{t(language, "childChange")}
									</a>
									<a class="btn" data-variant="ghost" href="/studio/family/child/new">
										{t(language, "childNew")}
									</a>
								</div>
							)}
						</div>
					</article>
				</section>
				{group("adult", "adults", "adultsText", "adultAdd")}
				{group("sibling", "siblings", "siblingsText", "siblingAdd")}
				{owner && earlier.length > 0 && (
					<section class="grid gap-4">
						<SectionHead title={t(language, "childEarlier")} text={t(language, "childEarlierText")} />
						<div class={GRID}>
							{earlier.map(({ version, createdAt, description: looks, shown }) => (
								<div class="tile grid content-start gap-2">
									{shown !== undefined && <PictureView shown={shown} label={looks} from="/studio" />}
									<p class="px-1 text-sm text-muted-foreground">{day.format(new Date(createdAt))}</p>
									<button
										class="btn mt-auto w-full"
										data-variant="outline"
										data-size="sm"
										type="button"
										hx-post={`/studio/family/child/versions/${version}`}
										hx-disabled-elt="this"
									>
										{t(language, "childTakeBack")}
									</button>
								</div>
							))}
						</div>
					</section>
				)}
			</div>
		</Studio>
	);
}

/** Some cards show the family as it was: they may be drawn again as it is. */
export function OutdatedNotice({ count, language }: { count: number; language: Language }) {
	return (
		<Notice text={t(language, count === 1 ? "outdatedOne" : "outdated", { count })} href="/studio/family/pictures">
			<Icon name="redraw" />
			{t(language, "outdatedSee")}
		</Notice>
	);
}

/** The cards that show the family as it was, to tick and have drawn again. */
export function OutdatedPage({ frame, cards, canDraw }: { frame: Frame; cards: readonly Card[]; canDraw: boolean }) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={t(language, "outdatedTitle")} at="/studio/family">
			<Heading
				title={t(language, "outdatedTitle")}
				text={t(language, "outdatedText")}
				back={{ href: "/studio/family", label: t(language, "family") }}
			/>
			{cards.length === 0 ? (
				<p>{t(language, "outdatedNone")}</p>
			) : (
				<form
					class="grid gap-5"
					hx-post="/studio/family/pictures"
					hx-disabled-elt="find button[type=submit]"
					data-ticks
				>
					<TickAll language={language} />
					<div class={GRID}>
						{cards.map((card) => (
							<CardPick card={card} name="concept" value={card.conceptId} checked={cards.length <= 8} />
						))}
					</div>
					<SendTicked text="redrawTicked" disabled={!canDraw} language={language} />
				</form>
			)}
		</Studio>
	);
}

/** Ticks everything in the form, or nothing. */
export function TickAll({ language }: { language: Language }) {
	return (
		<button
			class="btn w-fit"
			data-variant="ghost"
			data-size="sm"
			type="button"
			data-tick-all={t(language, "tickAll")}
			data-tick-none={t(language, "tickNone")}
		>
			{t(language, "tickAll")}
		</button>
	);
}

/** Sends what is ticked: the button says how many, and waits for one at least. */
export function SendTicked({
	text,
	variant,
	disabled = false,
	language,
	children,
}: {
	text: Text;
	variant?: string;
	disabled?: boolean;
	language: Language;
	children?: Node;
}) {
	return (
		<div class="send-ticked">
			<button
				class="btn"
				data-variant={variant}
				type="submit"
				disabled={disabled}
				data-count={disabled ? undefined : t(language, text)}
			>
				{t(language, text, { count: "" }).replace(/\s*\(\)/, "")}
			</button>
			{children}
		</div>
	);
}

/** A page with one form: what it changes, one button that saves, and one that leaves things as they were. */
function EditPage({
	frame,
	at,
	title,
	text,
	back,
	path,
	save,
	remove,
	children,
}: {
	frame: Frame;
	at: At;
	title: string;
	text?: string | undefined;
	back: { href: string; label: string };
	path: string;
	save: string;
	remove?: { label: string; title: string; text: string; path: string } | undefined;
	children: Node;
}) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={title} at={at}>
			<div class="max-w-2xl">
				<Heading title={title} text={text} back={back} />
				<CheckedForm
					path={path}
					class="gap-8"
					upload
					save={save}
					more={
						<>
							<a class="btn" data-variant="outline" href={back.href}>
								{t(language, "cancel")}
							</a>
							{remove !== undefined && (
								<button class="btn ms-auto text-destructive" data-variant="ghost" type="button" data-open="remove">
									<Icon name="delete" />
									{remove.label}
								</button>
							)}
						</>
					}
				>
					{children}
				</CheckedForm>
				{remove !== undefined && (
					<ConfirmDialog
						id="remove"
						title={remove.title}
						text={remove.text}
						action={remove.label}
						path={remove.path}
						language={language}
					/>
				)}
			</div>
		</Studio>
	);
}

const toFamily = (language: Language) => ({ href: "/studio/family", label: t(language, "family") });

export function ChildPage({
	frame,
	child,
	isNew,
	assistant,
	imagesHost,
}: {
	frame: Frame;
	child: Partial<Child>;
	/** Another child, rather than the one of the pictures. */
	isNew: boolean;
	assistant: boolean;
	imagesHost?: string | undefined;
}) {
	const { language } = frame;
	return (
		<EditPage
			frame={frame}
			at="/studio/family"
			title={t(language, isNew ? "childNew" : "childChange")}
			text={t(language, isNew ? "childNewText" : "childChangeText")}
			back={toFamily(language)}
			path="/studio/upload/child"
			save={isNew ? t(language, "childDraw", { count: PROPOSALS }) : t(language, "save")}
		>
			{isNew && <input type="hidden" name="new" value="1" />}
			<ChildFields child={child} assistant={assistant} imagesHost={imagesHost} language={language} />
		</EditPage>
	);
}

export function PersonPage({
	frame,
	who: role,
	person,
	removable,
	assistant,
}: {
	frame: Frame;
	who: Role;
	person: Relative | undefined;
	/** The last adult stays: a child is seldom alone. */
	removable: boolean;
	assistant: boolean;
}) {
	const { language } = frame;
	const path = `/studio/family/${ROLE_PATH[role]}/${person?.id ?? "new"}`;
	const name = person?.name ?? "";
	return (
		<EditPage
			frame={frame}
			at="/studio/family"
			title={person === undefined ? t(language, `${role}Add`) : name}
			text={t(language, person === undefined ? `${role}sText` : "personChangeText")}
			back={toFamily(language)}
			path={path}
			save={t(language, "save")}
			remove={
				person !== undefined && removable
					? {
							label: t(language, "remove"),
							title: t(language, "personRemoveTitle", { name }),
							text: t(language, "personRemoveText"),
							path: `${path}/remove`,
						}
					: undefined
			}
		>
			<PersonFields who={role} person={person} assistant={assistant} language={language} />
		</EditPage>
	);
}

export function PlacesPage({
	frame,
	places,
	outdated,
}: {
	frame: Frame;
	places: readonly KeptPlace[];
	/** How many cards still show the family, or a place, as it was. */
	outdated: number;
}) {
	const { language, owner } = frame;
	return (
		<Studio frame={frame} title={t(language, "places")} at="/studio/places">
			<Heading title={t(language, "places")} text={t(language, "placesText")}>
				{owner && (
					<a class="btn" data-variant="outline" href="/studio/places/new">
						<Icon name="add" />
						{t(language, "placeAdd")}
					</a>
				)}
			</Heading>
			{outdated > 0 && (
				<div class="mb-8">
					<OutdatedNotice count={outdated} language={language} />
				</div>
			)}
			{places.length === 0 ? (
				<p class="max-w-prose text-muted-foreground">{t(language, "placesNone")}</p>
			) : (
				<div class="grid gap-3 sm:grid-cols-2">
					{places.map(({ id, name, description }) => (
						<Entry
							name={name}
							description={description}
							icon="place"
							href={owner ? `/studio/places/${id}` : undefined}
							language={language}
						/>
					))}
				</div>
			)}
		</Studio>
	);
}

export function PlacePage({
	frame,
	place,
	assistant,
}: {
	frame: Frame;
	place: KeptPlace | undefined;
	assistant: boolean;
}) {
	const { language } = frame;
	const path = `/studio/places/${place?.id ?? "new"}`;
	return (
		<EditPage
			frame={frame}
			at="/studio/places"
			title={place?.name ?? t(language, "placeAdd")}
			text={t(language, place === undefined ? "placesText" : "placeChangeText")}
			back={{ href: "/studio/places", label: t(language, "places") }}
			path={path}
			save={t(language, "save")}
			remove={
				place === undefined
					? undefined
					: {
							label: t(language, "remove"),
							title: t(language, "personRemoveTitle", { name: place.name }),
							text: t(language, "placeRemoveText"),
							path: `${path}/remove`,
						}
			}
		>
			<PlaceFields place={place} assistant={assistant} language={language} />
		</EditPage>
	);
}

/** What changes with another look: the portrait that every picture is drawn from. */
export function PortraitChoice({ canDraw, language }: { canDraw: boolean; language: Language }) {
	return (
		<div class="advice">
			{/* It takes the place of the remarks, which were read by then. */}
			<input type="hidden" name="checked" value="1" />
			<p class="font-medium">{t(language, "portraitTitle")}</p>
			<p class="text-sm">{t(language, "portraitText")}</p>
			<div class="flex flex-wrap gap-2">
				{canDraw && (
					<button class="btn" type="submit" name="portrait" value="new">
						{t(language, "childDraw", { count: PROPOSALS })}
					</button>
				)}
				<button class="btn" data-variant="outline" type="submit" name="portrait" value="keep">
					{t(language, "portraitKeep")}
				</button>
			</div>
		</div>
	);
}

/** The portraits of a new child, each in its place from the start. It asks for itself again until all are there. */
export function Portraits({
	draftId,
	view,
	version,
	limit,
	language,
}: {
	draftId: number;
	view: ReviewView["batches"][number];
	version: string;
	/** The daily limit, which a paused batch may name. */
	limit: number;
	language: Language;
}) {
	const { batch, candidates } = view;
	const running = batch.state === "running";
	const drawn = [...candidates].sort((a, b) => a.place - b.place);
	const slots = Array.from({ length: Math.max(batch.wanted, drawn.length) }, (_, index) => drawn[index]);
	return (
		<div
			id="proposals"
			class="grid gap-6"
			aria-busy={running ? "true" : undefined}
			hx-get={running ? `/studio/drafts/${draftId}/proposals?seen=${version}` : undefined}
			hx-trigger={running ? "every 1500ms" : undefined}
			hx-swap={running ? "outerHTML" : undefined}
		>
			<Paused batch={batch} limit={limit} language={language} />
			<div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
				{slots.map((candidate) =>
					candidate?.shown === undefined ? (
						<div class="tile">
							<NoPicture candidate={candidate} language={language} />
						</div>
					) : (
						<div class="tile grid content-start gap-2">
							<PictureView shown={candidate.shown} label={t(language, "portrait")} from="/studio" />
							<button
								class="btn w-full"
								type="button"
								disabled={candidate.state !== "ready"}
								hx-post={`/studio/drafts/${draftId}/choose`}
								hx-vals={JSON.stringify({ candidate: candidate.id })}
								hx-disabled-elt="this"
							>
								{t(language, candidate.state === "ready" ? "portraitChoose" : "stepChecking")}
							</button>
						</div>
					),
				)}
			</div>
			{!running && (
				<div class="flex flex-wrap items-center gap-3">
					<p class="text-muted-foreground">{t(language, "portraitNone")}</p>
					<button
						class="btn"
						data-variant="outline"
						type="button"
						hx-post={`/studio/drafts/${draftId}/again`}
						hx-disabled-elt="this"
					>
						<Icon name="redraw" />
						{t(language, "portraitAgain", { count: batch.wanted })}
					</button>
				</div>
			)}
		</div>
	);
}

/** Where one of the portraits of a new child is chosen, once the family is set. */
export function PortraitPage({ frame, children }: { frame: Frame; children: Node }) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={t(language, "portraitsTitle")} at="/studio/family">
			<Heading title={t(language, "portraitsTitle")} text={t(language, "portraitsText")} back={toFamily(language)} />
			{children}
		</Studio>
	);
}
