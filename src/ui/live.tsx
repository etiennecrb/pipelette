// The live display: what the child sees. Nothing of the studio is here but the small link that leads back to it.

import type { Card } from "../bank/bank.ts";
import type { Settings } from "../bank/settings.ts";
import { type Text, t } from "../i18n.ts";
import type { Match } from "../live/match.ts";
import { assetVersion } from "../server/assets.ts";
import type { Language } from "../shared/language.ts";
import { speech } from "../shared/speech/index.ts";
import { Icon, type IconName } from "./icons.tsx";
import { Page } from "./page.tsx";
import { PictureView } from "./picture.tsx";

function LiveCard({ card, word }: { card: Card; word: boolean }) {
	return (
		<figure class="live-card">
			<PictureView shown={card} label={card.label} from="/live" class="live-picture" />
			{word && <figcaption>{card.label}</figcaption>}
		</figure>
	);
}

/** One to three cards, in two frames when the phrase orders them. */
export function Stage({ match, settings }: { match: Match<Card>; settings: Settings }) {
	const { cards, split } = match;
	const word = settings.showWord;
	const { first, second } = speech(settings.spokenLanguage).frames;
	const group = (some: readonly Card[], title?: string) => (
		<section class="live-frame">
			{title !== undefined && <h2>{title}</h2>}
			<div class="live-cards">
				{some.map((card) => (
					<LiveCard card={card} word={word} />
				))}
			</div>
		</section>
	);
	return (
		<div class="live-shown">
			{split === undefined ? (
				group(cards)
			) : (
				<>
					{group(cards.slice(0, split), first)}
					{group(cards.slice(split), second)}
				</>
			)}
		</div>
	);
}

/** A card to tap: it shows without anything being said. */
function QuickButton({ card }: { card: Card }) {
	return (
		<button class="live-quick-button" type="button" data-show={card.id} aria-label={card.label}>
			<PictureView shown={card} label={card.label} from="/live" class="size-16 mix-blend-multiply" />
			<span>{card.label}</span>
		</button>
	);
}

/** What the parent needs now and then: an icon over its word. */
function Tool({ icon, label, ...attributes }: { icon: IconName; label: string; [attribute: string]: string }) {
	return (
		<button class="live-tool" type="button" {...attributes}>
			<Icon name={icon} class="size-6" />
			{label}
		</button>
	);
}

/** What the page's script says, in the family's language: it holds no words of its own. */
const SAID = [
	"micDenied",
	"micMissing",
	"micInsecure",
	"hearing",
	"thinking",
	"heardNothing",
	"hearFailed",
	"continuousOn",
	"continuousEnded",
] as const satisfies readonly Text[];

export function LivePage({
	language,
	settings,
	quick,
	hasMicrophone,
}: {
	language: Language;
	settings: Settings;
	quick: readonly Card[];
	hasMicrophone: boolean;
}) {
	const texts = Object.fromEntries(
		SAID.map((name) => [
			`data-${name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
			t(language, name),
		]),
	);
	return (
		<Page
			title={settings.appName}
			language={language}
			scripts={["/vendor/htmx.min.js", "/app/live.js"]}
			class="live"
			ground="#ffffff"
			startsOn="/live"
		>
			<main id="live" {...texts} data-recorder={`/app/recorder.js?v=${assetVersion()}`}>
				<a class="live-studio" href="/studio" aria-label={t(language, "home")}>
					<Icon name="back" class="size-5" />
					<span>{t(language, "studio")}</span>
				</a>
				<button id="stage" class="live-stage" type="button" aria-label={t(language, "clear")} aria-live="polite" />
				<p id="status" class="live-status" role="status" />
				<p id="heard" class="live-heard" hidden />
				<div id="search" class="live-search" hidden>
					<div id="results" class="live-results" />
					<div class="input-group">
						<span data-align="inline-start">
							<Icon name="search" />
						</span>
						<input
							type="search"
							name="q"
							placeholder={t(language, "searchCard")}
							aria-label={t(language, "searchCard")}
							autocomplete="off"
							hx-get="/live/search"
							hx-trigger="input changed delay:150ms"
							hx-target="#results"
						/>
					</div>
				</div>
				<div class="live-controls">
					<div class="live-quick">
						{quick.map((card) => (
							<QuickButton card={card} />
						))}
					</div>
					{hasMicrophone && (
						<button id="talk" class="live-talk" type="button">
							<Icon name="talk" class="size-11" />
							{t(language, "holdToTalk")}
							<kbd class="live-key">{t(language, "holdKey")}</kbd>
						</button>
					)}
					<div class="live-tools">
						{hasMicrophone && settings.listening === "continuous" && (
							<Tool id="listen" icon="listen" label={t(language, "continuous")} aria-pressed="false" />
						)}
						<div class="live-more">
							<Tool icon="search" label={t(language, "search")} data-toggle="search" aria-expanded="false" />
							{hasMicrophone && (
								<Tool icon="heard" label={t(language, "lastHeard")} data-toggle="heard" aria-expanded="false" />
							)}
						</div>
					</div>
				</div>
			</main>
		</Page>
	);
}

/** The cards a search finds, each to tap. */
export function SearchResults({ cards, language }: { cards: readonly Card[]; language: Language }) {
	if (cards.length === 0) {
		return <p class="p-2 text-muted-foreground">{t(language, "bankNothing")}</p>;
	}
	return (
		<>
			{cards.map((card) => (
				<QuickButton card={card} />
			))}
		</>
	);
}
