// Who and what every picture shows: the child, the adults, the other children, and the places. Each has a card with the
// picture that the others are drawn from, and a page of its own.

import type { Child as Node } from "hono/jsx";
import { PROPOSALS } from "../../generate/harness.ts";
import { type Text, t } from "../../i18n.ts";
import type { Child, Role } from "../../recipe/recipes.ts";
import { type Language, locale } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView, type Shown } from "../picture.tsx";
import { bankAddress } from "./bank.tsx";
import { type At, CheckedForm, ConfirmDialog, FamilyTabs, type Frame, Heading, Notice, Studio } from "./layout.tsx";
import { ChildFields, PersonFields, PlaceFields } from "./people.tsx";
import { type BatchView, NoPicture, Paused } from "./review.tsx";

/** An adult of the family, or another child: the segment of their addresses. */
export const ROLE_PATH = { adult: "adults", sibling: "siblings" } as const satisfies Record<Role, string>;

/** The page that has someone of the family, or a place. */
export const pageOf = (of: Role | Pictures | undefined): string =>
	of === "place" ? "/studio/places" : "/studio/family";

/** Someone of the family or a place, with its picture and the last ones proposed for it, when there are some. */
export type Pictured = {
	id: number;
	name: string;
	description: string;
	shown: Shown | undefined;
	draftId: number | undefined;
};

/** What the pages say of the picture of a person, the child too, and of that of a place. */
const PICTURE_TEXT = {
	person: {
		draw: "childDraw",
		more: "portraitAgain",
		pick: "portraitsTitle",
		others: "pastPortraits",
		choose: "portraitChoose",
		keep: "portraitKeep",
		mayDiffer: "portraitTitle",
	},
	place: {
		draw: "placeDraw",
		more: "drawMore",
		pick: "pictureChoose",
		others: "pastPictures",
		choose: "keepThis",
		keep: "keepCard",
		mayDiffer: "pictureTitle",
	},
} as const satisfies Record<"person" | "place", Record<string, Text>>;
type Pictures = keyof typeof PICTURE_TEXT;

/** Of someone who stands whole in the middle of their portrait, what one knows them by in a small one. */
const BUST = { x: 0.25, y: 0.02, size: 0.5 };

/** One person or one place: its picture, what they look like, and the way to change it, or to give it a picture. */
function Entry({
	of,
	one: { name, description, shown, draftId },
	path,
	owner,
	canDraw,
	language,
}: {
	of: Pictures;
	one: Pictured;
	path: string;
	owner: boolean;
	/** Whether its picture may be drawn. */
	canDraw: boolean;
	language: Language;
}) {
	const { draw, pick } = PICTURE_TEXT[of];
	return (
		<article class="entry">
			{shown === undefined ? (
				<span class="entry-mark">
					<Icon name={of === "place" ? "place" : "character"} class="size-7" />
				</span>
			) : (
				<PictureView
					shown={of === "person" ? { ...shown, crop: BUST } : shown}
					label={name}
					from="/studio"
					class="entry-picture"
				/>
			)}
			<div class="grid min-w-0 flex-1 gap-3">
				<div>
					<h3 class="font-semibold">{name}</h3>
					<p class="text-sm text-muted-foreground">{description}</p>
				</div>
				{owner && (
					<div class="flex flex-wrap gap-2">
						<a
							class="btn"
							data-variant="outline"
							data-size="sm"
							href={path}
							aria-label={t(language, "changeOf", { name })}
						>
							{t(language, "change")}
						</a>
						{shown === undefined && draftId !== undefined && (
							<a class="btn" data-size="sm" href={`/studio/drafts/${draftId}`}>
								{t(language, pick)}
							</a>
						)}
						{shown === undefined && draftId === undefined && canDraw && (
							<button
								class="btn"
								data-variant="outline"
								data-size="sm"
								type="button"
								hx-post={`${path}/pictures`}
								hx-disabled-elt="this"
							>
								<Icon name="ideas" />
								{t(language, draw, { count: PROPOSALS })}
							</button>
						)}
					</div>
				)}
			</div>
		</article>
	);
}

