// The pictures to decide on. Each idea keeps one place on the page from the moment it is asked for: what is being done
// for it is said there, and a picture with a fault stays in sight, with its reason, until the next one takes its place.

import type { Card, Concept } from "../../bank/bank.ts";
import { type Batch, type Candidate, isEdit, isSuggestion, SUGGESTION } from "../../generate/batches.ts";
import { DEFECTS, type Defect, defectsOf, failed, isFaulty, type Question } from "../../generate/checks.ts";
import { ASKED_MAX } from "../../generate/harness.ts";
import { isBusy, type Slot, slotsOf } from "../../generate/slots.ts";
import { type Text, t } from "../../i18n.ts";
import type { Family, Role } from "../../recipe/recipes.ts";
import type { Language } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView, type Shown } from "../picture.tsx";
import { CardTile, Credits, Empty } from "./bank.tsx";
import {
	Choice,
	CropButton,
	CropDialog,
	CropInputs,
	Dialog,
	Field,
	type Frame,
	Gauge,
	Heading,
	SectionHead,
	Studio,
	Waiting as WaitingCount,
	Warning,
	Way,
} from "./layout.tsx";

const DEFECT_TEXT = {
	hands: "defectHands",
	wrong_object: "defectObject",
	too_small: "defectSmall",
	text: "defectText",
	not_same_character: "defectCharacter",
	unclear: "defectUnclear",
	impossible: "defectImpossible",
} as const satisfies Record<Defect, Text>;
export const defectName = (defect: Defect, language: Language): string => t(language, DEFECT_TEXT[defect]);
/** What became of a picture, with the faults it is for, if any. */
export const withFaults = (outcome: Text, defects: readonly Defect[], language: Language): string => {
	const faults = defects.map((defect) => defectName(defect, language).toLowerCase()).join(", ");
	const said = t(language, outcome);
	return faults === "" ? said : t(language, "outcomeFor", { outcome: said, faults });
};

const QUESTION_TEXT = {
	character_is_main_subject: "checkSubject",
	matches_reference: "checkReference",
	action_readable: "checkReadable",
	needed_objects_only: "checkObjects",
	two_arms_two_hands: "checkHands",
	plausible: "checkPlausible",
	no_text: "checkText",
	fully_dressed: "checkDressed",
} as const satisfies Record<Question, Text>;

/** A drawing of an idea, with its picture. */
export type Shot = Candidate & { shown: Shown | undefined };

/** One idea, with the pictures of its drawings. */
export type Idea = Slot<Shot>;

/** A batch with what the page shows of it. */
export type BatchView = {
	batch: Batch;
	candidates: readonly Shot[];
	/** What a person asked for, with the names of the family in it. */
	asked: string | undefined;
	/** The picture an edit started from. */
	before: Shown | undefined;
};

export type ReviewView = {
	concept: Concept;
	card: Card | undefined;
	batches: readonly BatchView[];
	/** How many pictures another try brings: one is the same scene again. */
	more: number;
	hasPhoto: boolean;
	canDraw: boolean;
	/** Whether pictures of it wait for a person: the page then belongs to those to decide on, or else to its card. */
	waiting: boolean;
	/** The daily limit, which a paused batch may name. */
	limit: number;
	/** What each part of the page was drawn from, by its id: a poll brings only what changed since. */
	versions: ReadonlyMap<string, string>;
};

/** What the reviewer found wrong, or that it could not look. Nothing when it found nothing: it misses some. */
export function Flags({ candidate, language }: { candidate: Candidate; language: Language }) {
	const { checks, problem } = candidate;
	if (checks === undefined) {
		return <p class="text-sm text-muted-foreground">{t(language, problem ?? "notChecked")}</p>;
	}
	const flags = failed(checks);
	return flags.length === 0 ? null : (
		<ul class="grid gap-1 text-sm">
			{flags.map((flag) => (
				<li>
					<span class="font-medium text-attention">{t(language, QUESTION_TEXT[flag])}</span> {checks[flag].reason}
				</li>
			))}
		</ul>
	);
}

