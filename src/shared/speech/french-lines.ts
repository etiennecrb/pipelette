// What a parent types, or says in one go, read as a list of cards by plain code: at once, for nothing, and the same way
// each time. A word is a card to have ideas for. A sentence about someone is a picture they have in mind, whose card
// still needs the words one says to the child: "elle fait du toboggan au parc" is "faire du toboggan". They look the
// list over before anything is drawn, so a line read the wrong way costs them a correction, and no more.

import { isSameLine, type Line } from "./language.ts";

/** What ends a card and starts the next: a comma, a line, "puis", or "et" before what is plainly another card. */
const BETWEEN =
	/[\n;]+|[,.!?…]+(?=\s|$)|\s+(?:et\s+)?(?:puis|ensuite)\s+|\s+et\s+(?=(?:euh+\s+)?(?:aussi|(?:une|la)\s+(?:carte|image))\s)/iu;

/** What one says before a card, several times over: "euh, alors, il me faudrait la boulangerie". */
const BEFORE = new RegExp(
	`^(?:${[
		"[-–—•*]\\s*",
		"\\d+[.)]\\s+",
		"(?:et|puis|ensuite|aussi|alors|donc|bon|ben|euh+|hum+|voilà|ajoute|dessine)(?:\\s+|$)",
		"(?:je\\s+(?:veux|voudrais)|j['’]aimerais|j['’]ai\\s+besoin|il\\s+y\\s+a)\\s+(?:de\\s+(?=l|la\\s|une?\\s)|d['’](?=une?\\s))?",
		"il\\s+(?:me\\s+|nous\\s+)?(?:faut|faudrait|manque)\\s+",
		"(?:fais|dessine|ajoute|mets)[- ]moi\\s+",
	].join("|")})`,
	"iu",
);
/** "Une carte pour le dentiste" is "dentiste", and "une carte où elle court" or "avec un chat" is the picture of that. */
const CARD = /^(?:une|la)\s+(?:autre\s+)?(?:carte|image)\s+(?:où\s+|(avec)\s+|pour\s+|(?=d['’]|de\s|du\s|des\s))/iu;
const ARTICLE = /^(?:(?:le|la|les|un|une|du|des)\s+|(?:de\s+)?(?:la\s+|l['’]\s*))/iu;

/** The weather and the time have no one in them. */
const NOBODY = /^il\s+(?:pleut|neige|fait\s+(?:nuit|jour|noir|sombre|froid|chaud|beau|frais))(?=\s|$)/iu;
/** Who a sentence is about: one describes the child as "elle" or "il", and says "on" to them. */
const SOMEONE =
	/^(?:elles?|ils?|iel|papa|maman|mamie|mamy|papi|papy|nounou|tata|tonton|(?:ma|mon|notre)\s+(?:fille|fils|enfant))\s+(?=\p{L})/iu;
const PERSON =
	/^(?:une?|le|la|l['’])\s*(?:petite?\s+)?(?:enfant|fille|fillette|garçon|bébé|dame|monsieur|femme|homme)\s+qui\s+/iu;
const ONE = /^on\s+(?=\p{L})/iu;
/** More words than this tell a picture rather than name a card. */
const NAME_MAX = 6;
/** What starts with something to do, such as "mettre", and what says to what it is done, which "panier" does not. */
const TO_DO = "^(?:s['’]|se\\s+)?\\p{L}+(?:er|ir|re|oir)";
const DOES = new RegExp(`${TO_DO}(?=\\s|$)`, "iu");
const DOES_IT_TO = new RegExp(`${TO_DO}\\s+\\p{L}`, "iu");
/** What goes on with the picture before it, after a comma. */
const GOES_ON =
	/^(?:avec|sans|dans|devant|derrière|sous|sur|chez|pendant|près|à|au|aux|en|et|qui|assise?|debout|couchée?|habillée?)\s/iu;
/** Where, when and with whom: the words said to the child stop before it, once they say enough. */
const AROUND =
	/\s+(?:(?:avec|sans|dans|devant|derrière|sous|sur|chez|pendant|près|pour|en|au|à\s+la)\s+|(?:à\s+l|chez\s+l|dans\s+l)['’])/giu;

/** What someone does, as one says it to the child: each ending with the infinitive's, the exceptions first. */
const INFINITIVES: readonly (readonly [RegExp, string])[] = [
	[/^ne$/, "ne"],
	[/^(?:va|vont)$/, "aller"],
	[/^(?:a|ont)$/, "avoir"],
	[/^(?:est|sont)$/, "être"],
	[/^veut$/, "vouloir"],
	[/^peut$/, "pouvoir"],
	[/^doit$/, "devoir"],
	[/^sait$/, "savoir"],
	[/f(?:ait|ont)$/, "faire"],
	[/met$/, "mettre"],
	[/boit$/, "boire"],
	[/voit$/, "voir"],
	[/croit$/, "croire"],
	[/reçoit$/, "recevoir"],
	[/ass(?:oit|ied)$/, "asseoir"],
	[/^suit$/, "suivre"],
	[/(^d|^red|^l|^r|^sour|cr|u)it$/, "$1ire"],
	[/it$/, "ir"],
	[/dort$/, "dormir"],
	[/sort$/, "sortir"],
	[/part$/, "partir"],
	[/^sent$/, "sentir"],
	[/court$/, "courir"],
	[/ient$/, "enir"],
	[/([aeo][nr]d)$/, "$1re"],
	[/((?:ou|o)(?:v|ff)r)e$/, "$1ir"],
	[/ueille$/, "ueillir"],
	[/^achète$/, "acheter"],
	[/^jette$/, "jeter"],
	[/elle$/, "eler"],
	[/è([lmnsv])e$/, "e$1er"],
	[/è(ch|g|r|t)e$/, "é$1er"],
	[/([auo])ie$/, "$1yer"],
	[/([^é])e(?:nt)?$/, "$1er"],
];
function infinitive(verb: string): string {
	const [ending, instead] = INFINITIVES.find(([pattern]) => pattern.test(verb)) ?? [];
	return ending === undefined || instead === undefined ? verb : verb.replace(ending, instead);
}

/** What is done, with the little words before it: "se lave", "la prend". */
const DONE = /^((?:(?:se|le|la|les|lui|leur|nous|y|en)\s+|[slmt]['’])*)(\S+)(.*)$/isu;

/** `words` up to where, when or with whom. What is done keeps enough of it to be told from another card. */
function shortened(words: string, isDone: boolean): string {
	const [own = words] = words.split(",");
	const enough = [...own.matchAll(AROUND)].find(({ index }) => {
		const [, before = ""] = DONE.exec(own) ?? [];
		return !isDone || own.slice(before.length, index).split(/\s+/).length > 2;
	});
	return own.slice(0, enough?.index).trim();
}

/** The words for `scene` that one says to the child: what is done, without who does it, nor where. */
function wordsFor(scene: string): string {
	const done = scene.replace(PERSON, "").replace(SOMEONE, "").replace(ONE, "");
	if (done === scene) {
		return shortened(scene.replace(ARTICLE, ""), DOES.test(scene));
	}
	const [, before = "", verb = "", rest = ""] = DONE.exec(done) ?? [];
	// "Elle va dormir" is only about to: the child is told "dormir".
	const next = rest.trim();
	return shortened(verb === "va" && DOES.test(next) ? next : `${before}${infinitive(verb)}${rest}`, true);
}

const isLong = (text: string) => text.split(/\s+/).length > NAME_MAX;
const isScene = (text: string): boolean =>
	SOMEONE.test(text) || PERSON.test(text) || (/\savec\s/iu.test(text) && !DOES.test(text)) || named(text).some(isLong);

/** Two names joined by "et" are two cards, and one thing done to two others is one. */
function named(text: string): string[] {
	const found: string[] = [];
	for (const one of text.split(/\s+et\s+/iu)) {
		const last = found.at(-1);
		if (last !== undefined && DOES_IT_TO.test(last) && !DOES.test(one)) {
			found[found.length - 1] = `${last} et ${one}`;
		} else {
			found.push(one);
		}
	}
	return found;
}

/** The start of a phrase, where a phone writes a capital by itself: "Le bus" is "bus", but "un cadeau, Noël" is "Noël". */
const STARTS = /(?:^|[\n.!?…])\s*$/;

export function lines(text: string, before: readonly Line[] = []): Line[] {
	const found = [...before];
	const add = (line: Line) => {
		if (line.label.length > 1 && !found.some((one) => isSameLine(one, line))) {
			found.push(line);
		}
	};
	let at = 0;
	for (const piece of text.split(BETWEEN)) {
		at = text.indexOf(piece, at);
		const small = (label: string) =>
			STARTS.test(text.slice(0, at)) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
		let said = piece.trim();
		for (let left = said.replace(BEFORE, ""); left !== said; left = said.replace(BEFORE, "")) {
			said = left.trim();
		}
		const [, shows] = CARD.exec(said) ?? [];
		const told = said.replace(CARD, "").replace(/^[«»"“”\s]+|[«»"“”\s]+$/gu, "");
		const last = found.at(-1);
		if (last?.scene !== undefined && GOES_ON.test(told)) {
			found[found.length - 1] = { ...last, said: `${last.said}, ${told}`, scene: `${last.scene}, ${told}` };
		} else if (told.length < 2) {
			// Nothing yet: someone is typing.
		} else if (NOBODY.test(told)) {
			add({ said, label: small(told) });
		} else if (ONE.test(told)) {
			add({ said, label: wordsFor(told) });
		} else if (shows !== undefined || isScene(told)) {
			add({ said, label: small(wordsFor(told)), scene: told });
		} else {
			for (const one of named(told)) {
				add({ said: one, label: small(one.replace(ARTICLE, "")) });
			}
		}
	}
	return found;
}
