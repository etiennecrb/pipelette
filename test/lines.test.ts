// The cards a parent asks for, typed or said in one go, as plain code reads them: a word is a card, a sentence about
// someone is a picture they have in mind, with the words one says to the child.
import "./instance.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { speech } from "../src/shared/speech/index.ts";
import type { Line } from "../src/shared/speech/language.ts";

/** What `text` asks for: each card's words, with the picture described after a colon. */
const read = (text: string, before: readonly Line[] = []): string[] =>
	speech("fr")
		.lines(text, before)
		.map(({ label, scene }) => (scene === undefined ? label : `${label}: ${scene}`));

const TEXTS: Record<string, [text: string, ...cards: string[]][]> = {
	"a word is a card, without its article": [
		["boulangerie", "boulangerie"],
		["La boulangerie", "boulangerie"],
		["l’école", "école"],
		["de l'eau", "eau"],
		["des pommes de terre", "pommes de terre"],
		["Attends !", "attends"],
		["« boulangerie »", "boulangerie"],
		["le père Noël", "père Noël"],
		["Un cadeau, Noël", "cadeau", "Noël"],
		["  ", ...[]],
		["b", ...[]],
	],
	"what one says is kept as it is": [
		["se brosser les dents", "se brosser les dents"],
		["s'habiller", "s'habiller"],
		["chez le médecin", "chez le médecin"],
		["mets tes chaussures", "mets tes chaussures"],
		["sauter dans les flaques", "sauter dans les flaques"],
		["jouer avec papa", "jouer avec papa"],
		["il pleut", "il pleut"],
		["il fait nuit", "il fait nuit"],
		["on va chez le dentiste", "aller chez le dentiste"],
		["on prend le bus", "prendre le bus"],
	],
	"several are told apart by commas, lines and words": [
		["la boulangerie, le bus", "boulangerie", "bus"],
		["boulangerie\npharmacie\n", "boulangerie", "pharmacie"],
		["- boulangerie\n- le bus", "boulangerie", "bus"],
		["le bus et le train", "bus", "train"],
		["manger, boire et dormir", "manger", "boire", "dormir"],
		["le bus puis le train et ensuite la gare", "bus", "train", "gare"],
		["se brosser les dents et se coucher", "se brosser les dents", "se coucher"],
		["le bus, le bus, Bus", "bus"],
		["La boulangerie. Le bus.", "boulangerie", "bus"],
	],
	"one thing done to two others is one card": [
		["mettre son manteau et ses bottes", "mettre son manteau et ses bottes"],
		["acheter du pain et du lait, le bus", "acheter du pain et du lait", "bus"],
	],
	"what one says around the list is left out": [
		["Je voudrais la boulangerie et puis le bus", "boulangerie", "bus"],
		["euh, alors, il me faudrait une carte pour le dentiste", "dentiste"],
		["il faut se laver les mains", "se laver les mains"],
		["Ajoute la piscine, et aussi le parc", "piscine", "parc"],
		["une carte postale", "carte postale"],
	],
	"a sentence about someone is one picture, with the words to say for it": [
		["elle fait du toboggan au parc", "faire du toboggan: elle fait du toboggan au parc"],
		["une carte où elle fait du toboggan au parc", "faire du toboggan: elle fait du toboggan au parc"],
		["Il saute dans les flaques", "sauter dans les flaques: Il saute dans les flaques"],
		["elle se lave les mains avec du savon", "se laver les mains: elle se lave les mains avec du savon"],
		["papa lit une histoire", "lire une histoire: papa lit une histoire"],
		["elle va dormir chez mamie", "dormir chez mamie: elle va dormir chez mamie"],
		["elle dit merci à la boulangère", "dire merci à la boulangère: elle dit merci à la boulangère"],
		["elle joue au ballon avec papi", "jouer au ballon: elle joue au ballon avec papi"],
		["un enfant qui pleure", "pleurer: un enfant qui pleure"],
		["un ours avec un chapeau rouge", "ours: un ours avec un chapeau rouge"],
		["une carte avec un chien et un chat", "chien et un chat: un chien et un chat"],
		["papa la prend en photo", "la prendre en photo: papa la prend en photo"],
		[
			"elle fait du toboggan au parc, avec un bonnet rouge, le bus",
			"faire du toboggan: elle fait du toboggan au parc, avec un bonnet rouge",
			"bus",
		],
	],
	"words and pictures go together": [
		[
			"la boulangerie, le bus, et une carte où elle fait du toboggan au parc",
			"boulangerie",
			"bus",
			"faire du toboggan: elle fait du toboggan au parc",
		],
		["elle mange une glace, elle court", "manger une glace: elle mange une glace", "courir: elle court"],
	],
};

for (const [name, texts] of Object.entries(TEXTS)) {
	test(name, () => {
		for (const [text, ...cards] of texts) {
			assert.deepEqual(read(text), cards, text);
		}
	});
}

test("what someone does becomes what one says to the child", () => {
	const VERBS = `joue > jouer, mange > manger, crie > crier, essuie > essuyer, balaie > balayer, nettoie > nettoyer,
		appelle > appeler, jette > jeter, achète > acheter, lève > lever, promène > promener, enlève > enlever,
		sèche > sécher, répète > répéter, ouvre > ouvrir, offre > offrir, cueille > cueillir, finit > finir,
		applaudit > applaudir, dit > dire, lit > lire, écrit > écrire, rit > rire, sourit > sourire, conduit > conduire,
		construit > construire, boit > boire, voit > voir, croit > croire, s'assoit > s'asseoir, dort > dormir,
		s'endort > s'endormir, sort > sortir, part > partir, sent > sentir, court > courir, attend > attendre,
		descend > descendre, prend > prendre, répond > répondre, perd > perdre, met > mettre, vient > venir,
		tient > tenir, suit > suivre, fait > faire, va > aller, a > avoir, est > être, se lave > se laver,
		s'habille > s'habiller`;
	for (const pair of VERBS.split(",")) {
		const [does = "", infinitive] = pair.trim().split(" > ");
		assert.deepEqual(read(`elle ${does}`), [`${infinitive}: elle ${does}`]);
	}
});

test("what is written after a list goes on with it, and leaves it as it was", () => {
	const [bus] = speech("fr").lines("le bus");
	const slide = { said: "le toboggan", label: "glisser", scene: "elle glisse" };
	assert.ok(bus !== undefined);
	assert.deepEqual(speech("fr").lines("avec un bonnet, le parc", [bus, slide]), [
		bus,
		{ said: "le toboggan, avec un bonnet", label: "glisser", scene: "elle glisse, avec un bonnet" },
		{ said: "le parc", label: "parc" },
	]);
	assert.deepEqual(read("le bus", [bus]), ["bus"], "what is there already is not there twice");
});