/** Asks before the picture a child knows changes, with both pictures. */
function ReplaceDialog({ id, card, shown, language }: { id: number; card: Card; shown: Shown; language: Language }) {
	return (
		<Dialog
			id={`replace-${id}`}
			title={t(language, "replaceTitle", { label: card.label })}
			text={t(language, "replaceHint")}
		>
			<div class="grid grid-cols-2 gap-3 text-center text-sm text-muted-foreground">
				<figure class="grid gap-1.5">
					<PictureView shown={card} label={card.label} from="/studio" class="aspect-square w-full rounded-lg" />
					<figcaption>{t(language, "today")}</figcaption>
				</figure>
				<figure class="grid gap-1.5" data-cropped={`approve-${id}`}>
					<PictureView shown={shown} label={card.label} from="/studio" class="aspect-square w-full rounded-lg" />
					<figcaption>{t(language, "next")}</figcaption>
				</figure>
			</div>
			<footer>
				<button class="btn" data-variant="outline" type="button" data-close>
					{t(language, "keepCard")}
				</button>
				<button class="btn" type="submit" form={`approve-${id}`}>
					{t(language, "replaceCard")}
				</button>
			</footer>
		</Dialog>
	);
}

/** Adds a picture to the bank, cropped as it is shown, or has the person confirm that it takes the place of another. */
function Approve({
	shot: { id },
	shown,
	card,
	main,
	list = false,
	language,
}: {
	shot: Shot;
	shown: Shown;
	card: Card | undefined;
	/** The button that counts most beside the picture, which the keyboard presses too. */
	main: boolean;
	/** From the list of all that waits, which then goes on. */
	list?: boolean;
	language: Language;
}) {
	const form = `approve-${id}`;
	return (
		<>
			<form id={form} class="contents" hx-post={`/studio/candidates/${id}/approve`} hx-disabled-elt="find button">
				{card !== undefined && <input type="hidden" name="replace" value="1" />}
				{list && <input type="hidden" name="list" value="1" />}
				<CropInputs />
				<button
					class={main ? "btn w-full" : "btn"}
					type={card === undefined ? "submit" : "button"}
					data-open={card === undefined ? undefined : `replace-${id}`}
					data-key={main ? "a" : undefined}
				>
					{!list && <Icon name="check" />}
					{t(language, card === undefined ? "addToBank" : "replaceCard")}
				</button>
			</form>
			{card !== undefined && <ReplaceDialog id={id} card={card} shown={shown} language={language} />}
		</>
	);
}

/** Changes one thing in a picture: said in the person's words, or ticked among the faults that come often. */
export function EditDialog({
	id,
	path,
	shown,
	flagged,
	target,
	language,
}: {
	id: string;
	path: string;
	shown: Shown;
	/** The faults to tick, those the reviewer found ticked already. None can be when nobody looked for them. */
	flagged?: readonly Defect[];
	/** Where the page shows what comes of it. Without one, another page does. */
	target?: string;
	language: Language;
}) {
	return (
		<Dialog id={id} title={t(language, "editTitle")} text={t(language, "editHint")} class="sm:max-w-xl">
			<form
				class="grid gap-4"
				hx-post={path}
				hx-target={target}
				hx-swap={target === undefined ? undefined : "outerHTML show:window:top"}
				hx-disabled-elt="find button[type=submit]"
			>
				<div class="grid gap-4 sm:grid-cols-[10rem_1fr]">
					<PictureView
						shown={shown}
						label=""
						from="/studio"
						class="aspect-square w-full rounded-lg max-sm:mx-auto max-sm:w-40"
					/>
					<Field id={`${id}-asked`} label={t(language, "editAsked")} example={t(language, "editExample")}>
						<textarea id={`${id}-asked`} class="textarea" name="asked" rows={3} maxlength={ASKED_MAX} autofocus />
					</Field>
				</div>
				{flagged !== undefined && (
					<fieldset class="grid gap-2">
						<legend class="mb-2 text-sm font-medium">{t(language, "editFaults")}</legend>
						<div class="flex flex-wrap gap-2">
							{DEFECTS.map((defect) => (
								<label class="chip">
									<input
										class="sr-only"
										type="checkbox"
										name="defect"
										value={defect}
										checked={flagged.includes(defect)}
									/>
									{defectName(defect, language)}
								</label>
							))}
						</div>
					</fieldset>
				)}
				<footer>
					<button class="btn" data-variant="outline" type="button" data-close>
						{t(language, "cancel")}
					</button>
					<button class="btn" type="submit">
						<Icon name="retouch" />
						{t(language, "editDo")}
					</button>
				</footer>
			</form>
		</Dialog>
	);
}

