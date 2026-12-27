import type { Child } from "hono/jsx";
import type { Card, Concept } from "../../bank/bank.ts";
import { type Batch, type Candidate, isSuggestion, type SceneRow, SUGGESTION } from "../../generate/batches.ts";
import { DEFECTS, type Defect, defectsOf, failed, type Question } from "../../generate/checks.ts";
import { type Text, t } from "../../i18n.ts";
import { relativeIn, SCENE_MAX } from "../../recipe/prompt.ts";
import { type Character, ROLES } from "../../recipe/recipes.ts";
import { dollars, type Language } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView, type Shown } from "../picture.tsx";
import { CardTile, Credits, CropButton, Empty, GRID } from "./bank.tsx";
import { Check, CropFields, Field, Fold, type Frame, Heading, Studio, Warning } from "./layout.tsx";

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

/** A scene, and its words for the person who may change it. */
type ShownScene = SceneRow & { words: string };

/** A batch with what the page shows of it. */
export type BatchView = {
	batch: Batch;
	/** The most its pictures may cost, when none is drawn yet. */
	cost: number;
	candidates: readonly (Candidate & { shown: Shown | undefined; scene: ShownScene | undefined })[];
};

export type ReviewView = {
	concept: Concept;
	card: Card | undefined;
	batches: readonly BatchView[];
	/** Whether there is a scene to draw from yet, and whether another try brings ideas it has not had. */
	hasScene: boolean;
	otherIdeas: boolean;
	hasPhoto: boolean;
	canDraw: boolean;
	/** Who may be with the child, in a changed scene. */
	family: Pick<Character, "adults" | "siblings">;
	/** The most another try may cost, and one picture from a changed scene. */
	cost: number;
	oneCost: number;
	fixCost: number;
	/** The daily limit, which a paused batch may name. */
	limit: number;
	/** What the page was drawn from: a poll that finds the same changes nothing. */
	version: string;
};

