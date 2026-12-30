// The matcher on what an adult says to a child, in French, against the bank of the starter and its abstract words. A
// third and more of the phrases must show nothing: a wrong picture is worse than none.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Kind } from "../src/bank/bank.ts";
import { Matcher } from "../src/live/match.ts";
import { starterConcepts } from "../src/recipe/recipes.ts";
import { compared, finder, speech } from "../src/shared/speech/index.ts";

/** The abstract words a family adds itself, each with the ways it is said. */
const ABSTRACT: Record<string, string[]> = {
	stop: ["arrête", "arrêtez"],
	attendre: ["attends", "attendez"],
	encore: [],
	fini: ["c'est fini", "terminé"],
	aide: ["aide-moi", "besoin d'aide"],
	non: [],
	oui: [],
	maintenant: ["tout de suite"],
	après: ["plus tard"],
	doucement: ["moins fort"],
	avant: [],
};

type Card = { id: number; label: string; kind: Kind; aliases: string[] };
const cards: Card[] = [
	...starterConcepts("fr"),
	...Object.entries(ABSTRACT).map(([label, aliases]) => ({ label, aliases, kind: "core" as const })),
].map(({ label, kind, aliases }, index) => ({ id: index + 1, label, kind, aliases: [label, ...aliases] }));
const matcher = new Matcher(cards, speech("fr"));

/** What `phrase` shows: the labels in order, with `>` between two frames. */
function shown(phrase: string): string {
	const match = matcher.match(phrase);
	if (match === undefined) {
		return "nothing";
	}
	const labels = match.cards.map(({ label }) => label);
	return match.split === undefined
		? labels.join(" + ")
		: `${labels.slice(0, match.split).join(" + ")} > ${labels.slice(match.split).join(" + ")}`;
}