/** Who may be with the child, as choices all in sight. `none` is when nobody was chosen in particular. */
export function WhoChips({ who: role, family, language }: { who: Role; family: Family; language: Language }) {
	const people = family[`${role}s`];
	return people.length === 0 ? null : (
		<Choice
			name={role}
			label={t(language, `${role}With`)}
			hint={t(language, `${role}Auto`)}
			options={[
				{ value: "", label: t(language, "whoAuto") },
				...people.map(({ id, name }) => ({ value: String(id), label: name })),
			]}
			chosen=""
		/>
	);
}

/** Draws the picture a person has in mind, from their own words. */
export function WishDialog({
	conceptId,
	family,
	target,
	language,
}: {
	conceptId: number;
	family: Family;
	target?: string;
	language: Language;
}) {
	return (
		<Dialog id="wish" title={t(language, "wishTitle")} text={t(language, "wishHint")} class="sm:max-w-xl">
			<form
				class="grid gap-5"
				hx-post={`/studio/concepts/${conceptId}/imagine`}
				hx-target={target}
				hx-swap={target === undefined ? undefined : "outerHTML show:window:top"}
				hx-disabled-elt="find button[type=submit]"
				data-closes
			>
				<Field id="wish-text" label={t(language, "wish")}>
					<textarea
						id="wish-text"
						class="textarea"
						name="wish"
						rows={4}
						maxlength={ASKED_MAX}
						placeholder={t(language, "wishExample")}
						required
						autofocus
					/>
				</Field>
				<WhoChips who="adult" family={family} language={language} />
				<WhoChips who="sibling" family={family} language={language} />
				<footer>
					<button class="btn" data-variant="outline" type="button" data-close>
						{t(language, "cancel")}
					</button>
					<button class="btn" type="submit">
						{t(language, "wishDo")}
					</button>
				</footer>
			</form>
		</Dialog>
	);
}

const STEPS = ["writing", "drawing", "checking"] as const;
const STEP_TEXT = {
	writing: "stepWriting",
	drawing: "stepDrawing",
	checking: "stepChecking",
	redrawing: "stepRedrawing",
	stopped: "stepStopped",
} as const satisfies Record<Exclude<Slot["step"], "done">, Text>;

/** How far an idea is: imagined, drawn, checked. */
function Progress({ step, language }: { step: Exclude<Slot["step"], "done">; language: Language }) {
	const at = STEPS.indexOf(step === "redrawing" || step === "stopped" ? "drawing" : step);
	return (
		<div class="steps" role="status" data-stopped={step === "stopped" ? "true" : undefined}>
			<p>
				{step !== "stopped" && <span class="spinner" />}
				{t(language, STEP_TEXT[step])}
			</p>
			<ol aria-hidden="true">
				{STEPS.map((_, index) => (
					<li data-done={index < at ? "true" : undefined} data-now={index === at ? "true" : undefined} />
				))}
			</ol>
		</div>
	);
}

