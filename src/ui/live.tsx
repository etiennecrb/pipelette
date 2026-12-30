// The live display: what the child sees. Nothing of the studio is here but the small link that leads back to it.

import type { Card } from "../bank/bank.ts";
import type { Settings } from "../bank/settings.ts";
import { type Text, t } from "../i18n.ts";
import type { Match } from "../live/match.ts";
import type { Language } from "../shared/language.ts";
import { speech } from "../shared/speech/index.ts";
import { DialogHead } from "./dialog.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { listening, Page } from "./page.tsx";
import { ListedPicture, PictureView } from "./picture.tsx";
import { SearchField } from "./search.tsx";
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

/** The favourites, each to tap: it shows without anything being said. */
function Favourites({ cards }: { cards: readonly Card[] }) {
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

/** Cards to look among, as large as in the bank, each to tap. `first`: others come after these. */
function Cards({ cards, first = false }: { cards: readonly Card[]; first?: boolean }) {
	return (
		<div class="card-grid" data-first={first ? "true" : undefined}>
			{cards.map((card) => (
				<button class="tile" type="button" data-show={card.id}>
					<ListedPicture shown={card} label="" from="/live" />
					<span class="tile-word">{card.label}</span>
				</button>
			))}
		</div>
	);
}

/** What the search shows: the cards it finds, or before a word is typed, those one uses most, then all there are. */
export function Found({
	cards,
	most = [],
	nothing,
	language,
}: {
	cards: readonly Card[];
	most?: readonly Card[];
	/** What to say when there is no card. */
	nothing: Text;
	language: Language;
}) {
	if (cards.length === 0) {
		return <p role="status">{t(language, nothing)}</p>;
	}
	return (
		<>
			{most.length > 0 && (
				<>
					<h3>{t(language, "mostUsed")}</h3>
					<Cards cards={most} first />
					<h3>{t(language, "allCards")}</h3>
				</>
			)}
			<Cards cards={cards} />
		</>
	);
}

/**
 * The search, on a page of its own over the display: one looks for a card among pictures, which take all the room there is.
 * It is closed, with nothing in it, until one opens it.
 */
function Search({ language }: { language: Language }) {
	const title = t(language, "searchCard");
	return (
		<dialog id="search" class="live-search" aria-labelledby="search-title">
			<DialogHead id="search" title={title} language={language}>
				<form class="search">
					<SearchField
						placeholder={title}
						language={language}
						hx-get="/live/search"
						hx-target="#results"
						hx-swap="innerHTML scroll:top"
						hx-trigger="opened, input delay:150ms"
						hx-sync="this:replace"
					/>
				</form>
			</DialogHead>
			<div id="results" class="live-results" />
		</dialog>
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
				{/* Any picture beside the one shown is one more for the child to make sense of: the others wait, closed. */}
				<div class="live-menus">
					<section id="favourites" class="live-menu" aria-label={t(language, "favourites")} hidden>
						<Favourites cards={favourites} />
					</section>
				</div>
				<Search language={language} />
				<div class="live-controls">
					<div class="live-tools">
						{favourites.length > 0 && (
							<Tool icon="favourite" label={t(language, "favourites")} data-menu="favourites" aria-expanded="false" />
						)}
						<Tool icon="search" label={t(language, "search")} data-open="search" aria-haspopup="dialog" />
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
