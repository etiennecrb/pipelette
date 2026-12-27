// The three ways to add a picture, as the tabs of one page: have it drawn, bring one, or start from a list of ideas.
// The last one is in others.tsx.

import type { Child } from "hono/jsx";
import type { Kind } from "../../bank/bank.ts";
import { ALIAS_MAX, LABEL_MAX } from "../../bank/bank.ts";
import { type Text, t } from "../../i18n.ts";
import { SCENE_MAX } from "../../recipe/prompt.ts";
import type { Character, Relative, Role } from "../../recipe/recipes.ts";
import { wordsToUse } from "../../recipe/wording.ts";
import { dollars, type Language } from "../../shared/language.ts";
import { Icon } from "../icons.tsx";
import { KindSelect } from "./bank.tsx";
import { Check, Field, FilePick, Fold, type Frame, Heading, Studio, Warning } from "./layout.tsx";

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

/** What is known of a concept before its pictures: its scene and its aliases, or nothing yet. */
export type Filled = {
	kind: Kind;
	withCharacter: boolean;
	scene: string;
	aliases: readonly string[];
	/** It has a card already. */
	inBank: boolean;
	/** The concept these fields were filled for: they are not used for another one. */
	label: string;
};

/** The scene and the aliases as plain fields, replaced when the concept typed is a known one or the writer answers. */
export function SceneFields({
	filled,
	canWrite,
	language,
}: {
	filled: Filled | undefined;
	canWrite: boolean;
	language: Language;
}) {
	return (
		<div id="scene-fields" class="grid gap-5">
			<input type="hidden" name="filledFor" value={filled?.label ?? ""} />
			{filled?.inBank === true && (
				<Warning>
					<p>{t(language, "inBankAlready")}</p>
				</Warning>
			)}
			<div class="grid gap-3">
				<Field
					id="scene"
					label={t(language, "scene")}
					tip={t(language, canWrite ? "sceneTipWriter" : "sceneTip", { words: wordsToUse(language) })}
				>
					<textarea id="scene" class="textarea" name="scene" rows={5} maxlength={SCENE_MAX}>
						{filled?.scene ?? ""}
					</textarea>
				</Field>
				<div class="flex flex-wrap items-center justify-between gap-3">
					<Check name="withCharacter" checked={filled?.withCharacter ?? true}>
						{t(language, "sceneWithCharacter")}
					</Check>
					{canWrite && (
						<button
							class="btn"
							data-variant="outline"
							data-size="sm"
							type="button"
							hx-post="/studio/new/write"
							hx-params="label"
							hx-target="#scene-fields"
							hx-swap="outerHTML"
							hx-disabled-elt="this"
						>
							{t(language, "writeScene")}
						</button>
					)}
				</div>
			</div>
			<Field id="aliases" label={t(language, "aliases")} tip={t(language, "aliasesTip")}>
				<textarea id="aliases" class="textarea" name="aliases" rows={4}>
					{filled?.aliases.join("\n") ?? ""}
				</textarea>
			</Field>
			<Field id="kind" label={t(language, "kind")}>
				<KindSelect id="kind" kind={filled?.kind} language={language} />
			</Field>
		</div>
	);
}

/** Who is with the child, or else `none` of them in particular. */
function WhoSelect({
	who,
	of,
	none,
	language,
}: {
	who: Role;
	of: readonly Relative[];
	none: Text;
	language: Language;
}) {
	return (
		<Field id={who} label={t(language, `${who}With`)}>
			<select id={who} class="select" name={who}>
				<option value="">{t(language, none)}</option>
				{of.map(({ id, name }) => (
					<option value={id}>{name}</option>
				))}
			</select>
		</Field>
	);
}

