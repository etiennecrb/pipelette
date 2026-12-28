// What several pages say of a picture: how far its drawing is, what was found wrong with it, why there is none, and the
// two dialogs in which one asks for another.

import type { Child } from "hono/jsx";
import type { Batch, Candidate } from "../../generate/batches.ts";
import { DEFECTS, type Defect, failed, type Question } from "../../generate/checks.ts";
import { ASKED_MAX } from "../../generate/harness.ts";
import type { Slot } from "../../generate/slots.ts";
import { type Text, t } from "../../i18n.ts";
import type { Family, Role } from "../../recipe/recipes.ts";
import type { Language } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView, type Shown } from "../picture.tsx";
import { Choice, Dialog, Field, Warning } from "./layout.tsx";
import { SaidField } from "./speak.tsx";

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

/** Changes one thing in a picture: said in the person's words, or ticked among the faults that come often. */
export function EditDialog({
	id,
	path,
	shown,
	flagged,
	speaks,
	language,
}: {
	id: string;
	path: string;
	shown: Shown;
	/** The faults to tick, those the reviewer found ticked already. None can be when nobody looked for them. */
	flagged?: readonly Defect[];
	speaks: boolean;
	language: Language;
}) {
	return (
		<Dialog id={id} title={t(language, "editTitle")} text={t(language, "editHint")} class="sm:max-w-xl">
			<form class="grid gap-4" hx-post={path} hx-disabled-elt="find button[type=submit]">
				<div class="grid gap-4 sm:grid-cols-[10rem_1fr]">
					<PictureView
						shown={shown}
						label=""
						from="/studio"
						class="aspect-square w-full rounded-lg max-sm:mx-auto max-sm:w-40"
					/>
					<Field id={`${id}-asked`} label={t(language, "editAsked")} example={t(language, "editExample")}>
						<SaidField speaks={speaks} language={language}>
							<textarea id={`${id}-asked`} name="asked" rows={2} maxlength={ASKED_MAX} autofocus />
						</SaidField>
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
function WhoChips({ who: role, family, language }: { who: Role; family: Family; language: Language }) {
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

/** Draws the picture a person has in mind of a concept, from their own words. */
export function WishDialog({
	conceptId,
	label,
	family,
	speaks,
	language,
}: {
	conceptId: number;
	label: string;
	family: Family;
	/** Something can write down what one says. */
	speaks: boolean;
	language: Language;
}) {
	return (
		<Dialog id="wish" title={t(language, "wishTitle", { label })} text={t(language, "wishHint")} class="sm:max-w-xl">
			<form
				class="grid gap-5"
				hx-post={`/studio/concepts/${conceptId}/imagine`}
				hx-disabled-elt="find button[type=submit]"
			>
				<Field id="wish-text" label={t(language, "wish")}>
					<SaidField speaks={speaks} language={language}>
						<textarea
							id="wish-text"
							name="wish"
							rows={3}
							maxlength={ASKED_MAX}
							placeholder={t(language, "wishExample")}
							required
							autofocus
						/>
					</SaidField>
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

/** Puts a new picture in the bank. `replace`: in the place of the card's. */
export function Approve({ id, replace, children }: { id: number; replace: boolean; children: Child }) {
	return (
		<form class="contents" hx-post={`/studio/candidates/${id}/approve`} hx-disabled-elt="find button">
			{replace && <input type="hidden" name="replace" value="1" />}
			<button class="btn" type="submit">
				{children}
			</button>
		</form>
	);
}

const STEPS = ["writing", "drawing", "checking"] as const;
/** What is being done for an idea. */
export const STEP_TEXT = {
	writing: "stepWriting",
	drawing: "stepDrawing",
	checking: "stepChecking",
	redrawing: "stepRedrawing",
	stopped: "stepStopped",
} as const satisfies Record<Exclude<Slot["step"], "done">, Text>;

/** How far an idea is: imagined, drawn, checked. */
export function Progress({ step, language }: { step: Exclude<Slot["step"], "done">; language: Language }) {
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
export function Paused({ batch, limit, language }: { batch: Batch; limit: number; language: Language }) {
	return batch.state === "paused" ? (
		<Warning>
			<p>{t(language, batch.problem ?? "error", { limit })}</p>
			<div class="flex flex-wrap gap-2">
				<button
					class="btn"
					data-size="sm"
					type="button"
					hx-post={`/studio/batches/${batch.id}/continue`}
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
