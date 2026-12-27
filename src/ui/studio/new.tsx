// The three ways to add a picture, as the tabs of one page: have it drawn, bring one, or take those that are ready.
// The last one is in others.tsx.

import type { Child } from "hono/jsx";
import type { Card } from "../../bank/bank.ts";
import { LABEL_MAX } from "../../bank/bank.ts";
import { ASKED_MAX } from "../../generate/harness.ts";
import { type Text, t } from "../../i18n.ts";
import type { Family } from "../../recipe/recipes.ts";
import type { Language } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { PictureView } from "../picture.tsx";
import { Check, Field, FilePick, Fold, type Frame, Heading, Notice, Studio } from "./layout.tsx";
import { WhoChips } from "./review.tsx";

const TABS = [
	["/studio/new", "generate"],
	["/studio/upload", "upload"],
	["/studio/starter", "starter"],
] as const satisfies readonly (readonly [string, Text])[];

export function AddPage({ frame, at, children }: { frame: Frame; at: (typeof TABS)[number][0]; children: Child }) {
	const { language } = frame;
	return (
		<Studio frame={frame} title={t(language, "newPicture")} at="/studio/new">
			<Heading title={t(language, "newPicture")} />
			<div class="tabs gap-8">
				<div class="max-w-full" role="tablist" aria-orientation="horizontal" data-variant="line">
					{TABS.map(([href, name]) => (
						<a role="tab" href={href} aria-selected={href === at ? "true" : "false"}>
							{t(language, name)}
						</a>
					))}
				</div>
				<div role="tabpanel" aria-label={t(language, TABS.find(([href]) => href === at)?.[1] ?? "newPicture")}>
					{children}
				</div>
			</div>
		</Studio>
	);
}

/** Said under the words, once they are those of a card or of pictures that wait: nothing is lost by going on. */
export function Known({
	card,
	waitingAt,
	replace = false,
	language,
}: {
	card?: Card | undefined;
	/** The concept whose pictures wait for a person. */
	waitingAt?: number | undefined;
	/** The picture is a card at once: the person says whether it takes the place of this one. */
	replace?: boolean;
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
							{replace ? (
								<Check name="replace">{t(language, "knownReplace")}</Check>
							) : (
								<p class="text-sm">{t(language, "knownStays")}</p>
							)}
						</div>
						<a class="btn" data-variant="outline" data-size="sm" href={`/studio/cards/${card.id}`}>
							{t(language, "cardSee")}
						</a>
					</div>
				</div>
			)}
			{card === undefined && waitingAt !== undefined && (
				<Notice text={t(language, "knownWaiting")} href={`/studio/concepts/${waitingAt}`}>
					{t(language, "review")}
				</Notice>
			)}
		</div>
	);
}

/** Asks what is known of the words as soon as they are typed. */
const asks = (upload = false) => ({
	"hx-get": `/studio/new/known${upload ? "?replace=1" : ""}`,
	"hx-trigger": "change, input changed delay:400ms",
	"hx-target": "#known",
	"hx-swap": "outerHTML",
	"hx-params": "label",
	"hx-disabled-elt": "unset",
});

export function NewPage({
	frame,
	label,
	known,
	canDraw,
	imagesHost,
	family,
	unmatched,
}: {
	frame: Frame;
	label: string;
	known: Child;
	canDraw: boolean;
	/** Where the pictures are asked for, and so where a photo goes. */
	imagesHost: string;
	/** Who may be with the child. */
	family: Family;
	/** What was said on the live display and matched no card. */
	unmatched: readonly { id: number; text: string }[];
}) {
	const { language } = frame;
	return (
		<AddPage frame={frame} at="/studio/new">
			<div class={unmatched.length > 0 ? "grid items-start gap-10 lg:grid-cols-[1fr_16rem]" : "max-w-3xl"}>
				{canDraw ? (
					<form
						id="order"
						class="grid gap-7"
						hx-post="/studio/upload/order"
						hx-encoding="multipart/form-data"
						hx-disabled-elt="find button[type=submit]"
					>
						<div class="grid gap-3">
							<label for="label" class="text-lg font-semibold">
								{t(language, "concept")}
							</label>
							<input
								id="label"
								class="input order-label"
								type="text"
								name="label"
								value={label}
								placeholder={t(language, "conceptExample")}
								maxlength={LABEL_MAX}
								required
								autocomplete="off"
								autofocus
								{...asks()}
							/>
							{known}
						</div>
						<Field id="wish" label={t(language, "wishOptional")} hint={t(language, "wishOptionalHint")}>
							<textarea
								id="wish"
								class="textarea"
								name="wish"
								rows={3}
								maxlength={ASKED_MAX}
								placeholder={t(language, "wishExample")}
							/>
						</Field>
						<WhoChips who="adult" family={family} language={language} />
						<WhoChips who="sibling" family={family} language={language} />
						<Fold title={t(language, "photo")}>
							<div class="grid gap-3">
								<p class="text-sm text-muted-foreground">{t(language, "photoWhy")}</p>
								<FilePick name="photo" label={t(language, "photoPick")} language={language} />
								<p class="text-sm text-muted-foreground">{t(language, "photoGoes", { host: imagesHost })}</p>
							</div>
						</Fold>
						<button class="btn order-send w-fit max-sm:w-full" type="submit">
							<Icon name="retouch" />
							{t(language, "generate")}
						</button>
					</form>
				) : (
					<p>{t(language, "noImages")}</p>
				)}
				{unmatched.length > 0 && (
					<section class="grid gap-2">
						<h2 class="font-semibold">{t(language, "unmatched")}</h2>
						<p class="text-sm text-muted-foreground">{t(language, "unmatchedText")}</p>
						<ul class="-mx-2 grid">
							{unmatched.map(({ id, text }) => (
								<li class="flex items-center rounded-md hover:bg-card">
									<a
										class="flex-1 px-2 py-2 text-sm text-primary underline-offset-4 hover:underline"
										href={`/studio/new?label=${encodeURIComponent(text.slice(0, LABEL_MAX))}`}
									>
										{text}
									</a>
									<button
										class="btn"
										data-variant="ghost"
										data-size="icon-sm"
										type="button"
										aria-label={t(language, "forget", { text })}
										hx-post={`/studio/unmatched/${id}/forget`}
										hx-target="closest li"
										hx-swap="delete"
									>
										<Icon name="close" />
									</button>
								</li>
							))}
						</ul>
					</section>
				)}
			</div>
		</AddPage>
	);
}

export function UploadPage({ frame, label, known }: { frame: Frame; label: string; known: Child }) {
	const { language } = frame;
	return (
		<AddPage frame={frame} at="/studio/upload">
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
							{...asks(true)}
						/>
					</Field>
					{known}
					<button class="btn w-fit" type="submit">
						{t(language, "addToBank")}
					</button>
				</div>
			</form>
		</AddPage>
	);
}
