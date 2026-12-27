// The live display's routes. They reach the bank, the transcription and the matcher, and nothing that generates: a
// test follows these imports.

import type { Hono } from "hono";
import { activeCards, type Card, cardOf, isInBank } from "../../bank/bank.ts";
import { pictureOf } from "../../bank/pictures.ts";
import { Refused } from "../../bank/refused.ts";
import { LimitReached, type Spending } from "../../bank/spending.ts";
import type { ChatSetting, Provider, TranscriptionSetting } from "../../config.ts";
import type { Database } from "../../db/database.ts";
import { type Match, Matcher } from "../../live/match.ts";
import { Meaning } from "../../live/meaning.ts";
import { readRecording } from "../../live/recording.ts";
import { highestCost, transcribe } from "../../live/transcribe.ts";
import type { Unmatched } from "../../live/unmatched.ts";
import { ProviderFailed, type Send } from "../../shared/request.ts";
import { compared, type SpokenLanguage, speech } from "../../shared/speech/index.ts";
import { LivePage, SearchResults, Stage } from "../../ui/live.tsx";
import { type Env, idOf, page, sendPicture } from "../http.ts";

export type LiveServices = {
	db: Database;
	spending: Spending;
	transcription: Provider<TranscriptionSetting>;
	matcher: Provider<ChatSetting>;
	unmatched: Unmatched;
	send?: Send | undefined;
};

/** The active card each quick button's word leads to: a word that leads nowhere has no button. */
function quickCards(cards: readonly Card[], words: readonly string[], language: SpokenLanguage): Card[] {
	const byWord = new Map(cards.flatMap((card) => card.aliases.map((alias) => [compared(alias, language), card])));
	const found = words.map((word) => byWord.get(compared(word, language)));
	return [...new Set(found.filter((card) => card !== undefined))];
}

const SEARCH_MAX = 12;

export function liveRoutes(app: Hono<Env>, services: LiveServices): void {
	const { db, spending, transcription, matcher, unmatched, send } = services;
	// The fake never finds one: a made-up meaning would show a wrong card.
	const meaning = typeof matcher === "object" ? new Meaning(matcher, send) : undefined;
	/** The fake hears each card's word in turn. */
	let turn = 0;

	async function hear(bytes: Uint8Array<ArrayBuffer>, cards: readonly Card[], language: SpokenLanguage) {
		const recording = readRecording(bytes);
		if (recording === undefined) {
			throw new Refused("recordingWrong");
		}
		if (transcription === undefined) {
			throw new Refused("transcriptionNone");
		}
		if (transcription === "fake") {
			return cards.length === 0 ? "" : (cards[turn++ % cards.length]?.label ?? "");
		}
		const vocabulary = cards.flatMap(({ aliases }) => aliases);
		try {
			const most = highestCost(transcription, recording);
			const { text } = await spending.pay("transcription", transcription.model, most, () =>
				transcribe(transcription, { recording, language, vocabulary }, send),
			);
			return text;
		} catch (error) {
			if (!(error instanceof ProviderFailed)) {
				throw error;
			}
			console.error("a phrase was not transcribed", error.message);
			throw new Refused("hearFailed");
		}
	}

	/** The cards for what was heard: those with its words, at once, or else those that mean it. */
	async function cardsFor(
		heard: string,
		cards: readonly Card[],
		language: SpokenLanguage,
	): Promise<Match<Card> | undefined> {
		const words = new Matcher(cards, speech(language));
		const match = words.match(heard);
		if (match !== undefined || meaning === undefined) {
			return match;
		}
		const left = words.left(heard);
		if (left === undefined) {
			return undefined;
		}
		try {
			const found = await meaning.find(left.said, left.cards, (most, request) =>
				spending.pay("matcher", meaning.model, most, request),
			);
			return found.length === 0 ? undefined : { cards: found };
		} catch (error) {
			// No answer, a late one or the day's limit: the display changes nothing, as it does for any doubt.
			if (!(error instanceof ProviderFailed || error instanceof LimitReached)) {
				throw error;
			}
			console.error("a phrase was not matched by its meaning", error.message);
			return undefined;
		}
	}

	app.get("/live", (c) => {
		const settings = c.get("settings");
		return page(
			c,
			<LivePage
				language={c.get("language")}
				settings={settings}
				quick={quickCards(activeCards(db), settings.quickButtons, settings.spokenLanguage)}
				hasMicrophone={transcription !== undefined}
			/>,
		);
	});

	// A recording comes in as the body, goes to the transcription, and is dropped. The answer is what was heard, for
	// the parent who asks to see it, and the cards to show, or nothing to change.
	app.post("/live/hear", async (c) => {
		const settings = c.get("settings");
		const language = settings.spokenLanguage;
		const cards = activeCards(db);
		const heard = await hear(new Uint8Array(await c.req.arrayBuffer()), cards, language);
		const match = await cardsFor(heard, cards, language);
		if (match === undefined) {
			unmatched.add(heard);
		}
		c.header("Cache-Control", "no-store");
		return c.json({
			heard,
			html: match === undefined ? null : String(<Stage match={match} settings={settings} />),
		});
	});

	/** One card, for a quick button or one found by the search. */
	app.get("/live/cards/:id", (c) => {
		const id = idOf(c.req.param("id"));
		const card = id === undefined ? undefined : cardOf(db, id);
		if (card === undefined || card.archivedAt !== null) {
			throw new Refused("gone");
		}
		c.header("Cache-Control", "no-store");
		return c.html(<Stage match={{ cards: [card] }} settings={c.get("settings")} />);
	});

	app.get("/live/search", (c) => {
		const language = c.get("settings").spokenLanguage;
		const query = compared(c.req.query("q") ?? "", language);
		const found =
			query === ""
				? []
				: activeCards(db).filter(({ aliases }) =>
						aliases.some((alias) => ` ${compared(alias, language)}`.includes(` ${query}`)),
					);
		c.header("Cache-Control", "no-store");
		return query === ""
			? c.body("")
			: c.html(<SearchResults cards={found.slice(0, SEARCH_MAX)} language={c.get("language")} />);
	});

	/** An approved card's picture, and no other: a candidate nobody approved is not served here. */
	app.get("/live/pictures/:id", (c) => {
		const id = idOf(c.req.param("id"));
		const approved = id !== undefined && isInBank(db, id);
		return sendPicture(c, approved ? pictureOf(db, id) : undefined);
	});
}
