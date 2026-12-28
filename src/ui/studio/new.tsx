// The page where a family brings a picture of its own, which becomes a card as it is.

import type { Child } from "hono/jsx";
import type { Card } from "../../bank/bank.ts";
import { LABEL_MAX } from "../../bank/bank.ts";
import { t } from "../../i18n.ts";
import type { Language } from "../../shared/language.ts";
import { PictureView } from "../picture.tsx";
import { Check, Field, FilePick, type Frame, Heading, Notice, Studio } from "./layout.tsx";

/** Said under the words, once they are those of a card or of pictures that wait: nothing is lost by going on. */
export function Known({
	card,
	waitingAt,
	language,
}: {
	card?: Card | undefined;
	/** The concept whose pictures wait for a person. */
	waitingAt?: number | undefined;
	language: Language;
}) {
	return (
		<div id="known">
			{card !== undefined && (
				<div class="advice">
					<div class="flex flex-wrap items-center gap-4">
						<PictureView shown={card} label={card.label} from="/studio" class="size-20 shrink-0 rounded-lg" />
						<div class="grid flex-1 gap-1.5">
							<p class="font-medium">{t(language, "knownCard", { label: card.label })}</p>
							<Check name="replace">{t(language, "knownReplace")}</Check>
						</div>
						<a class="btn" data-variant="outline" data-size="sm" href={`/studio/cards/${card.id}`}>
							{t(language, "cardSee")}
						</a>
					</div>
				</div>
			)}
			{card === undefined && waitingAt !== undefined && (
				<Notice text={t(language, "knownWaiting")} href={`/studio/concepts/${waitingAt}`}>
					{t(language, "tileChoose")}
				</Notice>
			)}
		</div>
	);
}

/** Asks what is known of the words as soon as they are typed. */
const ASKS = {
	"hx-get": "/studio/upload/known",
	"hx-trigger": "change, input changed delay:400ms",
	"hx-target": "#known",
	"hx-swap": "outerHTML",
	"hx-params": "label",
	"hx-disabled-elt": "unset",
};

export function UploadPage({ frame, label, known }: { frame: Frame; label: string; known: Child }) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={t(language, "upload")} at="/studio">
			<Heading title={t(language, "upload")} back={{ href: "/studio", label: t(language, "bank") }} />
			<form
				class="grid items-start gap-8 md:grid-cols-2 lg:gap-12"
				hx-post="/studio/upload/card"
				hx-encoding="multipart/form-data"
				hx-disabled-elt="find button[type=submit]"
			>
				<div class="grid gap-3">
					<FilePick name="picture" label={t(language, "picturePick")} required language={language} />
					<p class="text-sm text-muted-foreground">{t(language, "uploadStays")}</p>
				</div>
				<div class="grid gap-5">
					<Field id="label" label={t(language, "concept")}>
						<input
							id="label"
							class="input"
							type="text"
							name="label"
							value={label}
							placeholder={t(language, "uploadExample")}
							maxlength={LABEL_MAX}
							required
							autocomplete="off"
							{...ASKS}
						/>
					</Field>
					{known}
					<button class="btn w-fit" type="submit">
						{t(language, "addToBank")}
					</button>
				</div>
			</form>
		</Studio>
	);
}
