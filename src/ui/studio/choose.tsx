// The page where a person chooses among the new pictures of a word. Each has its place from the moment it is asked for,
// and one click under it keeps it. The page has no menu: a decision leads to the next word that waits, and a request for
// other pictures does too, since they take a while.

import type { Child } from "hono/jsx";
import type { Card, Concept, closestCards } from "../../bank/bank.ts";
import { isEdit, SUGGESTION, suggestionOf } from "../../generate/batches.ts";
import { defectsOf } from "../../generate/checks.ts";
import { isBusy, slotsOf } from "../../generate/slots.ts";
import { type Text, t } from "../../i18n.ts";
import type { Family } from "../../recipe/recipes.ts";
import type { Language } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView } from "../picture.tsx";
import { CardTile, Credits } from "./bank.tsx";
import { IMPORT_SCRIPT, PickPictures } from "./import.tsx";
import { Dialog, type Frame, SectionHead, Whole } from "./layout.tsx";
import {
	Approve,
	type BatchView,
	EditDialog,
	Flags,
	type Idea,
	NoPicture,
	Paused,
	Progress,
	type Shot,
	WishDialog,
	withFaults,
} from "./review.tsx";
import { SPEAK_SCRIPT } from "./speak.tsx";

export type ChooseView = {
	concept: Concept;
	/** The card the child knows, which stays until a person replaces its picture. */
	card: Card | undefined;
	/** What was asked for and nobody has decided on, the latest first. */
	batches: readonly BatchView[];
	/** How many words have pictures to choose from. */
	left: number;
	/** How many pictures another try brings: one is the same scene again. */
	more: number;
	canDraw: boolean;
	/** Something can write down what one says. */
	speaks: boolean;
	/** The daily limit, which a paused batch may name. */
	limit: number;
};

/** A picture to choose, or the place of one that is on its way. `said` is what was asked for, in the person's words. */
type Proposal = { slot: Idea; latest: boolean; said: string | undefined };

/** What was asked for, when it was more than the word itself. */
function saidOf({ batch, asked }: BatchView, language: Language): string | undefined {
	if (isEdit(batch)) {
		return asked === undefined ? t(language, "batchFixed") : t(language, "batchEdited", { asked });
	}
	if (batch.modelId !== null) {
		return t(language, "batchRestaged");
	}
	return asked === undefined ? undefined : t(language, "batchWished", { asked });
}

/** All there is to choose from, the last asked for first. One that came to nothing is told of only while it is the last. */
export const proposalsOf = ({ batches }: ChooseView, language: Language): Proposal[] =>
	batches.flatMap((one, index) =>
		slotsOf(one)
			.filter(({ shot }) => shot?.decision == null && (index === 0 || shot?.shown !== undefined))
			.map((slot) => ({ slot, latest: index === 0, said: saidOf(one, language) })),
	);

const isDrawing = ({ batches }: ChooseView): boolean => batches.some(({ batch }) => batch.state === "running");

/** What each part of the page was drawn from, by its id: a poll names it, and brings only what is no longer so. */
export const versionsOf = (view: ChooseView, language: Language): Map<string, string> =>
	new Map([
		...view.batches.map(({ batch }) => [`batch-${batch.id}`, batch.state] as const),
		...proposalsOf(view, language).map(
			({ slot: { id, shot, step } }) => [id, `${step}-${shot?.id ?? 0}-${shot?.state ?? ""}`] as const,
		),
	]);

/** What swaps a part of the page by itself, when a poll brings it. */
const swapped = (oob: boolean) => (oob ? "true" : undefined);

/** Wants none of the new pictures: the card stays as it is, or there is none. It shows once nothing is being drawn. */
function Leave({ view, text }: { view: ChooseView; text: string }) {
	return (
		<button
			class="btn"
			data-variant="outline"
			type="button"
			hx-post={`/studio/concepts/${view.concept.id}/drop`}
			hx-disabled-elt="this"
		>
			{text}
		</button>
	);
}