/** What a tile has in the place of a picture that is not there: that it is on its way, or why it will not come. */
export function NoPicture({
	candidate,
	step = candidate === undefined || candidate.state === "waiting" ? "drawing" : "done",
	language,
}: {
	candidate: Candidate | undefined;
	step?: Slot["step"];
	language: Language;
}) {
	if (step !== "done") {
		return (
			<div class="awaited" data-step={step}>
				<Icon name={step === "writing" ? "ideas" : "retouch"} class="size-10" />
				<Progress step={step} language={language} />
			</div>
		);
	}
	return (
		<div class="grid aspect-square place-content-center justify-items-center gap-4 p-4 text-center text-sm text-muted-foreground">
			<Icon name="alert" class="size-8 text-attention" />
			<p>{t(language, candidate?.problem ?? "error")}</p>
		</div>
	);
}

/** Why a batch stopped, with the way to go on. `limit` is the daily one, which it may name. */
export function Paused({
	batch,
	limit,
	target,
	language,
}: {
	batch: Batch;
	limit: number;
	target?: string;
	language: Language;
}) {
	return batch.state === "paused" ? (
		<Warning>
			<p>{t(language, batch.problem ?? "error", { limit })}</p>
			<div class="flex flex-wrap gap-2">
				<button
					class="btn"
					data-size="sm"
					type="button"
					hx-post={`/studio/batches/${batch.id}/continue`}
					hx-target={target}
					hx-swap={target === undefined ? undefined : "outerHTML"}
					hx-disabled-elt="this"
				>
					{t(language, "goOn")}
				</button>
				{batch.problem === "limitReached" && (
					<a class="btn" data-variant="outline" data-size="sm" href="/studio/settings">
						{t(language, "settings")}
					</a>
				)}
			</div>
		</Warning>
	) : null;
}

/** What an abstract word gets instead of pictures: a sign to make, a picture to bring, or the drawing all the same. */
function Suggestion({
	batch,
	view: { concept, canDraw },
	language,
}: {
	batch: Batch;
	view: Pick<ReviewView, "concept" | "canDraw">;
	language: Language;
}) {
	return (
		<div class="advice max-w-2xl">
			<p>{t(language, SUGGESTION)}</p>
			<div class="flex flex-wrap gap-2">
				<a class="btn" href={`/studio/upload?label=${encodeURIComponent(concept.label)}`}>
					{t(language, "uploadOpen")}
				</a>
				{canDraw && (
					<button
						class="btn"
						data-variant="outline"
						type="button"
						hx-post={`/studio/batches/${batch.id}/continue`}
						hx-target="#batches"
						hx-swap="outerHTML"
						hx-disabled-elt="this"
					>
						{t(language, "drawAnyway")}
					</button>
				)}
			</div>
		</div>
	);
}

/** A picture a person rejected: it stays in its place, and the click that did it can be taken back. */
function Rejected({ shot: { id, reason }, language }: { shot: Shot; language: Language }) {
	return (
		<div class="grid gap-3 text-sm">
			<div class="flex items-center justify-between gap-2">
				<p class="font-medium">{withFaults("rejected", reason === null ? [] : [reason], language)}</p>
				<button
					class="btn"
					data-variant="outline"
					data-size="sm"
					type="button"
					hx-post={`/studio/candidates/${id}/reconsider`}
					hx-target="closest .slot"
					hx-swap="outerHTML"
				>
					<Icon name="undo" />
					{t(language, "undo")}
				</button>
			</div>
			{reason === null && (
				<div class="grid gap-2">
					<p class="text-muted-foreground">{t(language, "rejectWhy")}</p>
					<div class="flex flex-wrap gap-1.5">
						{DEFECTS.map((defect) => (
							<button
								class="chip chip-sm"
								type="button"
								hx-post={`/studio/candidates/${id}/reject`}
								hx-vals={JSON.stringify({ reason: defect })}
								hx-target="closest .slot"
								hx-swap="outerHTML"
							>
								{defectName(defect, language)}
							</button>
						))}
					</div>
				</div>
			)}
		</div>
	);
}