const PHRASES: Record<string, [phrase: string, expected: string][]> = {
	"one thing said shows its card, whatever is around it": [
		["après on va à la piscine", "piscine"],
		["Allez, mets tes chaussures !", "mettre ses chaussures"],
		["mets vite tes chaussures s'il te plaît", "mettre ses chaussures"],
		["on va se laver les mains", "se laver les mains"],
		["Lave-toi bien les mains", "se laver les mains"],
		["il faut te brosser les dents maintenant", "se brosser les dents"],
		["C’EST L’HEURE DE DORMIR", "dormir"],
		["allez, au lit mon cœur", "dormir"],
		["tu veux boire de l'eau ?", "boire"],
		["est-ce que tu as soif ?", "boire"],
		["à table !", "manger"],
		["donne-moi la main pour traverser", "donner la main"],
		["on va dire au revoir à la maîtresse", "dire au revoir"],
		["viens me faire un gros câlin", "faire un câlin"],
		["demain il y a école", "école"],
		["on monte en voiture", "voiture"],
		["n'oublie pas de te laver les mains", "se laver les mains"],
		["on ira au parc plus tard", "parc"],
		["je te lis une histoire ce soir", "lire une histoire"],
		["l'eau du bain est chaude", "bain"],
		["on va à la boulangerie", "boulangerie"],
		["on prend le train demain", "la gare"],
		["on va voir les vaches", "regarder les vaches"],
		["dimanche on va à la ferme", "la ferme"],
		["allez, mets la table", "mettre la table"],
		["mouche ton nez", "se moucher"],
		["regarde, il neige !", "jouer dans la neige"],
		["on va prendre le bus", "bus"],
	],
	"several things show in the order spoken, three at most": [
		["mets tes chaussures et ton manteau", "mettre ses chaussures + mettre son manteau"],
		[
			"mets ton manteau, tes chaussures et ton pyjama",
			"mettre son manteau + mettre ses chaussures + mettre son pyjama",
		],
		["ce matin c'est école et cantine", "école + cantine"],
		["on range, on se lave les mains, on mange et on va au parc", "ranger + se laver les mains + manger"],
		["on va à l'école, à l'école !", "école"],
	],
	"an order said shows two frames": [
		["d'abord on se lave les mains, après on mange", "se laver les mains > manger"],
		["d'abord tu ranges après tu joues", "ranger > jouer"],
		["on se brosse les dents puis au lit", "se brosser les dents > dormir"],
		["on mange, ensuite on va au parc", "manger > parc"],
		["on va manger mais d'abord on se lave les mains", "se laver les mains > manger"],
		["avant de manger on se lave les mains", "se laver les mains > manger"],
		["après le bain on lit une histoire", "bain > lire une histoire"],
		["on met son pyjama et après on lit une histoire", "mettre son pyjama > lire une histoire"],
		["on mange et après, dodo !", "manger > dormir"],
		["on va au parc et après à la maison", "parc > maison"],
		["on mange, après dodo", "manger > dormir"],
		["on mange après le bain", "bain > manger"],
		["allez, après le bain on lit une histoire", "bain > lire une histoire"],
		["on lit une histoire, après le bain", "lire une histoire + bain"],
	],
	"stop and wait always win, and show alone": [
		["stop tu fais une bêtise là", "stop"],
		["stop ! on ne va pas à la piscine", "stop"],
		["attends, mets tes chaussures", "attendre"],
		["on va au parc, attends-moi", "attendre"],
		["arrête de jouer", "stop"],
		["on ne traverse pas, attends", "attendre"],
		["on ne court pas stop", "stop"],
		["on court pas stop", "stop"],
		["ne bouge plus attends", "attendre"],
		["stop ne traverse pas", "stop"],
	],
	"an abstract word shows only when nothing more concrete is said": [
		["encore ?", "encore"],
		["tu veux encore jouer ?", "jouer"],
		["c'est fini", "fini"],
		["la piscine c'est fini", "fini"],
		["fini de jouer, on va manger", "manger"],
		["quand tu as fini on va au parc", "parc"],
		["dès que c'est fini on rentre à la maison", "maison"],
		["on va au parc dès que tu as fini", "parc"],
		["quand c'est fini avec elle", "fini"],
		["doucement !", "doucement"],
		["non non non", "non"],
		["tu as besoin d'aide ?", "aide"],
		["oui on va à la maison", "maison"],
	],
	"a thing denied shows nothing": [
		["on ne va pas à la piscine aujourd'hui", "nothing"],
		["on va pas au parc", "nothing"],
		["pas de voiture aujourd'hui", "nothing"],
		["on ne va plus à la cantine", "nothing"],
		["il n'y a pas d'école demain", "nothing"],
		["on ne va ni au parc ni à la piscine", "nothing"],
		["on ne va pas à la piscine ou au parc", "nothing"],
		["la piscine, on n'y va pas", "nothing"],
		["la piscine, pas aujourd'hui", "nothing"],
		["le manteau, tu ne le mets pas", "nothing"],
		["mets ton manteau, on n'est pas en avance", "mettre son manteau"],
		["on part sans doudou", "nothing"],
		["ce n'est pas fini", "nothing"],
		["n'attends pas", "nothing"],
		["attends pas", "nothing"],
		["tu ne dois pas attendre", "nothing"],
		["quand on ne va pas au parc", "nothing"],
		["si tu ne dors pas on ne va pas à la piscine", "nothing"],
		["on ne mange pas, après la sieste non plus", "nothing"],
		["il ne faut jamais jouer sur la route", "nothing"],
		["on ne peut pas aller à l'école le dimanche", "nothing"],
		["on ne va pas à la piscine, on va au parc", "parc"],
		["on ne va pas à la piscine mais au parc", "parc"],
	],
	"a thing done, or a word that means something else, shows nothing": [
		["tu as bien dormi ?", "nothing"],
		["j'ai mal dormi, passe-moi le café", "nothing"],
		["tu as bien mangé à midi ?", "nothing"],
		["il a bu tout son verre", "nothing"],
		["on a joué dehors", "nothing"],
		["regarde le bois là-bas", "nothing"],
		["tu as du chocolat sur la joue", "nothing"],
		["je t'attends en bas", "nothing"],
		["on va dans la salle à manger", "nothing"],
		["ferme la porte", "nothing"],
		["ferme les yeux", "nothing"],
		["ta veste est par terre", "nothing"],
		["ne mets pas la table", "nothing"],
		["il ne neige pas", "nothing"],
		["où est ton maillot de bain ?", "nothing"],
		["la machine s'arrête toute seule", "nothing"],
		["j'ai oublié mes clés au bureau", "nothing"],
		["il fait beau ce matin", "nothing"],
		["quand tu es content on est content", "nothing"],
		["dès que papi arrive on lui montre", "nothing"],
		["hier elle a bien dormi chez mamie", "nothing"],
		["tu me passes le sel s'il te plaît", "nothing"],
		["", "nothing"],
		["… !", "nothing"],
	],
};