export function NewPage({
	frame,
	label,
	filled,
	cost,
	wanted,
	canDraw,
	canWrite,
	imagesHost,
	family,
	unmatched,
}: {
	frame: Frame;
	label: string;
	filled: Filled | undefined;
	cost: number;
	wanted: number;
	canDraw: boolean;
	canWrite: boolean;
	/** Where the pictures are asked for, and so where a photo goes. */
	imagesHost: string;
	/** Who may be with the child. */
	family: Pick<Character, "adults" | "siblings">;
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
						class="grid gap-6"
						hx-post="/studio/upload/order"
						hx-encoding="multipart/form-data"
						hx-disabled-elt="find button[type=submit]"
						hx-disinherit="hx-disabled-elt"
					>
						<div class="grid gap-3">
							<label for="label" class="text-lg font-semibold">
								{t(language, "concept")}
							</label>
							<div class="flex gap-2 max-sm:flex-col">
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
									hx-get="/studio/new/fields"
									hx-trigger="change"
									hx-target="#scene-fields"
									hx-swap="outerHTML"
									hx-include="[name=filledFor]"
								/>
								<button class="btn order-send" type="submit">
									{t(language, "generate")}
								</button>
							</div>
							<p class="text-sm text-muted-foreground">
								{t(language, wanted === 1 ? "costOne" : "costAtMost", { count: wanted, cost: dollars(cost, language) })}
							</p>
						</div>
						{(family.adults.length > 1 || family.siblings.length > 0) && (
							<div class="grid w-fit gap-x-6 gap-y-4 sm:grid-cols-2">
								{family.adults.length > 1 && (
									<WhoSelect who="adult" of={family.adults} none="adultInTurn" language={language} />
								)}
								{family.siblings.length > 0 && (
									<WhoSelect who="sibling" of={family.siblings} none="siblingInWords" language={language} />
								)}
							</div>
						)}
						<div class="grid gap-3">
							<Fold title={t(language, "sceneAndWords")} open={filled !== undefined}>
								<SceneFields filled={filled} canWrite={canWrite} language={language} />
							</Fold>
							<Fold title={t(language, "photo")}>
								<div class="grid gap-3">
									<FilePick name="photo" label={t(language, "photoPick")} language={language} />
									<p class="text-sm text-muted-foreground">{t(language, "photoGoes", { host: imagesHost })}</p>
								</div>
							</Fold>
						</div>
					</form>
				) : (
					<p>{t(language, "noImages")}</p>
				)}
				{unmatched.length > 0 && (
					<section class="grid gap-2">
						<h2 class="font-semibold">{t(language, "unmatched")}</h2>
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

export function UploadPage({ frame, label, kind }: { frame: Frame; label: string; kind: Kind }) {
	const { language } = frame;
	return (
		<AddPage frame={frame} at="/studio/upload">
			<form
				class="grid items-start gap-8 md:grid-cols-2 lg:gap-12"
				hx-post="/studio/upload/card"
				hx-encoding="multipart/form-data"
			>
				<div class="grid gap-3">
					<FilePick name="picture" label={t(language, "picturePick")} required language={language} />
					<p class="text-sm text-muted-foreground">{t(language, "uploadStays")}</p>
				</div>
				<div class="grid gap-5">
					<Field id="label" label={t(language, "concept")}>
						<input id="label" class="input" type="text" name="label" value={label} maxlength={LABEL_MAX} required />
					</Field>
					<Field id="aliases" label={t(language, "aliases")} tip={t(language, "aliasesTip")}>
						<textarea id="aliases" class="textarea" name="aliases" rows={4} maxlength={ALIAS_MAX * 30} />
					</Field>
					<Field id="kind" label={t(language, "kind")}>
						<KindSelect id="kind" kind={kind} language={language} />
						<input type="hidden" name="kindShown" value={kind} />
					</Field>
					<Check name="replace">{t(language, "replaceIfAny")}</Check>
					<button class="btn w-fit" type="submit">
						{t(language, "addToBank")}
					</button>
				</div>
			</form>
		</AddPage>
	);
}
