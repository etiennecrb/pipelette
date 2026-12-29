// The words that come with the app, for a family to pick from: as the last of the first steps, then as the suggestions of
// the bank. Whatever there is of each, a picture or its word alone, one ticks it, and one button adds all one ticked.

import type { Child } from "hono/jsx";
import { type Text, t } from "../../i18n.ts";
import type { StarterConcept } from "../../recipe/recipes.ts";
import { about, type Language } from "../../shared/language.ts";
import { StarterPicture } from "../picture.tsx";
import { PickTile, TickAll } from "./pick.tsx";

/** The concepts that come with the app and have no card yet, by what there is to do for each. */
export type StarterView = {
	/** Their pictures show this family, or nobody: they can be cards at once. */
	ready: readonly StarterConcept[];
	/** Their pictures show another family: they are drawn again, the same, with this one. */
	redraw: readonly StarterConcept[];
	/** They have no picture yet. */
	draw: readonly StarterConcept[];
	canDraw: boolean;
	/** What one card of each of these two groups usually costs. */
	costs: { redraw: number; draw: number };
};
export const starterCount = ({ ready, redraw, draw }: StarterView): number =>
	ready.length + redraw.length + draw.length;

/** The three groups in one form, with one button. Each says what it costs before one ticks anything in it. */
function StarterForm({
	view: { ready, redraw, draw, canDraw, costs },
	first = false,
	language,
	children,
}: {
	view: StarterView;
	/** In the first steps, what is ready is ticked already, and the form leads on. */
	first?: boolean;
	language: Language;
	/** What else is beside the button. */
	children?: Child;
}) {
	const send = ready.length > 0 ? "starterTake" : "starterDrawTicked";
	const paid = (cost: number) => cost > 0 && t(language, "costEach", { cost: about(cost, language) });
	const group = (concepts: readonly StarterConcept[], title: Text, price: string | false) => {
		const disabled = concepts !== ready && !canDraw;
		return concepts.length === 0 ? null : (
			<fieldset class="grid gap-4" data-ticks>
				<legend class="sr-only">{t(language, title)}</legend>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="flex flex-wrap items-baseline gap-x-3">
						<h2 class="text-lg font-semibold">{t(language, title)}</h2>
						{(disabled || price !== false) && (
							<p class="text-sm text-muted-foreground">{disabled ? t(language, "noImages") : price}</p>
						)}
					</div>
					{!disabled && <TickAll class="btn w-fit" data-variant="ghost" data-size="sm" language={language} />}
				</div>
				<div class={concepts === draw ? "flex flex-wrap gap-2" : "card-grid"}>
					{concepts.map(({ label, picture }) =>
						concepts === draw ? (
							<label class="chip">
								<input class="sr-only" type="checkbox" name="label" value={label} disabled={disabled} />
								{label}
							</label>
						) : (
							<PickTile
								name="label"
								value={label}
								label={label}
								checked={first && concepts === ready}
								disabled={disabled}
							>
								{picture !== undefined && <StarterPicture name={picture} label="" />}
							</PickTile>
						),
					)}
				</div>
			</fieldset>
		);
	};
	return (
		<form
			class="grid gap-10"
			hx-post="/studio/starter"
			hx-swap="none"
			hx-disabled-elt="find .send-ticked button"
			data-ticks
		>
			{first && <input type="hidden" name="first" value="1" />}
			{group(ready, "starterReady", t(language, "costNone"))}
			{group(redraw, "starterRedraw", paid(costs.redraw))}
			{group(draw, "starterRest", paid(costs.draw))}
			{/* The button says how many are ticked, and waits for one at least. */}
			<div class="send-ticked">
				<button class="btn" type="submit" data-count={t(language, send)}>
					{t(language, send, { count: "" }).replace(/\s*\(\)/, "")}
				</button>
				{children}
			</div>
		</form>
	);
}

/** The last of the first steps, which goes on from there. */
export function FirstCards({ view, language }: { view: StarterView; language: Language }) {
	return (
		<StarterForm view={view} first language={language}>
			<a class="btn" data-variant="outline" href="/studio/start?step=done">
				{t(language, "startSkip")}
			</a>
		</StarterForm>
	);
}

/** What a bank may still take of them. */
export function Suggestions({ view, language }: { view: StarterView; language: Language }) {
	return <StarterForm view={view} language={language} />;
}