/** Puts a picture in the bank, or in the place of the card's: in fewer words on a phone, where two buttons share its width. */
function Take({
	shot,
	view,
	several,
	language,
}: {
	shot: Shot;
	view: ChooseView;
	several: boolean;
	language: Language;
}) {
	const replace = view.card !== undefined;
	return (
		<Approve id={shot.id} replace={replace}>
			{replace ? (
				<>
					<span class="max-sm:hidden">{t(language, "replaceThis")}</span>
					<span class="sm:hidden">{t(language, "replaceShort")}</span>
				</>
			) : (
				t(language, several ? "keepThis" : "addToBank")
			)}
		</Approve>
	);
}

/** What the reviewer had drawn once more: a person may still prefer it. */
function FirstTry({ shot, view, language }: { shot: Shot; view: ChooseView; language: Language }) {
	const id = `first-${shot.id}`;
	const { shown } = shot;
	return shown === undefined ? null : (
		<>
			<button class="thumb" type="button" data-open={id}>
				<PictureView shown={shown} label="" from="/studio" class="size-11 rounded-md bg-card" />
				{withFaults("firstTry", defectsOf(shot.checks), language)}
			</button>
			<Dialog id={id} title={t(language, "firstTryTitle")} text={t(language, "firstTryText")} class="sm:max-w-md">
				<div class="grid gap-3">
					<PictureView
						shown={shown}
						label={view.concept.label}
						from="/studio"
						class="aspect-square w-full rounded-lg"
					/>
					<Flags candidate={shot} language={language} />
				</div>
				<footer>
					<button class="btn" data-variant="outline" type="button" data-close>
						{t(language, "close")}
					</button>
					<Take shot={shot} view={view} several language={language} />
				</footer>
			</Dialog>
		</>
	);
}

/** One picture in its place, whatever it is at, with what was found wrong and the click that keeps it. */
export function IdeaView({
	proposal: { slot, latest, said },
	view,
	seen = false,
	oob = false,
	language,
}: {
	proposal: Proposal;
	view: ChooseView;
	/** The one in sight on a phone, which shows one at a time. */
	seen?: boolean;
	oob?: boolean;
	language: Language;
}) {
	const { id, shot, earlier, step } = slot;
	const { concept, card, canDraw } = view;
	// While the next drawing is on its way, the last one is still there to see.
	const front = shot?.shown === undefined && step === "redrawing" ? earlier[0] : shot;
	const shown = front?.shown;
	const proposals = proposalsOf(view, language);
	const named = card !== undefined || proposals.some((one) => !one.latest);
	const ready = step === "done" && front?.state === "ready" && shown !== undefined;
	return (
		<article
			id={id}
			class="idea"
			data-step={step}
			data-seen={seen ? "true" : undefined}
			aria-busy={isBusy(slot) ? "true" : undefined}
			aria-label={t(language, "candidate", { id: proposals.findIndex((one) => one.slot.id === id) + 1 })}
			hx-swap-oob={swapped(oob)}
		>
			{named && <h2 class="idea-name">{t(language, latest ? "next" : "ideaBefore")}</h2>}
			<div class="idea-picture">
				{shown === undefined ? (
					<NoPicture candidate={shot} step={step} language={language} />
				) : (
					<>
						<PictureView shown={shown} label={concept.label} from="/studio" />
						{step !== "done" && <Progress step={step} language={language} />}
					</>
				)}
			</div>
			<div class="idea-said">
				{said !== undefined && <p>{said}</p>}
				{front !== undefined && shown !== undefined && step !== "checking" && (
					<Flags candidate={front} language={language} />
				)}
				{step === "done" && earlier.map((one) => <FirstTry shot={one} view={view} language={language} />)}
			</div>
			{ready && (
				<>
					<div class="idea-keep">
						{card !== undefined && (
							<span class="idea-leave sm:hidden">
								<Leave view={view} text={t(language, "keepShort")} />
							</span>
						)}
						<Take shot={front} view={view} several={proposals.length > 1} language={language} />
					</div>
					{canDraw && (
						<button class="idea-change" type="button" data-open={`edit-${front.id}`}>
							{t(language, "edit")}
						</button>
					)}
					<EditDialog
						id={`edit-${front.id}`}
						path={`/studio/candidates/${front.id}/fix`}
						shown={shown}
						flagged={defectsOf(front.checks)}
						speaks={view.speaks}
						language={language}
					/>
				</>
			)}
		</article>
	);
}

