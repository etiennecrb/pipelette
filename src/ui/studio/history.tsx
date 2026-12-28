import { DEFECTS, type Defect } from "../../generate/checks.ts";
import { OUTCOMES, type Outcome, type Past } from "../../generate/history.ts";
import { type Text, t } from "../../i18n.ts";
import { type Language, locale } from "../../shared/language.ts";
import { ListedPicture, PictureView, type Shown } from "../picture.tsx";
import { Empty } from "./bank.tsx";
import { type Frame, Heading, Studio } from "./layout.tsx";
import { defectName, Flags, NoPicture, withFaults } from "./review.tsx";

const OUTCOME_TEXT = {
	kept: "outcomeKept",
	waiting: "outcomeWaiting",
	rejected: "outcomeRejected",
	aside: "outcomeAside",
	passed: "outcomePassed",
	deleted: "outcomeDeleted",
} as const satisfies Record<Outcome, Text>;

export type PastView = Past & { shown: Shown | undefined };

const labelOf = ({ concept }: Past, language: Language) => concept?.label ?? t(language, "characterProposals");

/** What became of a picture, and what it was rejected or drawn again for. */
function outcomeOf({ outcome, defects }: Past, language: Language): string {
	return withFaults(OUTCOME_TEXT[outcome], outcome === "rejected" || outcome === "aside" ? defects : [], language);
}

/** One picture among all of them: what it is, what became of it, and the way to the rest. */
function PastTile({ past, language }: { past: PastView; language: Language }) {
	const { id, outcome, shown } = past;
	return (
		<a class="tile" href={`/studio/history/${id}`} data-outcome={outcome}>
			{shown === undefined ? (
				<NoPicture candidate={past} language={language} />
			) : (
				<ListedPicture shown={shown} label={labelOf(past, language)} />
			)}
			<span class="tile-word">{labelOf(past, language)}</span>
			<span class="-mt-1.5 px-2 pb-2.5 text-xs text-muted-foreground sm:px-3 sm:pb-3">{outcomeOf(past, language)}</span>
		</a>
	);
}

/** One picture of all of them: what was found in it, what was asked for, and the whole request. */
export function PastPage({ frame, past, scene }: { frame: Frame; past: PastView; scene: string | undefined }) {
	const { language } = frame;
	const { model, drawnAt, prompt, concept, draftId, shown } = past;
	const label = labelOf(past, language);
	const day = new Intl.DateTimeFormat(locale(language), { dateStyle: "long", timeStyle: "short" });
	return (
		<Studio frame={frame} title={label} at="/studio/settings">
			<Heading
				title={label}
				text={outcomeOf(past, language)}
				back={{ href: "/studio/history", label: t(language, "history") }}
			/>
			<div class="grid items-start gap-8 md:grid-cols-2 lg:gap-12">
				<div class="tile">
					{shown === undefined ? (
						<NoPicture candidate={past} language={language} />
					) : (
						<PictureView shown={shown} label={label} from="/studio" />
					)}
				</div>
				<div class="grid gap-6">
					<Flags candidate={past} language={language} />
					{scene !== undefined && (
						<section class="grid gap-1.5">
							<h2 class="font-semibold">{t(language, "wasAsked")}</h2>
							<p>{scene}</p>
						</section>
					)}
					{model !== null && drawnAt !== null && (
						<p class="text-sm text-muted-foreground">
							{t(language, "pastMade", { model, day: day.format(new Date(drawnAt)) })}
						</p>
					)}
					<a
						class="btn w-fit"
						data-variant="outline"
						href={concept === undefined ? `/studio/drafts/${draftId}` : `/studio/concepts/${concept.id}`}
					>
						{concept === undefined ? t(language, "pastPortraits") : t(language, "pastConcept", { label })}
					</a>
				</div>
			</div>
			{prompt !== null && (
				<section class="mt-10 grid gap-3">
					<h2 class="font-semibold">{t(language, "pastPrompt")}</h2>
					<p class="max-w-prose text-sm whitespace-pre-wrap text-muted-foreground">{prompt}</p>
				</section>
			)}
		</Studio>
	);
}

export function HistoryPage({
	frame,
	pictures,
	total,
	outcome,
	defect,
	counts,
	more,
}: {
	frame: Frame;
	pictures: readonly PastView[];
	/** How many pictures were ever drawn, whatever is chosen. */
	total: number;
	outcome: Outcome | undefined;
	defect: Defect | undefined;
	/** How many of all the pictures each choice shows. */
	counts: ReadonlyMap<Outcome | Defect, number>;
	more: { count: number; href: string } | undefined;
}) {
	const { language } = frame;
	const option = (value: Outcome | Defect, name: string, chosen: boolean) => {
		const count = counts.get(value) ?? 0;
		return count === 0 && !chosen ? null : (
			<option value={value} selected={chosen}>
				{t(language, "counted", { name, count })}
			</option>
		);
	};
	return (
		<Studio frame={frame} title={t(language, "history")} at="/studio/settings">
			<Heading
				title={t(language, "history")}
				text={t(language, "historyText")}
				back={{ href: "/studio/settings", label: t(language, "settings") }}
			/>
			{total > 0 && (
				<form
					class="mb-6 flex gap-2 max-sm:flex-col"
					method="get"
					action="/studio/history"
					hx-get="/studio/history"
					hx-target="#history"
					hx-select="#history"
					hx-swap="outerHTML"
					hx-replace-url="true"
					hx-trigger="change, submit"
				>
					<select class="select max-sm:w-full" name="outcome" aria-label={t(language, "outcome")}>
						<option value="">{t(language, "outcomeAll")}</option>
						{OUTCOMES.map((one) => option(one, t(language, OUTCOME_TEXT[one]), one === outcome))}
					</select>
					<select class="select max-sm:w-full" name="defect" aria-label={t(language, "fault")}>
						<option value="">{t(language, "faultAll")}</option>
						{DEFECTS.map((one) => option(one, defectName(one, language), one === defect))}
					</select>
				</form>
			)}
			{total === 0 ? (
				<Empty title={t(language, "bankEmptyTitle")} text={t(language, "historyEmpty")}>
					<a class="btn" href="/studio/new">
						{t(language, "addCard")}
					</a>
				</Empty>
			) : (
				<div id="history">
					{pictures.length === 0 ? (
						<p class="py-16 text-center text-muted-foreground">{t(language, "historyNothing")}</p>
					) : (
						<div class="card-grid">
							{pictures.map((past) => (
								<PastTile past={past} language={language} />
							))}
						</div>
					)}
					{more !== undefined && (
						<p class="mt-6 text-center">
							<a class="btn" data-variant="outline" href={more.href}>
								{t(language, "historyMore", { count: more.count })}
							</a>
						</p>
					)}
				</div>
			)}
		</Studio>
	);
}
