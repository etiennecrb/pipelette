// The first steps, before anything else: who the child is, who the family is, and the first pictures. The studio opens
// once the first two are done.

import type { Child as Node } from "hono/jsx";
import { PROPOSALS } from "../../generate/harness.ts";
import { type Text, t } from "../../i18n.ts";
import type { Child, Relative, Role } from "../../recipe/recipes.ts";
import type { Language } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView, type Shown } from "../picture.tsx";
import { bankAddress } from "./bank.tsx";
import { Bare, CheckedForm, type Frame, Heading, Notice } from "./layout.tsx";
import { ChildFields, PersonFields } from "./people.tsx";
import { type StarterView, Suggestions } from "./starter.tsx";

export const STEPS = ["child", "family", "pictures"] as const;
export type Step = (typeof STEPS)[number];
const STEP_TEXT = { child: "stepChild", family: "family", pictures: "stepPictures" } as const satisfies Record<
	Step,
	Text
>;

/** Where one is, what is done, and what is left. A step that is done may be opened again. */
function Stepper({ at, done, language }: { at: Step | undefined; done: readonly Step[]; language: Language }) {
	return (
		<ol class="stepper" aria-label={t(language, "startSteps")}>
			{STEPS.map((step, index) => {
				const isDone = done.includes(step) && step !== at;
				const mark = <span class="stepper-mark">{isDone ? <Icon name="check" /> : index + 1}</span>;
				return (
					<li aria-current={step === at ? "step" : undefined} data-done={isDone ? "true" : undefined}>
						{isDone && at !== undefined ? (
							<a href={`/studio/start?step=${step}`}>
								{mark}
								{t(language, STEP_TEXT[step])}
							</a>
						) : (
							<span>
								{mark}
								{t(language, STEP_TEXT[step])}
							</span>
						)}
					</li>
				);
			})}
		</ol>
	);
}

function StartPage({
	frame,
	at,
	done,
	title,
	text,
	children,
}: {
	frame: Frame;
	at: Step | undefined;
	done: readonly Step[];
	title: string;
	text?: string;
	children: Node;
}) {
	return (
		<Bare frame={frame} title={title}>
			<Stepper at={at} done={done} language={frame.language} />
			<div class="mt-8">
				<Heading title={title} text={text} />
			</div>
			{children}
		</Bare>
	);
}

type StepProps = { frame: Frame; done: readonly Step[] };

/** The first step: the child who comes with the app, ready at once, or one of the family's own. */
export function StartChild({
	frame,
	done,
	starter,
	pictures,
	portrait,
	canDraw,
}: StepProps & {
	/** The child who comes with the app, and how many pictures come with them. */
	starter: { description: string };
	pictures: number;
	/** The child chosen already, when it is not the starter's. */
	portrait: Shown | undefined;
	canDraw: boolean;
}) {
	const { language } = frame;
	return (
		<StartPage frame={frame} at="child" done={done} title={t(language, "startChildTitle")}>
			<div class="grid gap-4 sm:grid-cols-2">
				<section class="sheet-paper grid content-start gap-4">
					<img class="aspect-square w-full rounded-lg" src="/studio/starter-pictures/reference" alt="" />
					<div class="grid gap-1.5">
						<h2 class="text-lg font-semibold">{t(language, "startReady")}</h2>
						<p class="text-sm">{starter.description}</p>
						<p class="text-sm text-muted-foreground">{t(language, "startReadyText", { count: pictures })}</p>
					</div>
					<button class="btn mt-auto w-full" type="button" hx-post="/studio/start/child" hx-disabled-elt="this">
						{t(language, "startReadyTake")}
					</button>
				</section>
				<section class="sheet-paper grid content-start gap-4">
					{portrait === undefined ? (
						<div class="grid aspect-square place-content-center rounded-lg bg-accent text-primary/60 max-sm:hidden">
							<Icon name="character" class="size-24" />
						</div>
					) : (
						<PictureView shown={portrait} label="" from="/studio" />
					)}
					<div class="grid gap-1.5">
						<h2 class="text-lg font-semibold">{t(language, "startOwn")}</h2>
						<p class="text-sm text-muted-foreground">{t(language, canDraw ? "startOwnText" : "noImages")}</p>
					</div>
					<div class="mt-auto grid gap-2">
						{portrait !== undefined && (
							<a class="btn" href="/studio/start?step=family">
								{t(language, "startOwnKeep")}
							</a>
						)}
						{canDraw && (
							<a class="btn" data-variant="outline" href="/studio/start/child">
								{t(language, "startOwnTake")}
							</a>
						)}
					</div>
				</section>
			</div>
		</StartPage>
	);
}

/** The family's own child, described in words, then drawn. */
export function StartOwnChild({
	frame,
	done,
	child,
	assistant,
	imagesHost,
}: StepProps & { child: Partial<Child>; assistant: boolean; imagesHost: string | undefined }) {
	const { language } = frame;
	return (
		<StartPage frame={frame} at="child" done={done} title={t(language, "startOwnTake")}>
			<CheckedForm
				path="/studio/upload/child"
				class="max-w-2xl gap-8"
				upload
				save={t(language, "childDraw", { count: PROPOSALS })}
				more={
					<a class="btn" data-variant="outline" href="/studio/start?step=child">
						{t(language, "back")}
					</a>
				}
			>
				<input type="hidden" name="new" value="1" />
				<ChildFields child={child} assistant={assistant} imagesHost={imagesHost} language={language} />
			</CheckedForm>
		</StartPage>
	);
}