/** The picture the child knows, to compare with. */
function Now({ card, view, language }: { card: Card; view: ChooseView; language: Language }) {
	return (
		<article id="now" class="idea" data-now>
			<h2 class="idea-name">{t(language, "today")}</h2>
			<div class="idea-picture">
				<PictureView shown={card} label={card.label} from="/studio" />
			</div>
			<div class="idea-keep">
				<Leave view={view} text={t(language, "keepCard")} />
			</div>
		</article>
	);
}

/** The pictures as small as a finger, on a phone: which one is in sight, and a way to each of the others. */
export function Thumbs({ view, oob = false, language }: { view: ChooseView; oob?: boolean; language: Language }) {
	const { card } = view;
	const proposals = proposalsOf(view, language);
	const all = [
		...proposals.map(({ slot: { id, shot, earlier }, latest }) => ({
			id,
			shown: shot?.shown ?? earlier[0]?.shown,
			name: latest ? ("next" as const) : ("ideaBefore" as const),
		})),
		...(card === undefined ? [] : [{ id: "now", shown: card, name: "today" as const }]),
	];
	return (
		<div id="thumbs" class="thumbs" hidden={all.length < 2} hx-swap-oob={swapped(oob)}>
			{all.map(({ id, shown, name }, index) => (
				<button
					type="button"
					data-see={id}
					aria-current={index === 0 ? "true" : undefined}
					aria-label={t(language, "candidate", { id: index + 1 })}
				>
					{shown === undefined ? (
						<span class="thumb-place">
							<Icon name="retouch" class="size-6" />
						</span>
					) : (
						<PictureView shown={shown} label="" from="/studio" />
					)}
					{card !== undefined && all.length < 4 && <span>{t(language, name)}</span>}
				</button>
			))}
		</div>
	);
}

function leadOf(view: ChooseView, language: Language): Text | undefined {
	if (suggestionOf(view.batches.map(({ batch }) => batch)) !== undefined) {
		return undefined;
	}
	if (isDrawing(view)) {
		return "chooseDrawing";
	}
	if (view.card !== undefined) {
		return "chooseCard";
	}
	return proposalsOf(view, language).length > 1 ? "chooseSeveral" : "chooseOne";
}

/** The word, how many others wait, and the way out. */
export function Top({ view, oob = false, language }: { view: ChooseView; oob?: boolean; language: Language }) {
	const lead = leadOf(view, language);
	return (
		<div id="top" class="choose-top" hx-swap-oob={swapped(oob)}>
			<header>
				<h1>{view.concept.label}</h1>
				{view.left > 1 && <p>{t(language, "chooseLeft", { count: view.left })}</p>}
				<a class="btn" data-variant="outline" href="/studio">
					{t(language, "later")}
				</a>
			</header>
			{lead !== undefined && <p>{t(language, lead)}</p>}
		</div>
	);
}

/** What one can ask for when no picture will do, once nothing is being drawn, and why the drawing stopped if it did. */
export function Ways({ view, oob = false, language }: { view: ChooseView; oob?: boolean; language: Language }) {
	const { concept, card, batches, canDraw, more, limit } = view;
	const suggested = suggestionOf(batches.map(({ batch }) => batch));
	return (
		<section id="ways" class="ways" hx-swap-oob={swapped(oob)}>
			{suggested === undefined ? (
				batches.map(({ batch }) => <Paused batch={batch} limit={limit} language={language} />)
			) : (
				// A sign to make, a picture to bring, or the drawing all the same.
				<p class="advice">{t(language, SUGGESTION)}</p>
			)}
			{!isDrawing(view) && (
				<div>
					{suggested === undefined ? (
						canDraw && (
							<>
								<p>{t(language, "noneWill")}</p>
								<Ask path={`/studio/concepts/${concept.id}/retry`}>
									{t(language, more === 1 ? "drawAgain" : "drawMore", { count: more })}
								</Ask>
							</>
						)
					) : (
						<>
							<PickPictures class="btn" name={concept.label}>
								{t(language, "uploadOpen")}
							</PickPictures>
							{canDraw && <Ask path={`/studio/batches/${suggested.id}/continue`}>{t(language, "drawAnyway")}</Ask>}
						</>
					)}
					{canDraw && (
						<button class="btn" data-variant="outline" type="button" data-open="wish">
							{t(language, "wishOpen")}
						</button>
					)}
					{card === undefined && <Leave view={view} text={t(language, "dropCard")} />}
				</div>
			)}
		</section>
	);
}