/** What the reviewer had drawn once more: a person may still prefer it. */
function FirstTry({
	shot,
	label,
	card,
	language,
}: {
	shot: Shot;
	label: string;
	card: Card | undefined;
	language: Language;
}) {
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
					<PictureView shown={shown} label={label} from="/studio" class="aspect-square w-full rounded-lg" />
					<Flags candidate={shot} language={language} />
				</div>
				<footer>
					<button class="btn" data-variant="outline" type="button" data-close>
						{t(language, "close")}
					</button>
					<Approve shot={shot} shown={shown} card={card} main={false} language={language} />
				</footer>
			</Dialog>
		</>
	);
}

/** One idea in its place, whatever it is at. `oob` puts it there by itself, in a page that is already open. */
export function SlotView({
	slot,
	view,
	oob = false,
	language,
}: {
	slot: Idea;
	view: Pick<ReviewView, "concept" | "card" | "canDraw">;
	oob?: boolean;
	language: Language;
}) {
	const { id, shot, earlier, step } = slot;
	const { concept, card, canDraw } = view;
	const busy = isBusy(slot);
	const about = {
		id,
		class: "slot",
		"data-step": step,
		"hx-swap-oob": oob ? "true" : undefined,
		"aria-busy": busy ? "true" : undefined,
	} as const;
	// While the next drawing is on its way, the last one is still there to see.
	const front = shot?.shown === undefined && step === "redrawing" ? earlier[0] : shot;
	if (front?.shown === undefined) {
		return (
			<article {...about}>
				<div class="tile">
					<NoPicture candidate={shot} step={step} language={language} />
				</div>
			</article>
		);
	}
	const { shown, decision } = front;
	const canDecide = step === "done" && front.state === "ready" && decision === null;
	const form = `approve-${front.id}`;
	return (
		<article
			{...about}
			tabindex={0}
			data-candidate={front.id}
			data-decision={decision ?? undefined}
			aria-label={t(language, "candidate", { id: front.id })}
		>
			<div class="tile relative">
				<div data-cropped={form}>
					<PictureView shown={shown} label={concept.label} from="/studio" />
				</div>
				{canDecide && <CropButton dialog={`crop-${front.id}`} language={language} />}
				{step !== "done" && <Progress step={step} language={language} />}
			</div>
			{decision === "approved" && (
				<p class="flex items-center gap-1.5 font-medium text-success">
					<Icon name="done" />
					{t(language, "inBank")}
				</p>
			)}
			{decision === "rejected" && <Rejected shot={front} language={language} />}
			{decision !== "rejected" && step !== "checking" && <Flags candidate={front} language={language} />}
			{canDecide && (
				<div class="grid gap-2">
					<Approve shot={front} shown={shown} card={card} main language={language} />
					<div class="grid grid-cols-2 gap-2">
						{canDraw && (
							<button class="btn" data-variant="outline" type="button" data-open={`edit-${front.id}`} data-key="m">
								<Icon name="retouch" />
								{t(language, "edit")}
							</button>
						)}
						<button
							class="btn"
							data-variant="outline"
							type="button"
							hx-post={`/studio/candidates/${front.id}/reject`}
							hx-target="closest .slot"
							hx-swap="outerHTML"
							hx-disabled-elt="this"
							data-key="r"
						>
							<Icon name="close" />
							{t(language, "reject")}
						</button>
					</div>
					<EditDialog
						id={`edit-${front.id}`}
						path={`/studio/candidates/${front.id}/fix`}
						shown={shown}
						flagged={defectsOf(front.checks)}
						target="#batches"
						language={language}
					/>
					<CropDialog id={`crop-${front.id}`} shown={shown} form={form} language={language} />
				</div>
			)}
			{step === "done" &&
				decision !== "approved" &&
				earlier.map((one) => <FirstTry shot={one} label={concept.label} card={card} language={language} />)}
		</article>
	);
}