/** What the reviewer found wrong, or that it could not look. Nothing when it found nothing: it misses some. */
export function Flags({ candidate, language }: { candidate: Candidate; language: Language }) {
	const { checks, problem, state } = candidate;
	if (checks === undefined) {
		const waiting = state === "drawn" ? "checking" : "notChecked";
		return <p class="text-sm text-muted-foreground">{t(language, problem ?? waiting)}</p>;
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

/** Asks before the picture a child knows changes, with that picture. */
function ReplaceDialog({ id, card, language }: { id: number; card: Card; language: Language }) {
	const dialog = `replace-${id}`;
	return (
		<dialog id={dialog} class="dialog" aria-labelledby={`${dialog}-title`}>
			<div>
				<header>
					<h2 id={`${dialog}-title`}>{t(language, "replaceTitle", { label: card.label })}</h2>
					<p>{t(language, "replaceHint")}</p>
				</header>
				<PictureView shown={card} label={card.label} from="/studio" class="mx-auto size-48" />
				<footer>
					<button class="btn" data-variant="outline" type="button" data-close>
						{t(language, "keepCard")}
					</button>
					<button class="btn" type="submit" form={`approve-${id}`}>
						{t(language, "replaceCard")}
					</button>
				</footer>
			</div>
		</dialog>
	);
}

/** Rejects in two clicks, the second one saying why. */
function Reject({ id, language }: { id: number; language: Language }) {
	const menu = `reject-${id}`;
	return (
		<div id={menu} class="dropdown-menu">
			<button
				id={`${menu}-trigger`}
				class="btn w-full"
				data-variant="outline"
				data-size="sm"
				type="button"
				aria-haspopup="menu"
				aria-controls={`${menu}-menu`}
				aria-expanded="false"
				data-key="r"
			>
				{t(language, "reject")}
			</button>
			<div data-popover data-align="end" aria-hidden="true">
				<div role="menu" id={`${menu}-menu`} aria-labelledby={`${menu}-trigger`}>
					{[...DEFECTS, undefined].map((defect, index) => (
						<button
							role="menuitem"
							type="button"
							hx-post={`/studio/candidates/${id}/reject`}
							hx-vals={JSON.stringify({ reason: defect ?? "" })}
						>
							{defect === undefined ? t(language, "otherReason") : defectName(defect, language)}
							<span data-shortcut aria-hidden="true">
								{index + 1}
							</span>
						</button>
					))}
				</div>
			</div>
		</div>
	);
}

/** One more picture, from this one, with what is ticked put right. */
function Fix({ candidate, cost, language }: { candidate: Candidate; cost: number; language: Language }) {
	const { id, checks } = candidate;
	const flagged = defectsOf(checks);
	return (
		<div id={`fix-${id}`} class="popover">
			<button
				class="btn w-full"
				data-variant="outline"
				data-size="sm"
				type="button"
				aria-haspopup="dialog"
				aria-expanded="false"
				aria-controls={`fix-${id}-form`}
				data-key="f"
			>
				{t(language, "fix")}
			</button>
			<div id={`fix-${id}-form`} data-popover aria-hidden="true">
				<form class="grid gap-3" hx-post={`/studio/candidates/${id}/fix`} hx-disabled-elt="find button[type=submit]">
					{DEFECTS.map((defect) => (
						<Check name="defect" value={defect} checked={flagged.includes(defect)}>
							{defectName(defect, language)}
						</Check>
					))}
					<button class="btn mt-1" data-size="sm" type="submit">
						{t(language, "fixDo", { cost: dollars(cost, language) })}
					</button>
				</form>
			</div>
		</div>
	);
}

/** What a person can do with a candidate, beside how it looks as a card: add it, have it fixed, or reject it. */
function Decide({
	candidate,
	shown,
	view,
	language,
}: {
	candidate: Candidate;
	shown: Shown;
	view: ReviewView;
	language: Language;
}) {
	const { id } = candidate;
	const { card, canDraw, fixCost } = view;
	const picture = `candidate-${id}`;
	return (
		<>
			<form id={`approve-${id}`} class="contents" hx-post={`/studio/candidates/${id}/approve`}>
				{card !== undefined && <input type="hidden" name="replace" value="1" />}
				<div id={`crop-${id}`} hidden>
					<CropFields target={picture} shown={shown} language={language} />
				</div>
			</form>
			<div class="mt-auto flex gap-3">
				<div class="shrink-0" data-crop-too={picture}>
					<PictureView
						shown={shown}
						label={t(language, "cardSize")}
						from="/studio"
						class="size-[4.5rem] rounded-lg bg-card"
					/>
				</div>
				<div class="grid flex-1 grid-cols-2 gap-2">
					<button
						class="btn col-span-2"
						data-variant="outline"
						data-size="sm"
						type={card === undefined ? "submit" : "button"}
						form={card === undefined ? `approve-${id}` : undefined}
						data-open={card === undefined ? undefined : `replace-${id}`}
						data-key="a"
					>
						{t(language, card === undefined ? "addToBank" : "replaceCard")}
					</button>
					{canDraw && <Fix candidate={candidate} cost={fixCost} language={language} />}
					<Reject id={id} language={language} />
				</div>
			</div>
			{card !== undefined && <ReplaceDialog id={id} card={card} language={language} />}
		</>
	);
}

/** Opens the panel that changes a picture's scene, with that scene in it. */
function EditScene({ scene, icon, language }: { scene: ShownScene; icon?: boolean; language: Language }) {
	const label = t(language, "sceneEdit");
	const told = {
		"data-scene": scene.words,
		"data-character": scene.withCharacter ? "1" : "0",
		...Object.fromEntries(ROLES.map((role) => [`data-${role}`, relativeIn(role, scene.text) ?? ""])),
	};
	return icon === true ? (
		<button
			class="btn absolute end-12 top-2"
			data-variant="ghost"
			data-size="icon-sm"
			type="button"
			aria-label={label}
			data-tooltip={label}
			data-side="bottom"
			data-align="end"
			{...told}
		>
			<Icon name="edit" />
		</button>
	) : (
		<button class="btn" data-variant="outline" data-size="sm" type="button" {...told}>
			{label}
		</button>
	);
}

/** The place of a picture that is not there: still being drawn, or why it will not come, and what to do about it. */
export function NoPicture({
	candidate: { state, problem },
	language,
	children,
}: {
	candidate: Candidate;
	language: Language;
	children?: Child;
}) {
	return state === "waiting" ? (
		<div class="skeleton aspect-square rounded-xl bg-card" role="img" aria-label={t(language, "drawing")} />
	) : (
		<div class="tile grid aspect-square place-content-center justify-items-center gap-4 p-6 text-center text-sm text-muted-foreground">
			<p>{t(language, problem ?? "error")}</p>
			{children}
		</div>
	);
}

/** Why a batch stopped, with the way to go on. `limit` is the daily one, which it may name. */
export function Paused({ batch, limit, language }: { batch: Batch; limit: number; language: Language }) {
	return batch.state === "paused" ? (
		<Warning>
			<p>{t(language, batch.problem ?? "error", { limit })}</p>
			<button class="btn" data-size="sm" type="button" hx-post={`/studio/batches/${batch.id}/continue`}>
				{t(language, "goOn")}
			</button>
		</Warning>
	) : null;
}

/** What an abstract word gets instead of pictures: a sign to make, a picture to bring, or the drawing all the same. */
function Suggestion({
	batch: { batch, cost },
	view,
	language,
}: {
	batch: BatchView;
	view: ReviewView;
	language: Language;
}) {
	return (
		<div class="grid max-w-xl gap-4">
			<p>{t(language, SUGGESTION)}</p>
			<div class="flex flex-wrap gap-3">
				<a class="btn" href={`/studio/upload?label=${encodeURIComponent(view.concept.label)}`}>
					{t(language, "uploadOpen")}
				</a>
				{view.canDraw && (
					<button
						class="btn"
						data-variant="outline"
						type="button"
						hx-post={`/studio/batches/${batch.id}/continue`}
						hx-disabled-elt="this"
					>
						{t(language, "drawAnyway", { cost: dollars(cost, language) })}
					</button>
				)}
			</div>
		</div>
	);
}

function CandidateView({
	candidate,
	view,
	language,
}: {
	candidate: BatchView["candidates"][number];
	view: ReviewView;
	language: Language;
}) {
	const { id, state, shown, decision, reason, scene } = candidate;
	if (shown === undefined) {
		return (
			<NoPicture candidate={candidate} language={language}>
				{view.canDraw && scene !== undefined && <EditScene scene={scene} language={language} />}
			</NoPicture>
		);
	}
	const canDecide = decision !== "approved" && state === "ready";
	return (
		<article
			class="candidate"
			tabindex={0}
			data-candidate={id}
			data-decision={decision ?? undefined}
			aria-label={t(language, "candidate", { id })}
		>
			<div class="tile relative">
				<div id={`candidate-${id}`}>
					<PictureView shown={shown} label={view.concept.label} from="/studio" />
				</div>
				{view.canDraw && scene !== undefined && <EditScene scene={scene} icon language={language} />}
				{canDecide && <CropButton panel={`crop-${id}`} language={language} />}
			</div>
			{decision === "approved" && <p class="text-sm font-medium text-success">{t(language, "inBank")}</p>}
			{decision === "rejected" && (
				<p class="text-sm text-muted-foreground">
					{reason === null
						? t(language, "rejected")
						: t(language, "rejectedFor", { reason: defectName(reason, language) })}
				</p>
			)}
			<Flags candidate={candidate} language={language} />
			{canDecide && <Decide candidate={candidate} shown={shown} view={view} language={language} />}
		</article>
	);
}

/** The picture a fix started from, beside what came of it. */
function Before({ batch, view, language }: { batch: Batch; view: ReviewView; language: Language }) {
	const before = view.batches
		.flatMap(({ candidates }) => candidates)
		.find((candidate) => candidate.id === batch.parentId)?.shown;
	if (before === undefined) {
		return null;
	}
	return (
		<figure class="grid content-start gap-3">
			<div class="tile">
				<PictureView shown={before} label={t(language, "fixedFrom")} from="/studio" />
			</div>
			<figcaption class="text-sm text-muted-foreground">{t(language, "fixedFrom")}</figcaption>
		</figure>
	);
}

const IDEAS = "grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3";

/** Every batch of a concept, the latest first. It asks for itself again while one runs. */
export function Batches({ view, language }: { view: ReviewView; language: Language }) {
	const { batches, concept, version } = view;
	const running = batches.some(({ batch }) => batch.state === "running");
	return (
		<div
			id="batches"
			class="grid gap-12"
			hx-get={running ? `/studio/concepts/${concept.id}/batches?seen=${version}` : undefined}
			hx-trigger={running ? "every 2s" : undefined}
			hx-swap={running ? "outerHTML" : undefined}
		>
			{batches.map((shown, index) => {
				const { batch, candidates } = shown;
				const ideas = candidates.filter(({ replaced }) => !replaced);
				const aside = candidates.filter(({ replaced, shown: picture }) => replaced && picture !== undefined);
				return (
					<section class="grid gap-4" aria-busy={batch.state === "running" ? "true" : undefined}>
						{(batches.length > 1 || batch.state === "running") && (
							<div class="flex flex-wrap items-baseline gap-x-3">
								{batches.length > 1 && (
									<h2 class="font-semibold">{t(language, "batchTitle", { number: batches.length - index })}</h2>
								)}
								{batch.state === "running" && (
									<p class="text-sm text-muted-foreground" role="status">
										{t(language, candidates.some(({ round }) => round === 2) ? "runningAgain" : "running")}
									</p>
								)}
							</div>
						)}
						{isSuggestion(batch) ? (
							<Suggestion batch={shown} view={view} language={language} />
						) : (
							<Paused batch={batch} limit={view.limit} language={language} />
						)}
						<div class={IDEAS}>
							{ideas.map((candidate) => (
								<CandidateView candidate={candidate} view={view} language={language} />
							))}
							<Before batch={batch} view={view} language={language} />
						</div>
						{aside.length > 0 && (
							<Fold title={t(language, "setAside")}>
								<div class={IDEAS}>
									{aside.map((candidate) => (
										<CandidateView candidate={candidate} view={view} language={language} />
									))}
								</div>
							</Fold>
						)}
					</section>
				);
			})}
		</div>
	);
}

/**
 * Asks for another try, unless the last one waits for a person to say whether to draw at all. `oob` puts it in a page
 * that had no scene yet when it was drawn.
 */
export function Again({ view, language, oob }: { view: ReviewView; language: Language; oob?: boolean }) {
	const [latest] = view.batches;
	const suggested = latest !== undefined && isSuggestion(latest.batch);
	return (
		<div id="again" hx-swap-oob={oob === true ? "true" : undefined}>
			{view.canDraw && view.hasScene && !suggested && (
				<button
					class="btn"
					data-variant="outline"
					type="button"
					hx-post={`/studio/concepts/${view.concept.id}/retry`}
					hx-disabled-elt="this"
				>
					{t(language, view.otherIdeas ? "otherIdeas" : "retry", { cost: dollars(view.cost, language) })}
				</button>
			)}
		</div>
	);
}

/** Changes the scene of the picture whose button opened it: that one is drawn, once. */
function SceneSheet({ view, language }: { view: ReviewView; language: Language }) {
	return (
		<dialog id="scene-sheet" class="sheet" data-side="right" aria-labelledby="scene-title">
			<div class="w-[min(28rem,100%)] sm:max-w-none">
				<header>
					<h2 id="scene-title" class="text-lg font-semibold">
						{t(language, "sceneEdit")}
					</h2>
				</header>
				<form
					class="grid content-start gap-4 px-4 pb-6"
					hx-post={`/studio/concepts/${view.concept.id}/scene`}
					hx-disabled-elt="find button[type=submit]"
				>
					<Field id="scene" label={t(language, "scene")} tip={t(language, "sceneEditTip")}>
						<textarea id="scene" class="textarea" name="scene" rows={9} maxlength={SCENE_MAX} />
					</Field>
					{ROLES.filter((role) => view.family[`${role}s`].length > 1).map((role) => (
						<Field id={role} label={t(language, role === "adult" ? "adultInScene" : "siblingWith")}>
							<select id={role} class="select" name={role}>
								<option value="" hidden />
								{view.family[`${role}s`].map(({ id, name }) => (
									<option value={id}>{name}</option>
								))}
							</select>
						</Field>
					))}
					<Check name="withCharacter" checked={false}>
						{t(language, "sceneWithCharacter")}
					</Check>
					<button class="btn w-fit" type="submit">
						{t(language, "sceneDraw", { cost: dollars(view.oneCost, language) })}
					</button>
				</form>
				<button type="button" aria-label={t(language, "close")} data-close>
					<Icon name="close" />
				</button>
			</div>
		</dialog>
	);
}

/** `closest` are the bank's cards a picture could be taken for. */
export function ReviewPage({ frame, view, closest }: { frame: Frame; view: ReviewView; closest: readonly Card[] }) {
	const { language } = frame;
	const { concept, card, hasPhoto } = view;
	const beside = hasPhoto || card !== undefined || closest.length > 0;
	return (
		<Studio frame={frame} title={concept.label} at="/studio/review">
			<Heading
				title={concept.label}
				tip={t(language, "reviewTip")}
				back={{ href: "/studio/review", label: t(language, "review") }}
			>
				<Again view={view} language={language} />
			</Heading>
			<div class="grid gap-12">
				<Batches view={view} language={language} />
				{beside && (
					<aside class="flex flex-wrap items-start gap-x-12 gap-y-8">
						{hasPhoto && (
							<div class="grid gap-2 text-sm">
								<p>{t(language, "photoKept")}</p>
								<button
									class="btn w-fit"
									data-variant="outline"
									data-size="sm"
									type="button"
									hx-post={`/studio/concepts/${concept.id}/forget-photo`}
								>
									{t(language, "photoDelete")}
								</button>
							</div>
						)}
						{card !== undefined && <Beside title={t(language, "cardNow")} cards={[card]} />}
						{closest.length > 0 && <Beside title={t(language, "closest")} cards={closest} />}
					</aside>
				)}
			</div>
			<SceneSheet view={view} language={language} />
			<Credits cards={[...(card === undefined ? [] : [card]), ...closest]} />
		</Studio>
	);
}

/** Cards of the bank to compare with, beside the candidates. */
function Beside({ title, cards }: { title: string; cards: readonly Card[] }) {
	return (
		<section class="grid gap-3">
			<h2 class="font-semibold">{title}</h2>
			<div class="grid grid-cols-3 gap-3 sm:grid-cols-[repeat(auto-fill,8rem)] sm:[grid-auto-flow:column]">
				{cards.map((card) => (
					<CardTile card={card} />
				))}
			</div>
		</section>
	);
}

/** A concept that waits for a person, with the first of its pictures. `stopped`: none came, and none will by itself. */
export type Waiting = { id: number; label: string; pictures: readonly Shown[]; stopped: boolean };

export function ToReviewPage({ frame, concepts }: { frame: Frame; concepts: readonly Waiting[] }) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={t(language, "review")} at="/studio/review">
			{concepts.length === 0 ? (
				<Empty title={t(language, "toReviewNothing")} text={t(language, "toReviewWhat")}>
					<a class="btn" href="/studio/new">
						{t(language, "newPicture")}
					</a>
				</Empty>
			) : (
				<>
					<Heading title={t(language, "review")} />
					<div class={GRID}>
						{concepts.map(({ id, label, pictures, stopped }) => (
							<a class="tile" href={`/studio/concepts/${id}`}>
								{stopped ? (
									<p class="grid aspect-square place-content-center text-center text-sm text-attention">
										{t(language, "noPicture")}
									</p>
								) : (
									<div class="grid aspect-square grid-cols-2 gap-1">
										{Array.from({ length: 4 }, (_, index) => pictures[index]).map((shown) =>
											shown === undefined ? (
												<div class="rounded-md bg-muted" />
											) : (
												<PictureView shown={shown} label={label} from="/studio" />
											),
										)}
									</div>
								)}
								<span class="tile-word">{label}</span>
							</a>
						))}
					</div>
				</>
			)}
		</Studio>
	);
}
