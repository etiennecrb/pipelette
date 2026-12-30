// The live display's routes. They reach the bank, the transcription and the matcher, and nothing that generates: a
// test follows these imports.

import type { Hono } from "hono";
import { activeCards, type Card, cardInBank, isInBank } from "../../bank/bank.ts";
import { pictureOf } from "../../bank/pictures.ts";
import { LimitReached, type Spending } from "../../bank/spending.ts";
import { countUse, mostUsed } from "../../bank/uses.ts";
import type { ChatSetting, Provider, TranscriptionSetting } from "../../config.ts";
import type { Database } from "../../db/database.ts";
import { hear } from "../../live/hearing.ts";
import { type Match, Matcher } from "../../live/match.ts";
import { Meaning } from "../../live/meaning.ts";
import type { Unmatched } from "../../live/unmatched.ts";
import { ProviderFailed, type Send } from "../../shared/request.ts";
import { compared, finder, type SpokenLanguage, speech } from "../../shared/speech/index.ts";
import { Found, LivePage, Stage } from "../../ui/live.tsx";
import { type Env, idOf, page, pathId, sendPicture } from "../http.ts";

export type LiveServices = {
	db: Database;
	spending: Spending;
	transcription: Provider<TranscriptionSetting>;
	matcher: Provider<ChatSetting>;
	unmatched: Unmatched;
	send?: Send | undefined;
};

/** The active card each favourite's word leads to: a word that leads nowhere is left out. */
function favouriteCards(cards: readonly Card[], words: readonly string[], language: SpokenLanguage): Card[] {
	const byWord = new Map(cards.flatMap((card) => card.aliases.map((alias) => [compared(alias, language), card])));
	const found = words.map((word) => byWord.get(compared(word, language)));
	return [...new Set(found.filter((card) => card !== undefined))];
}

/** How many of the cards one uses most come before all the others, in the search. */
const MOST_USED = 12;

export function liveRoutes(app: Hono<Env>, services: LiveServices): void {
	const { db, spending, transcription, matcher, unmatched, send } = services;
	// The fake never finds one: a made-up meaning would show a wrong card.
	const meaning = typeof matcher === "object" ? new Meaning(matcher, send) : undefined;
	/** The made-up transcription hears each card's word in turn. */
	let turn = 0;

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
				favourites={favouriteCards(activeCards(db), settings.quickButtons, settings.spokenLanguage)}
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
		const heard = await hear({ spending, transcription, send }, new Uint8Array(await c.req.arrayBuffer()), {
			language,
			vocabulary: cards.flatMap(({ aliases }) => aliases),
			made: () => (cards.length === 0 ? "" : (cards[turn++ % cards.length]?.label ?? "")),
		});
		const match = await cardsFor(heard, cards, language);
		if (match === undefined) {
			unmatched.add(heard);
		} else {
			countUse(db, match.cards);
		}
		c.header("Cache-Control", "no-store");
		return c.json({
			heard,
			html: match === undefined ? null : String(<Stage match={match} settings={settings} />),
		});
	});

	/** Shows one card, chosen among the favourites or in the search. */
	app.post("/live/cards/:id", (c) => {
		const card = cardInBank(db, pathId(c));
		countUse(db, [card]);
		c.header("Cache-Control", "no-store");
		return c.html(<Stage match={{ cards: [card] }} settings={c.get("settings")} />);
	});

	app.get("/live/search", (c) => {
		const language = c.get("language");
		const query = (c.req.query("q") ?? "").trim();
		const cards = activeCards(db);
		c.header("Cache-Control", "no-store");
		if (query === "") {
			// With no more cards than that, one sees them all at once.
			const most = cards.length > MOST_USED ? mostUsed(db, cards, MOST_USED) : [];
			return c.html(<Found cards={cards} most={most} nothing="bankEmptyTitle" language={language} />);
		}
		const finds = finder(query, c.get("settings").spokenLanguage);
		// What is called so comes before what only has it among its other words.
		const named = cards.filter(({ label }) => finds([label]));
		const found = new Set([...named, ...cards.filter(({ aliases }) => finds(aliases))]);
		return c.html(<Found cards={[...found]} nothing="searchNothing" language={language} />);
	});

	/** An approved card's picture, and no other: a candidate nobody approved is not served here. */
	app.get("/live/pictures/:id", (c) => {
		const id = idOf(c.req.param("id"));
		const approved = id !== undefined && isInBank(db, id);
		return sendPicture(c, approved ? pictureOf(db, id) : undefined);
	});
}
