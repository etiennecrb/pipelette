import { DEFECTS, type Defect } from "../../generate/checks.ts";
import { OUTCOMES, type Outcome, type Past } from "../../generate/history.ts";
import { type Text, t } from "../../i18n.ts";
import { dollars, type Language, locale } from "../../shared/language.ts";
import { PictureView, type Shown } from "../picture.tsx";
import { Empty } from "./bank.tsx";
import { Fold, type Frame, Heading, Studio } from "./layout.tsx";
import { defectName, Flags, NoPicture } from "./review.tsx";

const OUTCOME_TEXT = {
	kept: "outcomeKept",
	waiting: "outcomeWaiting",
	rejected: "outcomeRejected",
	aside: "outcomeAside",
	passed: "outcomePassed",
	deleted: "outcomeDeleted",
} as const satisfies Record<Outcome, Text>;

export type PastView = Past & { shown: Shown | undefined; scene: string | undefined };

function PastPicture({ past, language }: { past: PastView; language: Language }) {
	const { id, outcome, reason, concept, draftId, shown, scene, model, cost, drawnAt, prompt } = past;
	const label = concept?.label ?? t(language, "characterProposals");
	const day = new Intl.DateTimeFormat(locale(language), { dateStyle: "long", timeStyle: "short" });
	return (
		<article class="grid content-start gap-3" data-outcome={outcome}>
			{shown === undefined ? (
				<NoPicture candidate={past} language={language} />
			) : (
				<a class="tile" href={`/studio/pictures/${shown.pictureId}`} aria-label={t(language, "candidate", { id })}>
					<PictureView shown={shown} label={label} from="/studio" />
				</a>
			)}
			<div>
				<h2 class="font-medium">
					<a class="hover:underline" href={concept ? `/studio/concepts/${concept.id}` : `/studio/drafts/${draftId}`}>
						{label}
					</a>
				</h2>
				<p class="text-sm text-muted-foreground">
					{reason === null
						? t(language, OUTCOME_TEXT[outcome])
						: t(language, "rejectedFor", { reason: defectName(reason, language) })}
				</p>
			</div>
			<Flags candidate={past} language={language} />
			<Fold title={t(language, "howMade")}>
				<div class="grid gap-3 text-sm">
					{scene !== undefined && <p>{scene}</p>}
					<p class="text-muted-foreground">
						{drawnAt !== null && `${day.format(new Date(drawnAt))}. `}
						{model !== null && t(language, "madeBy", { model, cost: dollars(cost, language) })}
					</p>
					{prompt !== null && (
						<pre class="max-h-64 overflow-auto rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap" tabindex={0}>
							{prompt}
						</pre>
					)}
				</div>
			</Fold>
		</article>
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
		<Studio frame={frame} title={t(language, "history")} at="/studio/history">
			<Heading title={t(language, "history")} tip={t(language, "historyTip")}>
				{total > 0 && (
					<form
						class="flex gap-2 max-sm:w-full max-sm:flex-col"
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
			</Heading>
			{total === 0 ? (
				<Empty title={t(language, "bankEmptyTitle")} text={t(language, "historyEmpty")}>
					<a class="btn" href="/studio/new">
						{t(language, "newPicture")}
					</a>
				</Empty>
			) : (
				<div id="history">
					{pictures.length === 0 ? (
						<p class="py-16 text-center text-muted-foreground">{t(language, "historyNothing")}</p>
					) : (
						<div class="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
							{pictures.map((past) => (
								<PastPicture past={past} language={language} />
							))}
						</div>
					)}
					{more !== undefined && (
						<p class="mt-6 text-center">
							<a class="btn" data-variant="outline" href={more.href}>
								{t(language, "bankMore", { count: more.count })}
							</a>
						</p>
					)}
				</div>
			)}
		</Studio>
	);
}
