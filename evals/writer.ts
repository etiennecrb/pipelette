// The writer, with nothing drawn: do its scenes have what says the word at a glance, and once a change is asked in words,
// does the scene say it and keep the rest? Run by hand, for it costs money: `npm run evals:writer`. See README.md.

import { command, say } from "../src/cli/terminal.ts";
import { batchOf } from "../src/generate/batches.ts";
import { WANTED } from "../src/generate/harness.ts";
import { FakeImages } from "../src/generate/images/fake.ts";
import { starterFor } from "../src/generate/likeness.ts";
import { ChatWriter } from "../src/generate/writer.ts";
import { showsSomeone } from "../src/recipe/decency.ts";
import { asked, BY, bankOn, drawnBefore, faultsOf, resultOf, sceneOfCandidate } from "./bank.ts";
import { answersOf, inTurn, settle, share } from "./bench.ts";
import { tried } from "./tried.ts";

/** A scene for a word. */
type Idea = { label: string; scene: string; withChild: boolean };
/** The scene once a change was asked for. `revised`: it was written anew, rather than left as it was. */
type Rewritten = { label: string; asked: string; scene: string; revised: boolean };
type Written = { ideas: Idea[]; changes: Rewritten[] };

const USUAL = { times: 1, limit: 0.4 };
/** An idea that never comes, or that the app refuses to draw, is one less to choose from. */
const KEPT = 0.9;
/** A scene that leaves out what the word needs gives a picture that is drawn well and says something else. */
const COMPLETE = 0.9;
const CHANGED = 0.8;

await command(async () => {
	const options = tried("writer", USUAL);
	const { setting, times, has } = options;
	const often = <T extends { label: string }>(all: readonly T[]): T[] =>
		Array.from({ length: times }, () => all.filter(({ label }) => has(label))).flat();
	const [words, pictures] = [often(asked.words), often(asked.changes)];
	const answers = await answersOf("writer", options, async (run): Promise<Written> => {
		const ready = () =>
			bankOn({
				spending: run.spending,
				images: new FakeImages(),
				writer: new ChatWriter(setting),
				reviewer: undefined,
				log: (what, error) => say(`${what}: ${(error as Error).message}`),
			});
		const ideas = await inTurn(words, ({ label, company }) =>
			run.answer(label, async () => {
				const bank = ready();
				const candidates = await resultOf(bank, bank.harness.order({ label, by: BY, wanted: WANTED, company }));
				return candidates.flatMap((candidate): Idea[] => {
					const scene = sceneOfCandidate(bank.db, candidate);
					return scene?.source === "writer" ? [{ label, scene: scene.text, withChild: scene.withCharacter }] : [];
				});
			}),
		);
		/** Each change of a picture, in the one that the change before it gave. */
		const changes = await inTurn(pictures, (changed) =>
			run.answer(changed.label, async () => {
				const { label } = changed;
				const bank = ready();
				const { db, harness } = bank;
				const scenes: Rewritten[] = [];
				let from = drawnBefore(db, changed);
				for (const change of changed.changes) {
					const id = harness.fix(from, BY, [], change.asked);
					const [made] = await resultOf(bank, id);
					const scene = made && sceneOfCandidate(db, made)?.text;
					const revised = batchOf(db, id)?.revised === 1;
					scenes.push({ label, asked: change.asked, scene: scene ?? "", revised });
					from = made?.id ?? from;
				}
				return scenes;
			}),
		);
		return { ideas: ideas.flatMap((one) => one ?? []), changes: changes.flatMap((one) => one ?? []) };
	});

	const ideas = answers.answers.ideas.flatMap(({ label, scene, withChild }) => {
		const word = words.find((one) => one.label === label);
		// Of people that the app does not see in a scene, it says to the models that they are not there.
		const unseen = word?.withoutChild && !withChild && !showsSomeone(scene) ? ["without anyone whom the app sees"] : [];
		return word === undefined ? [] : [{ name: label, scene, faults: [...faultsOf(scene, word), ...unseen] }];
	});
	const changes = answers.answers.changes.flatMap(({ label, asked: name, scene, revised }) => {
		const change = pictures.find((one) => one.label === label)?.changes.find((one) => one.asked === name);
		const left = revised ? [] : ["left as it was"];
		return change === undefined ? [] : [{ name, scene, faults: [...left, ...faultsOf(scene, change)] }];
	});
	for (const { name, scene, faults } of [...ideas, ...changes].filter(({ faults }) => faults.length > 0)) {
		say(`${name}: ${faults.join(", ")}\n             ${scene}`);
	}
	const isRight = ({ faults }: { faults: string[] }) => faults.length === 0;
	// The starter has the first idea of some words. The writer is asked for the others.
	const wanted = words.map(({ label }) => WANTED - (starterFor([label], "fr") === undefined ? 0 : 1));
	const total = (counts: readonly number[]) => counts.reduce((sum, count) => sum + count, 0);
	return settle("writer", answers, {
		...options,
		scores: [
			{ what: "ideas asked for that can be drawn", count: ideas.length, of: total(wanted), atLeast: KEPT },
			{ what: "scenes that say all their word needs", ...share(ideas, isRight), atLeast: COMPLETE },
			{
				what: "changes made, with the rest kept",
				count: changes.filter(isRight).length,
				of: total(pictures.map((one) => one.changes.length)),
				atLeast: CHANGED,
			},
		],
	});
});