for (const [behaviour, phrases] of Object.entries(PHRASES)) {
	test(behaviour, () => {
		assert.deepEqual(
			phrases.map(([phrase]) => [phrase, shown(phrase)]),
			phrases,
		);
	});
}

test("the phrases are fifty at least, and a third of them show nothing", () => {
	const all = Object.values(PHRASES).flat();
	const nothing = all.filter(([, expected]) => expected === "nothing");
	assert.ok(all.length >= 50, `${all.length}`);
	assert.ok(nothing.length * 3 >= all.length, `${nothing.length} of ${all.length}`);
});

test("spelling, case, accents and apostrophes make no difference, but a past form does", () => {
	assert.equal(compared("METS TES CHAUSSURES", "fr"), compared("mets ses chaussures", "fr"));
	assert.equal(compared("à l’École", "fr"), compared("a l'ecole", "fr"));
	assert.notEqual(compared("mangé", "fr"), compared("mange", "fr"));
	assert.equal(compared("…!", "fr"), "");
});

test("what is left to understand has nothing denied, and no card whose own words were turned down", () => {
	const left = matcher.left("on ne va pas à la piscine, on va au jardin");
	assert.equal(left?.said, "on va au jardin");
	const labels = left?.cards.map(({ label }) => label) ?? [];
	assert.ok(labels.includes("parc") && !labels.includes("piscine") && !labels.includes("encore"));
	assert.equal(matcher.left("on ne va pas au jardin"), undefined);
	assert.ok(!matcher.left("donne à manger au chat")?.cards.some(({ label }) => label === "manger"));
});

test("the longest alias wins over a shorter one inside it", () => {
	const bank = [
		{ id: 1, label: "histoire", kind: "object" as const, aliases: ["histoire"] },
		{ id: 2, label: "lire une histoire", kind: "action" as const, aliases: ["lire une histoire"] },
	];
	const match = new Matcher(bank, speech("fr")).match("on va lire une histoire");
	assert.deepEqual(
		match?.cards.map(({ id }) => id),
		[2],
	);
});

test("a phrase as long as a page is read at once", () => {
	const start = performance.now();
	matcher.match("après on va à la piscine et on mange ".repeat(200));
	assert.ok(performance.now() - start < 500);
});

test("what one types finds a name by the start of its words, in any order, with no accent nor article to mind", () => {
	const names = ["se brosser les dents", "la télé", "gare", "un œuf", "manger", "mettre ses chaussures", "l'école"];
	const found = (typed: string) => names.filter((name) => finder(typed, "fr")([name]));
	assert.deepEqual(found("dent bross"), ["se brosser les dents"]);
	assert.deepEqual(found("brosser tes d"), ["se brosser les dents"], "said to the child");
	assert.deepEqual(found("tele"), ["la télé"]);
	assert.deepEqual(found("OEUF"), ["un œuf"]);
	assert.deepEqual(found("la gare"), ["gare"]);
	assert.deepEqual(found("ecole"), ["l'école"]);
	assert.deepEqual(found("ma"), ["manger"], "a word on its way, and not the article it could be");
	assert.deepEqual(found("ussures"), [], "nor what is in the middle of one");
	assert.deepEqual(found(" "), names);
	assert.deepEqual(found("?"), []);
	assert.ok(!finder("brosser gare", "fr")(names), "all of them in one name");
});
