// The dialog of the import: the pictures one picked, took, dropped on the bank or pasted, each with the name of its card,
// kept as it is or drawn again, before any of them is sent. `public/app/import.js` makes a row of each.

import type { Child } from "hono/jsx";
import { type Card, LABEL_MAX } from "../../bank/bank.ts";
import { t } from "../../i18n.ts";
import { about, type Language } from "../../shared/language.ts";
import { DialogHead } from "../dialog.tsx";
import { Icon } from "../icons.tsx";
import { ListedPicture } from "../picture.tsx";
import { CropDialog, CropInputs } from "./layout.tsx";

export const IMPORT_SCRIPT = "/app/import.js";

/**
 * A button that picks pictures on this device, or takes one with its `camera`. With a `name`, it takes one picture, for
 * the card of that name.
 */
export function PickPictures({
	name,
	camera = false,
	class: className = "",
	children,
}: {
	name?: string;
	camera?: boolean;
	class?: string;
	children: Child;
}) {
	return (
		<label class={`relative ${className}`} data-camera={camera ? "true" : undefined}>
			<input
				class="sr-only"
				type="file"
				accept="image/*"
				capture={camera ? "environment" : undefined}
				multiple={!camera && name === undefined}
				data-import={name ?? ""}
			/>
			{children}
		</label>
	);
}

/** The ways to bring pictures: those of the device, and on a phone or a tablet its camera too. */
export function ImportButtons({ language }: { language: Language }) {
	return (
		<div class="actions import-buttons">
			<PickPictures camera>
				<Icon name="camera" />
				{t(language, "importCamera")}
			</PickPictures>
			<PickPictures>
				<Icon name="picture" />
				{t(language, "importTitle")}
			</PickPictures>
		</div>
	);
}

/** Said under a name that has a card: its picture is the one that goes. The form then names that card, and no other. */
export function Replaced({ card, language }: { card: Card; language: Language }) {
	return (
		<>
			<input type="hidden" name="replace" value={card.id} />
			<div>
				<ListedPicture shown={card} label="" />
			</div>
			<p>{t(language, "importReplaces", { label: card.label })}</p>
		</>
	);
}

/** Asks what is known of a name as soon as it is typed. */
const ASKS = {
	"hx-get": "/studio/upload/known",
	"hx-trigger": "known, change, input changed delay:400ms",
	"hx-target": "next [data-known]",
	"hx-params": "label",
};

export function ImportDialog({
	many,
	draws,
	language,
}: {
	/** The page takes several pictures at once, from anywhere on it, rather than one for a given card. */
	many: boolean;
	/** Where a photo to draw from goes, and what the picture drawn usually costs. Without it, nothing is drawn. */
	draws: { goesTo: string; cost: number } | undefined;
	language: Language;
}) {
	return (
		<>
			<dialog
				id="import"
				class="dialog adding"
				aria-labelledby="import-title"
				data-keeps
				data-anywhere={many ? "true" : undefined}
				data-unreadable={t(language, "notAPicture")}
			>
				<div>
					<DialogHead
						id="import"
						title={t(language, many ? "importTitle" : "uploadOpen")}
						language={language}
						data-one={t(language, "uploadOpen")}
						data-many={t(language, "importTitle")}
					>
						<button class="btn" data-variant="outline" type="button" data-close>
							{t(language, "cancel")}
						</button>
					</DialogHead>
					<form class="importing">
						<ul />
						{many && <ImportButtons language={language} />}
						<div class="want-send" data-acts>
							<button
								class="btn"
								type="submit"
								data-one={t(language, "importSendOne")}
								data-many={many ? t(language, "importSendMany") : undefined}
								data-sending={t(language, "importSending")}
							/>
						</div>
					</form>
					<template>
						<li>
							<div class="import-picture">
								<div>
									<svg aria-hidden="true">
										<image />
									</svg>
								</div>
								<button class="btn" data-variant="outline" type="button" data-open="import-crop">
									{t(language, "crop")}
								</button>
							</div>
							<div class="import-about">
								<label>
									<span>{t(language, "concept")}</span>
									<input
										class="input"
										type="text"
										name="label"
										maxlength={LABEL_MAX}
										required
										autocomplete="off"
										enterkeyhint="next"
										{...ASKS}
									/>
								</label>
								<div class="import-known" data-known />
								<p role="alert" data-problem hidden />
								{draws !== undefined && (
									<>
										<div class="segments">
											<label>
												<input class="sr-only" type="radio" name="way" value="card" checked />
												{t(language, "importKeep")}
											</label>
											<label>
												<input class="sr-only" type="radio" name="way" value="order" />
												{t(language, "importDraw")}
											</label>
										</div>
										<p data-goes>
											{t(language, "importGoes", { host: draws.goesTo })}{" "}
											{draws.cost > 0 && t(language, "costAbout", { cost: about(draws.cost, language) })}
										</p>
									</>
								)}
								<CropInputs />
							</div>
							<button class="want-drop" type="button" aria-label={t(language, "pictureRemove")} data-leave-out>
								<Icon name="close" class="size-5" />
							</button>
						</li>
					</template>
				</div>
			</dialog>
			<CropDialog id="import-crop" language={language} />
			{many && (
				<p id="import-drop" class="import-drop" popover="manual" hidden>
					{t(language, "importDrop")}
				</p>
			)}
		</>
	);
}