/** The portraits of the family's own child, of which one is chosen. */
export function StartPortrait({ frame, done, children }: StepProps & { children: Node }) {
	const { language } = frame;
	return (
		<StartPage frame={frame} at="child" done={done} title={t(language, "portraitsTitle")}>
			{children}
		</StartPage>
	);
}

/** Someone of the family in the form of the second step, whom one may leave out. */
function Someone({
	who: role,
	person,
	assistant,
	language,
}: {
	who: Role;
	person?: Relative;
	assistant: boolean;
	language: Language;
}) {
	return (
		<section class="sheet-paper" data-person>
			<div class="flex flex-wrap items-center justify-between gap-3" data-gone hidden>
				<p class="text-muted-foreground">
					{t(language, "personGone")} <span data-gone-name />
				</p>
				<button class="btn" data-variant="outline" data-size="sm" type="button" data-put-back>
					<Icon name="undo" />
					{t(language, "undo")}
				</button>
			</div>
			<div class="relative" data-here>
				<h3 class="sr-only">{t(language, role)}</h3>
				<input type="hidden" name={`${role}Id`} value={person?.id ?? ""} />
				<PersonFields who={role} person={person} many assistant={assistant} language={language} />
				<button
					class="btn absolute -end-2 -top-1.5 text-muted-foreground"
					data-variant="ghost"
					data-size="sm"
					type="button"
					data-remove
				>
					<Icon name="delete" />
					{t(language, "remove")}
				</button>
			</div>
		</section>
	);
}

/** The second step: who is around the child. Two parents are there to keep, to change or to take away. */
export function StartFamily({
	frame,
	done,
	adults,
	siblings,
	assistant,
}: StepProps & { adults: readonly Relative[]; siblings: readonly Relative[]; assistant: boolean }) {
	const { language } = frame;
	const adding = (role: Role, label: Text) => (
		<>
			<button class="btn w-fit" data-variant="outline" type="button" data-add={`${role}-template`}>
				<Icon name="add" />
				{t(language, label)}
			</button>
			<template id={`${role}-template`}>
				<Someone who={role} assistant={assistant} language={language} />
			</template>
		</>
	);
	return (
		<StartPage frame={frame} at="family" done={done} title={t(language, "family")}>
			<CheckedForm
				path="/studio/start/family"
				class="max-w-2xl gap-8"
				save={
					<>
						{t(language, "continue")}
						<Icon name="next" />
					</>
				}
			>
				<div class="grid gap-4">
					<h2 class="text-lg font-semibold">{t(language, "adults")}</h2>
					{adults.map((person) => (
						<Someone who="adult" person={person} assistant={assistant} language={language} />
					))}
					{adding("adult", "adultAdd")}
				</div>
				<div class="grid gap-4">
					<h2 class="text-lg font-semibold">{t(language, "startSiblings")}</h2>
					{siblings.map((person) => (
						<Someone who="sibling" person={person} assistant={assistant} language={language} />
					))}
					{adding("sibling", "siblingAdd")}
				</div>
			</CheckedForm>
		</StartPage>
	);
}

/** The third step: the pictures that are ready, and those worth drawing again with the family. */
export function StartPictures({ frame, done, view }: StepProps & { view: StarterView }) {
	const { language } = frame;
	return (
		<StartPage frame={frame} at="pictures" done={done} title={t(language, "startPicturesTitle")}>
			<Suggestions view={view} first language={language} />
		</StartPage>
	);
}

/** All is set: what one can do from here. `drawing` is how many words have pictures on their way, or to choose from. */
export function StartDone({ frame, cards, drawing }: { frame: Frame; cards: number; drawing: number }) {
	const { language } = frame;
	const ways = [
		{ href: "/live", icon: "show", title: "live" },
		{ href: "/studio/new", icon: "add", title: "addCard" },
		{ href: "/studio", icon: "bank", title: "bankSee" },
	] as const;
	return (
		<StartPage
			frame={frame}
			at={undefined}
			done={STEPS}
			title={t(language, "startDoneTitle")}
			text={t(language, cards === 1 ? "startDoneOne" : "startDoneText", { count: cards })}
		>
			{drawing > 0 && (
				<Notice
					text={t(language, "startDrawing", { count: drawing })}
					href={bankAddress({ show: "waiting" })}
					class="mb-6"
				>
					{t(language, "see")}
				</Notice>
			)}
			<div class="grid gap-4 sm:grid-cols-3">
				{ways.map(({ href, icon, title }) => (
					<a class="tile gap-2 p-5" href={href}>
						<Icon name={icon} class="size-7 text-primary" />
						<span class="font-semibold">{t(language, title)}</span>
					</a>
				))}
			</div>
		</StartPage>
	);
}