/** What a batch was asked for, in a few words. */
function batchName({ batch, asked }: BatchView, language: Language): string {
	if (isEdit(batch)) {
		return asked === undefined ? t(language, "batchFixed") : t(language, "batchEdited", { asked });
	}
	if (batch.modelId !== null) {
		return t(language, "batchRestaged");
	}
	if (asked !== undefined) {
		return t(language, "batchWished", { asked });
	}
	return t(language, batch.wanted === 1 ? "batchOne" : "batchIdeas", { count: batch.wanted });
}

/** What a batch is, and why it stopped if it did. */
export function BatchHead({
	view,
	limit,
	oob = false,
	language,
}: {
	view: BatchView;
	limit: number;
	oob?: boolean;
	language: Language;
}) {
	return (
		<div id={`head-${view.batch.id}`} class="grid gap-3" hx-swap-oob={oob ? "true" : undefined}>
			<h2 class="font-semibold">{batchName(view, language)}</h2>
			<Paused batch={view.batch} limit={limit} target="#batches" language={language} />
		</div>
	);
}

/** Asks for what changed in the page while something is being drawn, and rests once nothing is. */
export function Poller({ view, oob = false }: { view: ReviewView; oob?: boolean }) {
	const { batches, concept, versions } = view;
	const running = batches.filter(({ batch }) => batch.state === "running");
	const seen = running
		.flatMap((one) => [`head-${one.batch.id}`, ...slotsOf(one).map(({ id }) => id)])
		.map((id) => `${id}.${versions.get(id)}`);
	const asked = new URLSearchParams({ last: String(batches[0]?.batch.id ?? 0), seen: seen.join(",") });
	return (
		<div
			id="poll"
			hidden
			hx-swap-oob={oob ? "true" : undefined}
			{...(running.length === 0
				? {}
				: {
						"hx-get": `/studio/concepts/${concept.id}/changes?${asked}`,
						"hx-trigger": "every 1500ms",
						"hx-swap": "none",
					})}
		/>
	);
}

export const IDEAS = "grid items-start gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3";

/** Every batch of a concept, the latest first, with what can be asked for when nothing in it will do. */
export function Batches({ view, language, oob = false }: { view: ReviewView; language: Language; oob?: boolean }) {
	const [latest, ...before] = view.batches.map((one) => (
		<section class="grid gap-4">
			{isSuggestion(one.batch) ? (
				<Suggestion batch={one.batch} view={view} language={language} />
			) : (
				<BatchHead view={one} limit={view.limit} language={language} />
			)}
			<div class={IDEAS}>
				{slotsOf(one).map((slot) => (
					<SlotView slot={slot} view={view} language={language} />
				))}
				{one.before !== undefined && (
					<figure class="grid content-start gap-3 opacity-80 max-sm:w-40">
						<div class="tile">
							<PictureView shown={one.before} label={t(language, "before")} from="/studio" />
						</div>
						<figcaption class="text-sm text-muted-foreground">{t(language, "before")}</figcaption>
					</figure>
				)}
			</div>
		</section>
	));
	return (
		<div id="batches" class="grid gap-12" hx-swap-oob={oob ? "true" : undefined}>
			{latest}
			<Actions view={view} language={language} />
			{before}
		</div>
	);
}

/** Asks for other pictures of the same thing. `count` is how many come: one is the same scene again. */
export function MoreWay({
	conceptId,
	count,
	target,
	language,
}: {
	conceptId: number;
	count: number;
	/** Where the page shows them. Without one, another page does. */
	target?: string;
	language: Language;
}) {
	return (
		<Way
			icon="ideas"
			title={t(language, count === 1 ? "drawAgain" : "drawMore", { count })}
			text={t(language, count === 1 ? "drawAgainText" : "drawMoreText")}
			hx-post={`/studio/concepts/${conceptId}/retry`}
			hx-target={target}
			hx-swap={target === undefined ? undefined : "outerHTML show:window:top"}
		/>
	);
}

/** Opens the dialog in which one describes the picture. */
export function WishWay({ language }: { language: Language }) {
	return <Way icon="describe" title={t(language, "wishOpen")} text={t(language, "wishText")} data-open="wish" />;
}