/** A group of entries, and how to add one. */
function Group({
	title,
	add,
	children,
}: {
	title: string;
	add: { href: string; label: string } | undefined;
	children: Node;
}) {
	return (
		<section class="grid gap-4">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h2 class="text-lg font-semibold">{title}</h2>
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
	child,
	portrait,
	people,
	canDraw,
	outdated,
	earlier,
}: {
	frame: Frame;
	child: Child;
	portrait: Shown | undefined;
	people: Record<Role, readonly Pictured[]>;
	/** Whether the pictures of the adults and of the other children may be drawn. */
	canDraw: boolean;
	/** How many cards still show the family as it was. */
	outdated: number;
	earlier: readonly EarlierChild[];
}) {
	const { language, owner } = frame;
	const { description, top, bottom, shoes } = child;
	const group = (role: Role, title: Text, add: Text) => (
		<Group
			title={t(language, title)}
			add={owner ? { href: `/studio/family/${ROLE_PATH[role]}/new`, label: t(language, add) } : undefined}
		>
			{people[role].map((one) => (
				<Entry
					of="person"
					one={one}
					path={`/studio/family/${ROLE_PATH[role]}/${one.id}`}
					owner={owner}
					canDraw={canDraw}
					language={language}
				/>
			))}
		</Group>
	);
	const day = new Intl.DateTimeFormat(locale(language), { dateStyle: "long" });
	return (
		<Studio frame={frame} title={t(language, "family")} at="/studio/family">
			<Heading title={t(language, "family")} tabs={<FamilyTabs at="family" language={language} />} />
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
				{group("adult", "adults", "adultAdd")}
				{group("sibling", "siblings", "siblingAdd")}
				{owner && earlier.length > 0 && (
					<section class="grid gap-4">
						<h2 class="text-lg font-semibold">{t(language, "childEarlier")}</h2>
						<div class="card-grid">
							{earlier.map(({ version, createdAt, description: looks, shown }) => (
								<div class="tile gap-2">
									{shown !== undefined && <PictureView shown={shown} label={looks} from="/studio" />}
									<p class="px-3 text-sm text-muted-foreground">{day.format(new Date(createdAt))}</p>
									<button
										class="btn"
										data-variant="outline"
										data-size="sm"
										type="button"
										hx-post={`/studio/family/child/versions/${version}`}
										hx-disabled-elt="this"
									>
										{t(language, "restoreShort")}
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
		<Notice
			text={t(language, count === 1 ? "outdatedOne" : "outdated", { count })}
			href={bankAddress({ show: "outdated" })}
		>
			<Icon name="redraw" />
			{t(language, "outdatedSee")}
		</Notice>
	);
}

/** The picture of whom or of what a page changes, and the way to the others proposed for it. */
function ItsPicture({
	of,
	one: { name, shown, draftId },
	language,
}: {
	of: Pictures;
	one: Pictured;
	language: Language;
}) {
	return (
		(shown !== undefined || draftId !== undefined) && (
			<div class="mb-8 flex flex-wrap items-end gap-4">
				{shown !== undefined && (
					<PictureView
						shown={shown}
						label={name}
						from="/studio"
						class="aspect-square w-56 rounded-xl bg-card shadow-xs"
					/>
				)}
				{draftId !== undefined && (
					<a class="btn" data-variant="outline" href={`/studio/drafts/${draftId}`}>
						{t(language, PICTURE_TEXT[of][shown === undefined ? "pick" : "others"])}
					</a>
				)}
			</div>
		)
	);
}

/** A page with one form: what it changes, one button that saves, and one that leaves things as they were. */
function EditPage({
	frame,
	at,
	title,
	back,
	path,
	save,
	picture,
	remove,
	children,
}: {
	frame: Frame;
	at: At;
	title: string;
	back: { href: string; label: string };
	path: string;
	save: string;
	/** What is changed, when it has a picture that the others are drawn from, and whether one may be drawn. */
	picture?: { of: Pictures; one: Pictured | undefined; canDraw: boolean };
	/** The name of whom or what one may take away, and where that is asked. */
	remove?: { name: string; path: string } | undefined;
	children: Node;
}) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={title} at={at}>
			<div class="max-w-2xl">
				<Heading title={title} back={back} />
				{picture?.one !== undefined && <ItsPicture of={picture.of} one={picture.one} language={language} />}
				<CheckedForm
					path={path}
					class="gap-8"
					upload
					save={save}
					more={
						<>
							{picture?.canDraw === true && (
								<button class="btn" data-variant="outline" type="submit" name="portrait" value="new" data-other>
									<Icon name="ideas" />
									{t(language, PICTURE_TEXT[picture.of][picture.one?.shown === undefined ? "draw" : "more"], {
										count: PROPOSALS,
									})}
								</button>
							)}
							<a class="btn" data-variant="outline" href={back.href}>
								{t(language, "cancel")}
							</a>
							{remove !== undefined && (
								<button class="btn ms-auto text-destructive" data-variant="ghost" type="button" data-open="remove">
									<Icon name="delete" />
									{t(language, "remove")}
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
						title={t(language, "personRemoveTitle", { name: remove.name })}
						text={t(language, "removeText")}
						action={t(language, "remove")}
						path={remove.path}
						language={language}
					/>
				)}
			</div>
		</Studio>
	);
}

const backTo = (of: Pictures, language: Language) => ({
	href: pageOf(of),
	label: t(language, of === "place" ? "places" : "family"),
});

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
			back={backTo("person", language)}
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
	imagesHost,
}: {
	frame: Frame;
	who: Role;
	person: Pictured | undefined;
	/** The last adult stays: a child is seldom alone. */
	removable: boolean;
	assistant: boolean;
	/** Where their portrait is drawn, when it may be. */
	imagesHost: string | undefined;
}) {
	const { language } = frame;
	const path = `/studio/family/${ROLE_PATH[role]}/${person?.id ?? "new"}`;
	return (
		<EditPage
			frame={frame}
			at="/studio/family"
			title={person?.name ?? t(language, `${role}Add`)}
			back={backTo("person", language)}
			path={path}
			save={t(language, "save")}
			picture={{ of: "person", one: person, canDraw: imagesHost !== undefined }}
			remove={person !== undefined && removable ? { name: person.name, path: `${path}/remove` } : undefined}
		>
			<PersonFields who={role} person={person} assistant={assistant} imagesHost={imagesHost} language={language} />
		</EditPage>
	);
}

export function PlacesPage({
	frame,
	places,
	canDraw,
	outdated,
}: {
	frame: Frame;
	places: readonly Pictured[];
	/** Whether their pictures may be drawn. */
	canDraw: boolean;
	/** How many cards still show the family, or a place, as it was. */
	outdated: number;
}) {
	const { language, owner } = frame;
	return (
		<Studio frame={frame} title={t(language, "places")} at="/studio/family">
			<Heading title={t(language, "places")} tabs={<FamilyTabs at="places" language={language} />}>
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
				<p class="py-16 text-center text-muted-foreground">{t(language, "placesNone")}</p>
			) : (
				<div class="grid gap-3 sm:grid-cols-2">
					{places.map((place) => (
						<Entry
							of="place"
							one={place}
							path={`/studio/places/${place.id}`}
							owner={owner}
							canDraw={canDraw}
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
	imagesHost,
}: {
	frame: Frame;
	place: Pictured | undefined;
	assistant: boolean;
	/** Where its picture is drawn, when it may be. */
	imagesHost: string | undefined;
}) {
	const { language } = frame;
	const path = `/studio/places/${place?.id ?? "new"}`;
	return (
		<EditPage
			frame={frame}
			at="/studio/family"
			title={place?.name ?? t(language, "placeAdd")}
			back={backTo("place", language)}
			path={path}
			save={t(language, "save")}
			picture={{ of: "place", one: place, canDraw: imagesHost !== undefined }}
			remove={place && { name: place.name, path: `${path}/remove` }}
		>
			<PlaceFields place={place} assistant={assistant} imagesHost={imagesHost} language={language} />
		</EditPage>
	);
}

/** What changes with another look: the picture that all the others are drawn from. */
export function PortraitChoice({
	of = "person",
	canDraw,
	language,
}: {
	of?: Pictures;
	canDraw: boolean;
	language: Language;
}) {
	const { mayDiffer, draw, keep } = PICTURE_TEXT[of];
	return (
		<div class="advice">
			{/* It takes the place of the remarks, which were read by then. */}
			<input type="hidden" name="checked" value="1" />
			<p class="font-medium">{t(language, mayDiffer)}</p>
			<div class="flex flex-wrap gap-2">
				{canDraw && (
					<button class="btn" type="submit" name="portrait" value="new">
						{t(language, draw, { count: PROPOSALS })}
					</button>
				)}
				<button class="btn" data-variant="outline" type="submit" name="portrait" value="keep">
					{t(language, keep)}
				</button>
			</div>
		</div>
	);
}

/** Whose pictures a draft proposes, when it is not the child: whom or what, and the picture they have today. */
export type Proposed = { of: Pictures; name: string; shown: Shown | undefined };

/** The proposals of a draft, each in its place from the start. It asks for itself again until all are there. */
export function Portraits({
	draftId,
	about,
	view,
	version,
	limit,
	language,
}: {
	draftId: number;
	about: Proposed | undefined;
	view: BatchView;
	version: string;
	/** The daily limit, which a paused batch may name. */
	limit: number;
	language: Language;
}) {
	const { batch, candidates } = view;
	const running = batch.state === "running";
	const drawn = [...candidates].sort((a, b) => a.place - b.place);
	const slots = Array.from({ length: Math.max(batch.wanted, drawn.length) }, (_, index) => drawn[index]);
	const { of = "person", name = t(language, "portrait"), shown: now } = about ?? {};
	const { choose, keep, more } = PICTURE_TEXT[of];
	const isAmong = slots.some((candidate) => candidate?.pictureId === now?.pictureId);
	// The one they have is beside the others, to compare with.
	const isBeside = now !== undefined && !isAmong;
	const Keep = () => (
		<a class="btn text-center" data-variant="outline" href={pageOf(of)}>
			{t(language, keep)}
		</a>
	);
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
			<div
				class={`grid grid-cols-2 gap-4 ${slots.length + Number(isBeside) > 3 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
			>
				{slots.map((candidate) =>
					candidate?.shown === undefined ? (
						<div class="tile">
							<NoPicture candidate={candidate} language={language} />
						</div>
					) : (
						<div class="tile grid content-start gap-2">
							<PictureView shown={candidate.shown} label={name} from="/studio" />
							{now !== undefined && candidate.pictureId === now.pictureId ? (
								<Keep />
							) : (
								<button
									class="btn"
									type="button"
									disabled={candidate.state !== "ready"}
									hx-post={`/studio/drafts/${draftId}/choose`}
									hx-vals={JSON.stringify({ candidate: candidate.id })}
									hx-disabled-elt="this"
								>
									{t(language, candidate.state === "ready" ? choose : "stepChecking")}
								</button>
							)}
						</div>
					),
				)}
				{isBeside && (
					<div class="tile grid content-start gap-2">
						<PictureView shown={now} label={name} from="/studio" />
						<Keep />
					</div>
				)}
			</div>
			{!running && (
				<button
					class="btn w-fit"
					data-variant="outline"
					type="button"
					hx-post={`/studio/drafts/${draftId}/again`}
					hx-disabled-elt="this"
				>
					<Icon name="redraw" />
					{t(language, more, { count: PROPOSALS })}
				</button>
			)}
		</div>
	);
}

/** Where one of the proposals of a draft is chosen, once the family is set. */
export function PortraitPage({
	frame,
	about,
	isFromTheirs,
	children,
}: {
	frame: Frame;
	about: Proposed | undefined;
	/** Whether they are drawn from a picture the family gave, as the next ones would be. */
	isFromTheirs: boolean;
	children: Node;
}) {
	const { language } = frame;
	const { of = "person", name } = about ?? {};
	const title = t(language, PICTURE_TEXT[of].pick);
	const text = [name, isFromTheirs ? t(language, "givenFrom") : undefined].filter((one) => one !== undefined);
	return (
		<Studio frame={frame} title={title} at="/studio/family">
			<Heading title={title} text={text.join(" · ") || undefined} back={backTo(of, language)} />
			{children}
		</Studio>
	);
}
