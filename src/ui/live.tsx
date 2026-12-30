// The live display: what the child sees. Nothing of the studio is here but the small link that leads back to it.

import type { Card } from "../bank/bank.ts";
import type { Settings } from "../bank/settings.ts";
import { type Text, t } from "../i18n.ts";
import type { Match } from "../live/match.ts";
import type { Language } from "../shared/language.ts";
import { speech } from "../shared/speech/index.ts";
import { Icon, type IconName } from "./icons.tsx";
import { listening, Page } from "./page.tsx";
import { PictureView } from "./picture.tsx";
import { TalkKey } from "./talk.tsx";

/** A card as the child sees it: its picture as large as it fits, over its word when the family wants one. */
export function LiveCard({
	card,
	word,
	from = "/live",
}: {
	card: Card;
	word: boolean;
	/** The half of the app it is shown in, which serves its picture. */
	from?: "/live" | "/studio";
}) {
	return (
		<figure class="live-card">
			<PictureView shown={card} label={card.label} from={from} class="live-picture" />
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

/** Cards to tap: one shows without anything being said. */
function Choices({ cards }: { cards: readonly Card[] }) {
	return (
		<>
			{cards.map((card) => (
				<button class="live-choice" type="button" data-show={card.id} aria-label={card.label}>
					<PictureView shown={card} label={card.label} from="/live" class="aspect-square w-full mix-blend-multiply" />
					<span>{card.label}</span>
				</button>
			))}
		</>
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

/** What the page's script says. */
const SAID = [
	"micDenied",
	"micMissing",
	"micInsecure",
	"holdLonger",
	"searching",
	"searchNothing",
	"speakNothing",
	"heardNothing",
	"hearFailed",
	"offline",
	"continuousOn",
	"continuousEnded",
] as const satisfies readonly Text[];

export function LivePage({
	language,
	settings,
	favourites,
	hasMicrophone,
}: {
	language: Language;
	settings: Settings;
	favourites: readonly Card[];
	hasMicrophone: boolean;
}) {
	return (
		<Page
			title={settings.appName}
			language={language}
			scripts={["/vendor/htmx.min.js", "/app/live.js"]}
			class="live"
			ground="#ffffff"
			startsOn="/live"
		>
			<main id="live" {...listening(SAID, language)}>
				<a class="live-studio" href="/studio" aria-label={t(language, "home")}>
					<Icon name="back" class="size-5" />
					<span>{t(language, "bank")}</span>
				</a>
				<button id="stage" class="live-stage" type="button" aria-label={t(language, "clear")} aria-live="polite" />
				<p id="heard" class="live-heard" hidden />
				{/* Any picture beside the one shown is one more for the child to make sense of: the others wait here, closed. */}
				<div class="live-menus">
					<section id="favourites" class="live-menu" aria-label={t(language, "favourites")} hidden>
						<div class="live-choices">
							<Choices cards={favourites} />
						</div>
					</section>
					<section id="search" class="live-menu" aria-label={t(language, "searchCard")} hidden>
						<div id="results" class="live-choices" />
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
					</section>
				</div>
				<div class="live-controls">
					<div class="live-tools">
						{favourites.length > 0 && (
							<Tool icon="favourite" label={t(language, "favourites")} data-menu="favourites" aria-expanded="false" />
						)}
						<Tool icon="search" label={t(language, "search")} data-menu="search" aria-expanded="false" />
					</div>
					{hasMicrophone && (
						<>
							<button
								id="talk"
								class="live-talk"
								type="button"
								aria-label={t(language, "holdToTalk")}
								aria-keyshortcuts="Space Enter"
							>
								<TalkKey />
							</button>
							<div class="live-tools">
								{settings.listening === "continuous" && (
									<Tool id="listen" icon="listen" label={t(language, "continuous")} aria-pressed="false" />
								)}
								<Tool id="transcript" icon="heard" label={t(language, "lastHeard")} aria-expanded="false" />
							</div>
							<p id="does" class="live-does" aria-hidden="true">
								<span data-held="false">{t(language, "holdToTalk")}</span>
								<kbd class="kbd" data-held="false">
									{t(language, "holdKey")}
								</kbd>
								<span data-held="true">{t(language, "releaseToShow")}</span>
							</p>
						</>
					)}
					<p id="status" class="live-status" role="status" />
				</div>
			</main>
		</Page>
	);
}

/** The cards a search finds, each to tap. */
export function SearchResults({ cards, language }: { cards: readonly Card[]; language: Language }) {
	if (cards.length === 0) {
		return <p class="p-2 text-muted-foreground">{t(language, "searchNothing")}</p>;
	}
	return <Choices cards={cards} />;
}