/** A click that asks for pictures at once. */
function Ask({ path, children }: { path: string; children: Child }) {
	return (
		<button class="btn" data-variant="outline" type="button" hx-post={path} hx-disabled-elt="this">
			{children}
		</button>
	);
}

/** Asks for what changed in the page while something is being drawn, and rests once nothing is. */
export function Poller({ view, oob = false, language }: { view: ChooseView; oob?: boolean; language: Language }) {
	const seen = [...versionsOf(view, language)].map((part) => part.join(".")).join();
	const asks = {
		"hx-get": `/studio/concepts/${view.concept.id}/changes?${new URLSearchParams({ seen })}`,
		"hx-trigger": "every 1500ms",
		"hx-swap": "none",
	};
	return <div id="poll" hidden hx-swap-oob={swapped(oob)} {...(isDrawing(view) ? asks : {})} />;
}

/** `closest` are the bank's cards that one of the pictures could be taken for. */
export function ChoosePage({
	frame,
	view,
	closest,
	family,
	importing,
}: {
	frame: Frame;
	view: ChooseView;
	closest: ReturnType<typeof closestCards>;
	family: Family;
	/** The dialog that takes in a picture of theirs. */
	importing: Child;
}) {
	const { language } = frame;
	const { concept, card, batches, canDraw } = view;
	const proposals = proposalsOf(view, language);
	const all = proposals.length + (card === undefined ? 0 : 1);
	return (
		<Whole frame={frame} title={concept.label} scripts={["/app/choose.js", SPEAK_SCRIPT, IMPORT_SCRIPT]}>
			<main class="choose" data-wide hx-include="#onward">
				<input type="hidden" id="onward" name="onward" value="1" />
				<Top view={view} language={language} />
				{proposals.length > 0 && (
					<div class="gallery">
						<div id="ideas" class="ideas" data-count={all > 4 ? undefined : all}>
							{card !== undefined && <Now card={card} view={view} language={language} />}
							{proposals.map((proposal, index) => (
								<IdeaView proposal={proposal} view={view} seen={index === 0} language={language} />
							))}
						</div>
						<Thumbs view={view} language={language} />
					</div>
				)}
				<Ways view={view} language={language} />
				{batches.some(({ batch }) => batch.photoId !== null) && (
					<div class="flex flex-wrap items-center justify-center gap-3 text-sm">
						<p>{t(language, "photoKept")}</p>
						<button
							class="btn"
							data-variant="outline"
							data-size="sm"
							type="button"
							hx-post={`/studio/concepts/${concept.id}/forget-photo`}
						>
							{t(language, "photoDelete")}
						</button>
					</div>
				)}
				{closest.length > 0 && (
					<section class="mx-auto grid w-full max-w-3xl gap-3">
						<SectionHead title={t(language, "closest")} text={t(language, "closestWhy")} small />
						<div class="grid grid-cols-3 gap-3 sm:grid-cols-[repeat(auto-fill,8rem)]">
							{closest.map((one) => (
								<CardTile card={one} />
							))}
						</div>
					</section>
				)}
				<Credits cards={[...(card === undefined ? [] : [card]), ...closest]} />
				{canDraw && (
					<WishDialog
						conceptId={concept.id}
						label={concept.label}
						family={family}
						speaks={view.speaks}
						language={language}
					/>
				)}
				{importing}
				<Poller view={view} language={language} />
			</main>
		</Whole>
	);
}