/**
 * What one can ask for when no picture will do. While something is drawn, there is nothing to ask, and while a sign is
 * suggested, whether to draw at all is asked there.
 */
export function Actions({ view, language, oob = false }: { view: ReviewView; language: Language; oob?: boolean }) {
	const { batches, canDraw, concept, more, waiting } = view;
	const [latest] = batches;
	const suggested = latest !== undefined && isSuggestion(latest.batch);
	const shows = canDraw && !batches.some(({ batch }) => batch.state === "running");
	return (
		<section id="actions" class="grid gap-3" hidden={!shows} hx-swap-oob={oob ? "true" : undefined}>
			{shows && (
				<>
					{!suggested && <h2 class="font-semibold">{t(language, waiting ? "noneWill" : "wantAnother")}</h2>}
					<div class="grid max-w-3xl gap-3 sm:grid-cols-2">
						{!suggested && <MoreWay conceptId={concept.id} count={more} target="#batches" language={language} />}
						<WishWay language={language} />
					</div>
				</>
			)}
		</section>
	);
}

/** What goes with any answer that changes the page: what to ask for next, what waits, and what the day has cost. */
export function Around({ frame, view }: { frame: Frame; view: ReviewView }) {
	return (
		<>
			<Poller view={view} oob />
			<WaitingCount count={frame.toReview} oob />
			<Gauge frame={frame} oob />
		</>
	);
}

/** `closest` are the bank's cards a picture could be taken for, and `next` what waits after this one. */
export function ReviewPage({
	frame,
	view,
	closest,
	family,
	added,
	next,
}: {
	frame: Frame;
	view: ReviewView;
	closest: readonly Card[];
	family: Family;
	/** A picture was just added to the bank. */
	added: boolean;
	next: { id: number; label: string } | undefined;
}) {
	const { language } = frame;
	const { concept, card, hasPhoto, waiting } = view;
	const toCard = card !== undefined && !waiting && !added;
	const back = toCard
		? { href: `/studio/cards/${card.id}`, label: t(language, "cardOf", { label: card.label }) }
		: { href: "/studio/review", label: t(language, "review") };
	return (
		<Studio frame={frame} title={concept.label} at={toCard ? "/studio" : "/studio/review"}>
			<Heading title={concept.label} text={t(language, "reviewText")} back={back} />
			<Poller view={view} />
			<div class="grid gap-10">
				{added && card !== undefined && (
					<div class="advice" data-tone="good" role="status">
						<div class="flex flex-wrap items-center justify-between gap-3">
							<p class="flex items-center gap-2 font-medium">
								<Icon name="done" class="size-5" />
								{t(language, "addedToBank", { label: card.label })}
							</p>
							<div class="flex flex-wrap gap-2">
								<a class="btn" data-variant="outline" data-size="sm" href={`/studio/cards/${card.id}`}>
									{t(language, "cardSee")}
								</a>
								<a class="btn" data-size="sm" href={next === undefined ? "/studio/new" : `/studio/concepts/${next.id}`}>
									{next === undefined ? t(language, "newPicture") : t(language, "nextToReview", { label: next.label })}
									<Icon name="next" />
								</a>
							</div>
						</div>
					</div>
				)}
				{!added && card !== undefined && (
					<div class="advice">
						<div class="flex items-center gap-4">
							<PictureView shown={card} label={card.label} from="/studio" class="size-20 shrink-0 rounded-lg" />
							<p>{t(language, "cardStays")}</p>
						</div>
					</div>
				)}
				<Batches view={view} language={language} />
				<p class="hidden text-sm text-muted-foreground pointer-fine:block">{t(language, "reviewKeys")}</p>
				{hasPhoto && (
					<div class="flex flex-wrap items-center gap-3 text-sm">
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
					<section class="grid gap-3">
						<SectionHead title={t(language, "closest")} text={t(language, "closestWhy")} small />
						<div class="grid grid-cols-3 gap-3 sm:grid-cols-[repeat(auto-fill,8rem)]">
							{closest.map((one) => (
								<CardTile card={one} />
							))}
						</div>
					</section>
				)}
			</div>
			<WishDialog conceptId={concept.id} family={family} target="#batches" language={language} />
			<Credits cards={[...(card === undefined ? [] : [card]), ...closest]} />
		</Studio>
	);
}

/** A concept that waits for a person, with its pictures. */
export type Waiting = {
	id: number;
	label: string;
	card: Card | undefined;
	/** The ideas of its last batches that nobody decided on, whatever they are at. */
	slots: readonly Idea[];
};

function WaitingTile({ one, language }: { one: Waiting; language: Language }) {
	const { id, label, card, slots } = one;
	const href = `/studio/concepts/${id}`;
	const pictures = slots.flatMap(
		({ shot, earlier, step }) => shot?.shown ?? (step === "redrawing" ? earlier[0]?.shown : undefined) ?? [],
	);
	const busy = slots.find(isBusy);
	const [only] = slots;
	// One picture in which nothing was found wrong is decided on from here.
	const sound =
		slots.length === 1 && only?.step === "done" && only.shot?.state === "ready" && !isFaulty(only.shot.checks)
			? only.shot
			: undefined;
	return (
		<article class="tile grid grid-cols-1 content-start gap-2">
			<a class="block rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring" href={href}>
				{pictures.length === 0 ? (
					<div class="awaited" data-step={busy?.step ?? "stopped"}>
						<Icon name={busy === undefined ? "alert" : "retouch"} class="size-9" />
						{busy === undefined ? (
							<p class="px-4 text-center text-sm">{t(language, slots[0]?.shot?.problem ?? "noPicture")}</p>
						) : (
							<Progress step={busy.step} language={language} />
						)}
					</div>
				) : (
					<div class="relative">
						<div class={pictures.length === 1 ? "" : "grid aspect-square grid-cols-2 gap-1"}>
							{pictures.slice(0, 4).map((shown) => (
								<PictureView shown={shown} label={label} from="/studio" />
							))}
						</div>
						{busy !== undefined && <Progress step={busy.step} language={language} />}
					</div>
				)}
				<span class="tile-word">{label}</span>
			</a>
			{sound?.shown !== undefined && (
				<Approve shot={sound} shown={sound.shown} card={card} main list language={language} />
			)}
			{sound === undefined && busy === undefined && pictures.length > 0 && (
				<a class="btn w-full" data-variant="outline" href={href}>
					{t(language, pictures.length === 1 ? "lookAt" : "chooseOne", { count: pictures.length })}
				</a>
			)}
		</article>
	);
}

/** All that waits, which asks for itself again while something is being drawn. */
export function WaitingList({
	concepts,
	version,
	language,
}: {
	concepts: readonly Waiting[];
	version: string;
	language: Language;
}) {
	const running = concepts.some(({ slots }) => slots.some(isBusy));
	return (
		<div
			id="waiting"
			hx-target="this"
			hx-swap="outerHTML"
			hx-get={running ? `/studio/review/list?seen=${version}` : undefined}
			hx-trigger={running ? "every 2s" : undefined}
		>
			{concepts.length === 0 ? (
				<Empty title={t(language, "toReviewNothing")} text={t(language, "toReviewWhat")}>
					<a class="btn" href="/studio/new">
						{t(language, "newPicture")}
					</a>
				</Empty>
			) : (
				<div class="grid grid-cols-2 items-start gap-4 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]">
					{concepts.map((one) => (
						<WaitingTile one={one} language={language} />
					))}
				</div>
			)}
		</div>
	);
}

export function ToReviewPage({
	frame,
	concepts,
	version,
}: {
	frame: Frame;
	concepts: readonly Waiting[];
	version: string;
}) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={t(language, "review")} at="/studio/review">
			<Heading title={t(language, "review")} text={concepts.length === 0 ? undefined : t(language, "toReviewText")} />
			<WaitingList concepts={concepts} version={version} language={language} />
		</Studio>
	);
}
