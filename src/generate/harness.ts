// The harness: one click makes a batch, which then runs by itself. The writer makes the scene, the app builds the
// request from the recipe, each picture comes and is checked, one with a fault is drawn once more, and it stops.
// The studio and the command line both use it, on the same rules.
//
// A batch is a few rows that say how far it is, so running it again goes on from there: what stopped it, a restart
// or the daily limit, costs no picture that was received.

import {
	activeCard,
	type Concept,
	changeAliases,
	chosenKind,
	conceptOf,
	describeConcept,
	findConcept,
	hasNoWords,
	type Kind,
	keepConcept,
	labelOf,
} from "../bank/bank.ts";
import { type Bytes, keepPicture, modelPicture, type Picture, withoutMetadata } from "../bank/pictures.ts";
import { Refused } from "../bank/refused.ts";
import { LimitReached, type Spending } from "../bank/spending.ts";
import type { Database } from "../db/database.ts";
import type { Text } from "../i18n.ts";
import { type Remark, remarksOn } from "../recipe/advice.ts";
import { isAboutSwimming, neverWithAChild, showsSomeone, takesClothesOff, undresses } from "../recipe/decency.ts";
import { englishOf, keepEnglish, notInEnglish } from "../recipe/english.ts";
import { meantBy } from "../recipe/kin.ts";
import {
	describePlace,
	hasPlace,
	keepPlace,
	knownPlaces,
	type Place,
	placed,
	placeIn,
	placeNamed,
	places,
	withoutPlace,
	withPlace,
	withPlaceOf,
} from "../recipe/places.ts";
import {
	type Cast,
	castOf,
	changed,
	characterPrompt,
	clothesIn,
	fillScene,
	fixPrompt,
	guardedWith,
	inOrder,
	peopleIn,
	picturePrompt,
	placePrompt,
	relativePrompt,
	relativesIn,
	type Scene,
	SENT_MAX,
	sceneOf,
	withAnyone,
	withCast,
	withRelatives,
	wordsFor,
} from "../recipe/prompt.ts";
import {
	CHILD_TEXTS,
	type Character,
	characterOf,
	characterWith,
	currentRecipe,
	type Recipe,
	ROLES,
	type Role,
	recipeVersion,
	type StarterConcept,
	starterPicture,
	styleOf,
} from "../recipe/recipes.ts";
import { stylePicture } from "../recipe/style.ts";
import { askedOf, keepWording, type Wording, withoutNames, withSentence } from "../recipe/wording.ts";
import { Unreadable } from "../shared/chat.ts";
import { type Language, onOneLine } from "../shared/language.ts";
import { ProviderFailed } from "../shared/request.ts";
import { type SpokenLanguage, speech } from "../shared/speech/index.ts";
import type { Line } from "../shared/speech/language.ts";
import { type Advice, type Assistant, type Draft, NOTE_MAX, TRANSLATED_MAX } from "./assistant.ts";
import {
	type About,
	type Batch,
	batchesOf,
	batchOf,
	type Candidate,
	type Company,
	candidateOf,
	candidateOfPicture,
	candidatesOf,
	companyKept,
	currentScene,
	draftOf,
	isEdit,
	isRedrawn,
	isSuggestion,
	keepScene,
	runningBatches,
	type SceneRow,
	SUGGESTION,
	sceneById,
	scenesOf,
	suggestionOf,
	type Draft as Trial,
} from "./batches.ts";
import { type Checks, type Defect, defectsOf, failed, repairOf } from "./checks.ts";
import type { ImageProvider } from "./images/provider.ts";
import { adultInsteadOf, canRefresh, originOf, ownPlaceOf, starterFor } from "./likeness.ts";
import { pageWith, placePicture } from "./portraits.ts";
import type { Reviewer, ToReview } from "./reviewer.ts";
import { asksForSomeone, type Idea, type Told, type Writer, type Written } from "./writer.ts";

/** How many ideas a person chooses from, each with a scene of its own and one picture. */
export const WANTED = 3;
export const WANTED_MAX = 8;
/** How many proposals a portrait or a place gets: a person chooses among as many pictures everywhere. */
export const PROPOSALS = WANTED;
/** How many of a concept's scenes the writer is shown, to write others. */
const SCENES_SHOWN = 6;
/**
 * How often the writer is asked when nobody can read its answer. A model fails at the shape of one now and then, whatever
 * it is asked, and a card without a scene stops there.
 */
const WRITER_TRIES = 2;
/** The picture that went with a request, unless it was deleted meanwhile, as the drawing of a character is. */
const KEPT_REFERENCE = "(SELECT id FROM pictures WHERE id = :referenceId)";
/** How many requests are out at once, over all batches. */
const AT_ONCE = 4;

/** Runs at most `count` jobs at a time, the others in order. */
export function gate(count: number): <T>(job: () => Promise<T>) => Promise<T> {
	let free = count;
	const waiting: (() => void)[] = [];
	return async (job) => {
		if (free === 0) {
			await new Promise<void>((resolve) => waiting.push(resolve));
		} else {
			free--;
		}
		try {
			return await job();
		} finally {
			const next = waiting.shift();
			if (next === undefined) {
				free++;
			} else {
				next();
			}
		}
	};
}

/** Why a picture or a batch has a problem, in words the interface has. */
function problemOf(error: unknown): Text {
	if (error instanceof Refused) {
		return error.text;
	}
	if (error instanceof ProviderFailed) {
		const texts = {
			key: "problemKey",
			credit: "problemCredit",
			refused: "problemRefused",
			busy: "problemBusy",
			blocked: "problemBlocked",
			unreadable: "problemUnreadable",
			unknown: "problemUnknown",
		} as const;
		return texts[error.failure];
	}
	return "error";
}

/** What a candidate is drawn from, and what it is checked against. */
type Request = Omit<ToReview, "picture" | "language"> & {
	prompt: string;
	pictures: Picture[];
	referenceId: number | null;
	/** Those of `pictures` that show the family and the place, by the words the scene has for them. */
	sent?: ReadonlyMap<string, number>;
};

/** The scene of a family's own place or object, when nobody writes one. */
const PHOTO_SCENE = "The place or the object of the photo, seen from the same angle. The place is empty.";

/** Who is beside the child, in a scene that has nobody there. */
const BESIDE: Record<Role, Wording> = {
	adult: {
		text: "{Adult} is right beside the child and smiles.",
		shown: "{Adult} est juste à côté de l’enfant et sourit.",
	},
	sibling: {
		text: "{Sibling} is right beside the child and does the same.",
		shown: "{Sibling} est juste à côté de l’enfant et fait la même chose.",
	},
};
/** The family's own place, in a scene that describes another in full. */
const OWN_PLACE: Wording = {
	text: "The place is {place}, wherever the words before differ.",
	shown: "Le lieu est {place}, quoi que disent les mots d’avant.",
};

/** Refuses `place` for a picture of `label` with `people` in it, as those there are never drawn in one. */
function drawableIn({ name, description }: Place, label: string, people: People): void {
	const place = `${name}, ${description}`;
	if (neverWithAChild(place) && !neverWithAChild(label)) {
		throw new Refused("placeWithoutChild");
	}
	if (isAboutSwimming(place) && ROLES.some((role) => people[role].length > 0)) {
		throw new Refused("placeWithoutOthers");
	}
}

/** What a batch starts from. */
type NewBatch = {
	conceptId?: number;
	draftId?: number;
	sceneId?: number | null;
	recipeVersion?: number;
	photoId?: number | null;
	parentId?: number;
	company?: Company;
	instruction?: string;
	asked?: string | undefined;
	modelId?: number;
	wanted: number;
	by: string;
};

/** A picture another one is drawn from, with what it shows. */
type Model = { recipe: Recipe; concept: Concept; scene: Scene; modelId: number; starter: StarterConcept | undefined };

export type HarnessOptions = {
	db: Database;
	spending: Spending;
	language: () => SpokenLanguage;
	images: ImageProvider | undefined;
	writer: Writer | undefined;
	reviewer: Reviewer | undefined;
	assistant?: Assistant | undefined;
	/** Told what fails, for the log. */
	log?: (what: string, error: unknown) => void;
};

/** The longest picture or change a person may ask for in their own words. */
export const ASKED_MAX = 600;

/** The people of the family who must be in a picture, by their numbers in the recipe. */
type People = { [role in Role]: readonly number[] };
const NOBODY: People = { adult: [], sibling: [] };
/** Whether a person chose who is with the child in a picture of `label`: a scene without the child has nowhere for them. */
const isPeopled = (label: string, company: Company): boolean =>
	!takesClothesOff(label) && ROLES.some((role) => (company[role] ?? []).length > 0);

/** What a person asks for: a concept alone is enough. */
export type Order = {
	label: string;
	/** The concept, when it is there: its own word may lead to the card of another by now. */
	conceptId?: number;
	by: string;
	wanted?: number;
	/** The scene, when they wrote it or changed it. */
	scene?: { text: string; withCharacter: boolean };
	/** The picture they have in mind, in their own words: one is drawn, and the writer makes its scene. */
	wish?: string | undefined;
	/** Whom they want in the picture, beside those the words name, and where: a photo already says the place. */
	company?: Company;
	/** A photo of their own place or object, which goes to the picture provider. */
	photo?: Bytes;
	/** An abstract word is drawn too: they were told of signs, or they asked for this one picture. */
	isSure?: boolean;
};

export class Harness {
	readonly #db: Database;
	readonly #spending: Spending;
	readonly #language: () => SpokenLanguage;
	readonly #log: (what: string, error: unknown) => void;
	readonly #gate = gate(AT_ONCE);
	/** One batch at a time has its words translated: the next one then finds them. */
	readonly #translator = gate(1);
	readonly #running = new Map<number, Promise<void>>();
	/** What goes on by itself besides the batches. */
	readonly #aside = new Set<Promise<void>>();
	readonly images: ImageProvider | undefined;
	readonly writer: Writer | undefined;
	readonly reviewer: Reviewer | undefined;
	readonly assistant: Assistant | undefined;

	constructor({ db, spending, language, images, writer, reviewer, assistant, log }: HarnessOptions) {
		this.#db = db;
		this.#spending = spending;
		this.#language = language;
		this.#log = log ?? ((what, error) => console.error(what, error instanceof Error ? error.message : error));
		this.images = images;
		this.writer = writer;
		this.reviewer = reviewer;
		this.assistant = assistant;
	}

	/** How many ideas a click asks for: without a writer there is one scene, and a scene is drawn once. */
	get ideas(): number {
		return this.writer === undefined ? 1 : WANTED;
	}

	/** The most a batch of `wanted` ideas may cost: their scenes, and each one drawn, checked, and once more of both. */
	highestCost(wanted: number = this.ideas): number {
		const writer = WRITER_TRIES * (this.writer?.highest ?? 0);
		const written = (wanted > 1 ? 2 : 1) * writer;
		return (
			(this.assistant?.highest ?? 0) +
			written +
			wanted * (this.reviewer === undefined ? this.#fixCost() : 2 * this.#fixCost() + writer)
		);
	}

	/** What `wanted` pictures usually cost: each drawn and looked at once. The words written for them cost next to nothing. */
	usualCost(wanted: number): number {
		return wanted * this.#fixCost();
	}

	/** The most one fix, a single picture, may cost. */
	#fixCost(): number {
		return (this.images?.highest ?? 0) + (this.reviewer?.highest ?? 0);
	}

	/** What the assistant makes of a description a family writes, once someone asks for it. */
	async advise(draft: Draft, language: Language): Promise<Advice> {
		const { assistant } = this;
		if (assistant === undefined) {
			throw new Refused("noAssistant");
		}
		if ((draft.note ?? "").length > NOTE_MAX) {
			throw new Refused("askedTooLong", { max: NOTE_MAX });
		}
		const ask = () => assistant.advise(draft, language);
		const { value } = await this.#spending
			.pay("writer", assistant.model, assistant.highest, ask)
			.catch((error: unknown) => {
				throw error instanceof ProviderFailed ? new Refused(problemOf(error)) : error;
			});
		// What it suggests is held to the same rule as what a person writes.
		const fits = ([, text]: [string, string]) => draft.subject === "place" || !takesClothesOff(text);
		return { ...value, fields: Object.fromEntries(Object.entries(value.fields).filter(fits)) };
	}

	/**
	 * What is to say about a description before it is used: what plain code sees, and what the assistant adds, with what
	 * it would write instead. A family never waits for it in vain: without an answer, plain code has the word.
	 */
	async check(draft: Omit<Draft, "mode">, language: Language): Promise<{ remarks: Remark[]; advice: Advice }> {
		const remarks = remarksOn(draft.subject, draft.fields);
		const nothing: Advice = { fields: {}, problems: [] };
		if (this.assistant === undefined) {
			return { remarks, advice: nothing };
		}
		const advice = await this.advise({ ...draft, mode: "check" }, language).catch((error: unknown) => {
			this.#log("a description was not checked", error);
			return nothing;
		});
		return { remarks, advice };
	}

	/**
	 * The cards someone asks for aloud, in one go. The assistant tells them from the hesitations, without the names of the
	 * family. When it gives no answer in time plain code reads them: they are looked over before anything is drawn.
	 */
	async read(said: string): Promise<Line[]> {
		const { assistant } = this;
		const language = this.#language();
		const { text, named } = withoutNames(this.#db, said);
		if (assistant !== undefined) {
			try {
				const { value } = await this.#spending.pay("writer", assistant.model, assistant.highest, () =>
					assistant.lines(text, language),
				);
				if (value.length > 0) {
					return value.map((line) => ({
						said: named(line.said),
						label: named(line.label),
						...(line.scene === undefined ? {} : { scene: named(line.scene) }),
					}));
				}
			} catch (error) {
				this.#log("plain code read what was said", error);
			}
		}
		return speech(language).lines(said);
	}

	/** Finds what a concept is and the ways one says it, on its card too, when nobody has said. A failure changes nothing. */
	async findWords(conceptId: number): Promise<void> {
		const { assistant } = this;
		const concept = conceptOf(this.#db, conceptId);
		if (assistant === undefined || concept === undefined) {
			return;
		}
		try {
			const { value } = await this.#spending.pay("writer", assistant.model, assistant.highest, () =>
				assistant.words(concept.label, this.#language()),
			);
			// The writer had more to go by when it found a word abstract, and a person was told so.
			const kind = concept.kind === "core" ? concept.kind : value.kind;
			describeConcept(this.#db, concept, { ...value, kind }, this.#language());
			const card = activeCard(this.#db, conceptId);
			if (card !== undefined && hasNoWords(card, this.#language())) {
				changeAliases(this.#db, card.id, conceptOf(this.#db, conceptId)?.aliases ?? [], this.#language());
			}
		} catch (error) {
			this.#log(`no other way to say concept ${conceptId} was found`, error);
		}
	}

	/** The same while the person who added the card goes on: it is in the bank already. */
	findWordsLater(conceptId: number): void {
		const finding = this.findWords(conceptId).finally(() => this.#aside.delete(finding));
		this.#aside.add(finding);
	}

	#told(label: string, kind: Kind | undefined, { company, photoId }: Pick<Batch, "company" | "photoId">): Told {
		const people = this.#peopleFor(label, company);
		return {
			label,
			kind,
			adultsNamed: this.#whoIn("adult", askedOf(this.#db, label)).length,
			adults: people.adult.length,
			siblings: people.sibling.length,
			place: photoId === null ? this.#placeOf(company) : undefined,
			places: knownPlaces(this.#db, this.#language()).map(({ name, description }) => ({
				name,
				description: englishOf(this.#db, description),
			})),
		};
	}

	/** What the writer says of `label`, its scene checked. `withPhoto`: a photo of the place goes with it. */
	async #written(told: Told, withPhoto: boolean): Promise<Written> {
		const { writer } = this;
		if (writer === undefined) {
			throw new Refused("sceneNeeded");
		}
		const value = await this.#ofWriter(writer, () => writer.write(told, this.#language(), withPhoto));
		// A bath has nobody in it, whatever the writer says of its kind.
		const emptyPlace = withPhoto && !asksForSomeone(told);
		const withCharacter = value.withCharacter && !neverWithAChild(told.label) && !emptyPlace;
		const idea = { ...value, withCharacter };
		return { ...idea, scene: this.#settled(told.label, idea, { withPhoto, chosen: told.place }) };
	}

	/** What `writer` answers to `request`, asked again while nobody can read it. Each try is paid for. */
	async #ofWriter<T>({ model, highest }: Writer, request: () => Promise<{ value: T; cost?: number }>): Promise<T> {
		for (let tries = 1; ; tries++) {
			try {
				return (await this.#spending.pay("writer", model, highest, () => this.#gate(request))).value;
			} catch (error) {
				if (tries === WRITER_TRIES || !(error instanceof Unreadable)) {
					throw error;
				}
			}
		}
	}

	/**
	 * The text of an idea, in the place a person `chose`, or in the writer's own, which is remembered. It is checked as it
	 * will be drawn, so before the place is kept. With a photo the place is the one of the photo.
	 */
	#settled(
		label: string,
		{ scene, shown, withCharacter, place: named }: Idea,
		{ withPhoto = false, chosen }: { withPhoto?: boolean; chosen: Place | undefined },
	): string {
		const [db, language] = [this.#db, this.#language()];
		const own = withPhoto || !hasPlace(scene) ? undefined : placeNamed(db, language, named);
		const place = chosen ?? own;
		const isSaid = place === undefined || hasPlace(scene);
		const whole = isSaid ? scene : `${scene} ${OWN_PLACE.text}`;
		sceneOf(label, describePlace(whole, place?.description ?? "the place"), withCharacter);
		if (place === undefined) {
			const text = sceneOf(label, describePlace(scene, "the place"), withCharacter).text;
			keepWording(db, language, text, shown === undefined ? undefined : describePlace(shown, "le lieu"));
			return text;
		}
		if (named !== undefined && place.description === onOneLine(named.description)) {
			keepWording(db, language, place.description, named.shown);
		}
		keepWording(db, language, scene, shown);
		return sceneOf(label, this.#inPlace(scene, place), withCharacter).text;
	}

	/** `scene` in `place`, which is said after a scene that is nowhere, or that describes another in full. */
	#inPlace(scene: string, place: Place): string {
		const [db, language] = [this.#db, this.#language()];
		const whole = hasPlace(scene) ? scene : withSentence(db, language, scene, OWN_PLACE);
		return withPlace(whole, keepPlace(db, language, place));
	}

	/** What an order comes to, or the refusal of one that cannot be drawn, before anything of it is written. */
	#plan({ label, conceptId, wish, photo, ...given }: Omit<Order, "by">) {
		const db = this.#db;
		const language = this.#language();
		labelOf(label, language);
		const known = conceptId === undefined ? findConcept(db, label, language) : conceptOf(db, conceptId);
		// Another word of a card asks for a picture of that card: it is judged, and drawn, by the card's own.
		const word = known?.label ?? label;
		const asked = wish === undefined ? undefined : this.#asked(word, wish);
		// Without a writer, what a person has in mind is the scene.
		const scene =
			asked === undefined || this.writer !== undefined
				? given.scene
				: { text: asked, withCharacter: !neverWithAChild(word) };
		// A person who wrote the scene, or gave the photo, has the idea already.
		const alone = scene !== undefined || photo !== undefined || asked !== undefined;
		const wanted = given.wanted ?? (alone ? 1 : this.ideas);
		const recipe = this.#ready(wanted);
		const starter = starterFor([word, label], language);
		const last = known === undefined ? undefined : currentScene(db, known.id);
		let chosen: Scene | undefined;
		if (scene !== undefined) {
			chosen = sceneOf(word, scene.text, scene.withCharacter);
		} else if (asked !== undefined) {
			chosen = undefined;
		} else if (last !== undefined && (photo === undefined || !last.withCharacter)) {
			chosen = last;
		} else if (starter !== undefined && photo === undefined) {
			chosen = sceneOf(starter.label, starter.scene, starter.child);
		} else if (this.writer === undefined && photo !== undefined) {
			chosen = { text: PHOTO_SCENE, withCharacter: false };
		} else if (this.writer === undefined) {
			throw new Refused("sceneNeeded");
		}
		// Typed again before anyone said to draw it: the same suggestion, with what they ask for now.
		const stillAbstract = !alone && known?.kind === "core";
		const suggested = stillAbstract ? suggestionOf(batchesOf(db, known.id)) : undefined;
		const company = this.#companyIn(asked, given.company);
		// Who wrote the scene said who is in it.
		const people = given.scene === undefined ? this.#peopleFor(word, company) : NOBODY;
		const place = photo === undefined ? this.#placeOf(company) : undefined;
		if (place !== undefined) {
			drawableIn(place, word, people);
		}
		if (chosen !== undefined && scene === undefined) {
			if (this.writer !== undefined) {
				chosen = this.#suits(chosen, people, place) ? chosen : undefined;
			} else if (!chosen.withCharacter && isPeopled(word, company)) {
				// Only another scene has a place for them, and nobody writes one.
				throw new Refused("sceneNeeded");
			}
		}
		const cleanPhoto = photo === undefined ? undefined : withoutMetadata(photo);
		const what = { word, asked, scene, wanted, recipe, starter, known, chosen, suggested, cleanPhoto };
		return { ...what, company, people, place };
	}

	/** Whether a scene that is there already has everyone asked for, and no one more, in the place asked for. */
	#suits({ text }: Scene, people: People, place: Place | undefined): boolean {
		const isTheirs = (role: Role) =>
			people[role].length === 0 || relativesIn(role, text).length === people[role].length;
		return ROLES.every(isTheirs) && (place === undefined || placeIn(this.#db, text)?.name === place.name);
	}

	/** Why an order would be refused, or `undefined`: a person is told before they send it, with others. */
	refusal(order: Omit<Order, "by">): Refused | undefined {
		try {
			this.#plan(order);
			return undefined;
		} catch (error) {
			if (error instanceof Refused) {
				return error;
			}
			throw error;
		}
	}

	/** Starts a batch for a concept, new or not, and gives its id. It runs by itself from there: see `settled`. */
	order({ by, isSure = false, ...order }: Order): number {
		const db = this.#db;
		const language = this.#language();
		const { word, asked, scene, wanted, recipe, starter, known, suggested, cleanPhoto, ...plan } = this.#plan(order);
		const { company, people, place } = plan;
		let { chosen } = plan;
		const id = db.transaction(() => {
			const concept =
				known ?? keepConcept(db, { label: word, kind: starter?.kind, aliases: starter?.aliases ?? [] }, language);
			const source = scene === undefined ? "starter" : "person";
			if (chosen !== undefined) {
				chosen = this.#staged(word, chosen, people, place);
			}
			const photoId =
				cleanPhoto === undefined
					? null
					: db.insert("INSERT INTO photos (type, data, created_at) VALUES ('image/jpeg', :data, :now)", {
							data: cleanPhoto,
							now: new Date().toISOString(),
						});
			const sceneId = chosen === undefined ? null : keepScene(db, concept.id, chosen, source);
			if (suggested !== undefined) {
				db.run(
					`UPDATE batches SET scene_id = :sceneId, company = :company, wanted = :wanted, dropped_at = NULL
					 WHERE id = :id`,
					{ id: suggested.id, sceneId, company: companyKept(company), wanted },
				);
				return suggested.id;
			}
			return this.#insert({
				conceptId: concept.id,
				sceneId,
				recipeVersion: recipe.version,
				photoId,
				company,
				asked: scene === undefined ? asked : undefined,
				wanted,
				by,
			});
		});
		if (suggested === undefined) {
			this.#start(id, isSure);
		} else if (isSure) {
			this.goOn(id);
		}
		return id;
	}

	/**
	 * What a person asks for, as the app keeps it: no name in it, and nothing a child is never drawn in. `drawn` is the
	 * family of the picture it changes.
	 */
	#asked(label: string, typed: string, drawn?: Character): string {
		const text = askedOf(this.#db, typed, drawn);
		if (text === "") {
			throw new Refused("askedMissing");
		}
		// What was typed: a name may have become a whole description since.
		if (onOneLine(typed).length > ASKED_MAX) {
			throw new Refused("askedTooLong", { max: ASKED_MAX });
		}
		if (undresses(text)) {
			throw new Refused("notDressed");
		}
		sceneOf(label, text, showsSomeone(text));
		return text;
	}

	/** `company`, with whom of the family a picture they describe names. */
	#companyIn(asked: string | undefined, company: Company = {}): Company {
		const who = (role: Role) => this.#whoIn(role, asked ?? "", company[role]);
		return { ...company, adult: who("adult"), sibling: who("sibling") };
	}

	/** Whom the words of a picture bring in it whatever one chooses, beside those of `company`. */
	namedIn({ label, wish = "", company = {} }: Pick<Order, "label" | "wish" | "company">): People {
		const [said, asked] = [askedOf(this.#db, label), askedOf(this.#db, wish)];
		const named = (role: Role) => {
			const everyone = (currentRecipe(this.#db)?.character[`${role}s`] ?? []).map(({ id }) => id);
			// Even with everyone else chosen: of two brothers, neither is for sure "ton grand frère".
			const isNamed = (id: number) => {
				const others = everyone.filter((one) => one !== id);
				return this.#whoIn(role, said, this.#whoIn(role, asked, others)).includes(id);
			};
			return everyone.filter((id) => !company[role]?.includes(id) && isNamed(id));
		};
		return { adult: named("adult"), sibling: named("sibling") };
	}

	/** Draws one picture of a concept that is there, from what a person has in mind: in words, or only who and where. */
	imagine(conceptId: number, by: string, words: string, company: Company = {}): number {
		const concept = conceptOf(this.#db, conceptId);
		if (concept === undefined) {
			throw new Refused("gone");
		}
		const wish = words.trim() === "" && companyKept(company) !== null ? undefined : words;
		return this.order({ label: concept.label, conceptId, by, wish, company, wanted: 1, isSure: true });
	}

	/** How many pictures another try brings: other ideas, or without a writer or with a photo, the same scene again. */
	moreFor(conceptId: number): number {
		return this.#photoOf(conceptId) === null ? this.ideas : 1;
	}

	/** Draws a concept again, from ideas it has not had, or from the same scene when there are none to have. */
	retry(conceptId: number, by: string): number {
		const scene = currentScene(this.#db, conceptId);
		if (scene === undefined) {
			throw new Refused("gone");
		}
		const wanted = this.moreFor(conceptId);
		return this.#again(conceptId, by, wanted > 1 ? null : scene.id, wanted);
	}

	#again(conceptId: number, by: string, sceneId: number | null, wanted: number): number {
		const recipe = this.#ready(wanted);
		const photoId = this.#photoOf(conceptId);
		const company = this.#companyOf(conceptId);
		return this.#launch({ conceptId, sceneId, recipeVersion: recipe.version, photoId, company, wanted, by });
	}

	/**
	 * Draws a picture the bank has, or one that comes with the app, once more with the family and the place as they are
	 * now: the same scene and the same composition. The card stays as it is until a person adds the new picture.
	 */
	restage(conceptId: number, by: string): number {
		const model = this.#model(conceptId);
		const { scene, starter } = model;
		// The starter's scenes describe their place in full: the family's own one is said after.
		const place = starter === undefined ? undefined : ownPlaceOf(this.#db, starter, this.#language());
		if (!canRefresh(scene) && place === undefined) {
			throw new Refused("nobodyToChange");
		}
		return this.#fromModel(model, by, { text: place === undefined ? scene.text : this.#inPlace(scene.text, place) });
	}

	/** Changes one thing in the picture of a card. */
	changeCard(conceptId: number, by: string, typed: string): number {
		const card = activeCard(this.#db, conceptId);
		const candidate = card?.candidateId == null ? undefined : candidateOf(this.#db, card.candidateId);
		if (candidate !== undefined && candidate.sceneId !== null) {
			return this.fix(candidate.id, by, [], typed);
		}
		const model = this.#model(conceptId);
		const { concept, scene } = model;
		// The picture keeps everyone as they were: the request describes them so too.
		const recipe = recipeVersion(this.#db, card?.recipeVersion ?? 0) ?? model.recipe;
		const asked = this.#change(concept.label, scene, typed, { drawn: recipe.character });
		return this.#fromModel({ ...model, recipe }, by, { text: scene.text, asked });
	}

	/** Draws one picture from the one of `model`, with the adult who is in it: told of another, it would change them. */
	#fromModel(model: Model, by: string, { text, asked }: { text: string; asked?: string }): number {
		const { recipe, concept, scene, modelId, starter } = model;
		const adult = starter === undefined ? undefined : adultInsteadOf(this.#db, recipe.character, starter);
		const there = { ...NOBODY, adult: adult === undefined ? [] : [adult] };
		const withAdult = { ...scene, text: this.#accompanied(text, concept.label, there, recipe.character) };
		return this.#launch({
			conceptId: concept.id,
			sceneId: keepScene(this.#db, concept.id, withAdult, "starter"),
			recipeVersion: recipe.version,
			modelId,
			asked,
			wanted: 1,
			by,
		});
	}

	/** The picture of a concept's card and its scene, or those that come with the app when it has no card. */
	#model(conceptId: number): Model {
		const db = this.#db;
		const recipe = this.#ready(1);
		const concept = conceptOf(db, conceptId);
		const card = activeCard(db, conceptId);
		const origin = card === undefined ? undefined : originOf(db, card, this.#language());
		if (concept !== undefined && card !== undefined && origin !== undefined) {
			return { recipe, concept, scene: origin.scene, modelId: card.pictureId, starter: origin.starter };
		}
		const starter =
			concept === undefined || card !== undefined ? undefined : starterFor([concept.label], this.#language());
		if (concept === undefined || starter?.picture === undefined) {
			throw new Refused("noScene");
		}
		const modelId = keepPicture(db, "starter", starterPicture(starter.picture));
		return { recipe, concept, scene: { text: starter.scene, withCharacter: starter.child }, modelId, starter };
	}

	/** A change a person asks for in a picture of `scene`, once it may be drawn with those made `before`. */
	#change(
		label: string,
		scene: Scene,
		typed: string,
		{ drawn, before = [] }: { drawn: Character; before?: readonly string[] },
	): string {
		const text = this.#asked(label, typed, drawn);
		guardedWith(label, scene, [...before, text]);
		return text;
	}

	/**
	 * Changes one candidate: a single new picture, linked to it. The app writes the instruction, from what the person
	 * ticked and what they typed, or else from what the reviewer flagged.
	 */
	fix(candidateId: number, by: string, ticked: readonly Defect[], typed = ""): number {
		const now = this.#ready(1);
		const parent = candidateOf(this.#db, candidateId);
		const batch = parent === undefined ? undefined : batchOf(this.#db, parent.batchId);
		if (parent?.state !== "ready" || parent.sceneId === null || batch === undefined || batch.conceptId === null) {
			throw new Refused("gone");
		}
		const scene = sceneById(this.#db, parent.sceneId);
		const concept = conceptOf(this.#db, batch.conceptId);
		if (scene === undefined || concept === undefined) {
			throw new Refused("gone");
		}
		// The picture keeps everyone as they were: the request describes them so too.
		const recipe = recipeVersion(this.#db, batch.recipeVersion ?? 0) ?? now;
		const before = this.#changesIn(batch);
		const asked =
			typed.trim() === "" ? undefined : this.#change(concept.label, scene, typed, { drawn: recipe.character, before });
		const defects = ticked.length > 0 || asked !== undefined ? ticked : defectsOf(parent.checks);
		if (defects.length === 0 && asked === undefined) {
			throw new Refused("nothingToFix");
		}
		return this.#launch({
			conceptId: batch.conceptId,
			sceneId: parent.sceneId,
			recipeVersion: recipe.version,
			photoId: null,
			wanted: 1,
			by,
			parentId: candidateId,
			instruction: repairOf(defects),
			asked,
		});
	}

	/** Draws a few proposals for a new character, from its words and its drawing when there is one. Gives the draft. */
	propose({ drawing, by, ...asked }: { character: Character; style: string; drawing?: Bytes; by: string }): number {
		if (this.images === undefined) {
			throw new Refused("noImages");
		}
		const character = characterOf(asked.character);
		const style = styleOf(asked.style);
		return this.#tryOut(by, () => ({
			character,
			style,
			drawingId: drawing === undefined ? null : keepPicture(this.#db, "drawing", withoutMetadata(drawing)),
		}));
	}

	/** Whether the picture of a person or of a place goes with the requests that show them: then it is worth having one. */
	get takesPortraits(): boolean {
		return this.images?.takesSeveral ?? false;
	}

	/**
	 * Draws a few proposals for the picture of someone of the family, or of a place, from their words, and the first ones
	 * from a page that shows them already, when there is one. Gives the draft.
	 */
	portray(subject: About["subject"], id: number, by: string): number {
		const db = this.#db;
		const { character, style } = this.#ready(PROPOSALS);
		const one = (subject === "place" ? places(db) : character[`${subject}s`]).find((known) => known.id === id);
		if (one === undefined) {
			throw new Refused("gone");
		}
		const about = { subject, id, name: one.name, description: one.description };
		return this.#tryOut(by, () => ({
			character,
			style,
			about,
			modelId: this.takesPortraits ? pageWith(db, this.#language(), about) : null,
		}));
	}

	/** Has the proposals of a draft drawn, once `draft` has written what goes with it. Gives its id. */
	#tryOut(by: string, draft: () => Pick<Trial, "character" | "style"> & Partial<Trial>): number {
		const db = this.#db;
		const { id, draftId } = db.transaction(() => {
			const { character, style, drawingId, about, modelId } = draft();
			const draftId = db.insert(
				`INSERT INTO drafts (character, style, drawing_id, subject, subject_id, name, description, model_id, created_by,
					created_at)
				 VALUES (:character, :style, :drawingId, :subject, :subjectId, :name, :description, :modelId, :by, :now)`,
				{
					character: JSON.stringify(character),
					style,
					drawingId: drawingId ?? null,
					subject: about?.subject ?? null,
					subjectId: about?.id ?? null,
					name: about?.name ?? null,
					description: about?.description ?? null,
					modelId: modelId ?? null,
					by,
					now: new Date().toISOString(),
				},
			);
			return { draftId, id: this.#insert({ draftId, wanted: PROPOSALS, by }) };
		});
		this.#start(id);
		return draftId;
	}

	/**
	 * Goes on with a paused batch, once the person says so: the limit was raised, the provider is back, or an abstract
	 * word is to be drawn all the same.
	 */
	goOn(id: number): void {
		const batch = batchOf(this.#db, id);
		if (batch !== undefined && isSuggestion(batch)) {
			// It may have waited for weeks, and nothing of it is drawn yet: the child is as they are now.
			const { version } = this.#ready(batch.wanted);
			this.#db.run("UPDATE batches SET recipe_version = :version WHERE id = :id", { id, version });
		}
		this.#db.run(
			"UPDATE batches SET state = 'running', problem = NULL, dropped_at = NULL WHERE id = :id AND state = 'paused'",
			{ id },
		);
		if (batchOf(this.#db, id)?.state === "running") {
			this.#start(id);
		}
	}

	/** Goes on with every batch a stop of the app cut short. */
	resume(): void {
		for (const { id } of runningBatches(this.#db)) {
			this.#start(id);
		}
	}

	/** Resolves once batch `id` is no longer running here. */
	async settled(id: number): Promise<void> {
		await this.#running.get(id);
	}

	/** Resolves once nothing runs. */
	async idle(): Promise<void> {
		await Promise.all([...this.#running.values(), ...this.#aside]);
	}

	/** The recipe, once all a batch needs is there. */
	#ready(wanted: number): Recipe {
		if (this.images === undefined) {
			throw new Refused("noImages");
		}
		if (!Number.isInteger(wanted) || wanted < 1 || wanted > WANTED_MAX) {
			throw new Refused("wrongCount", { max: WANTED_MAX });
		}
		const recipe = currentRecipe(this.#db);
		if (recipe === undefined) {
			throw new Refused("noRecipe");
		}
		return recipe;
	}

	/** Whom and where a person last chose for a concept: other ideas keep them. */
	#companyOf(conceptId: number): Company {
		return batchesOf(this.#db, conceptId).find(({ company }) => companyKept(company) !== null)?.company ?? {};
	}

	/** The place a person chose, unless they renamed it or took it away since. */
	#placeOf({ place }: Company): Place | undefined {
		return place === undefined ? undefined : placeNamed(this.#db, this.#language(), { name: place, description: "" });
	}

	/**
	 * Whom of the family some words name, then whom they only mean, such as "ton grand frère", and then those `chosen`,
	 * who may be whom the words mean. The words are those of `askedOf`, which has a word of its own for each name.
	 */
	#whoIn(role: Role, words: string, chosen: readonly number[] = []): number[] {
		const people = currentRecipe(this.#db)?.character[`${role}s`] ?? [];
		const named = relativesIn(role, words);
		const meant = meantBy(words, role, people, [...named, ...chosen]).map(({ id }) => id);
		const theirs = [...new Set([...named, ...meant, ...chosen])];
		return theirs.flatMap((id) => people.find((one) => one.id === id)?.id ?? []);
	}

	/** Who must be in a picture of `label`. There is nobody at the water, where only the character is. */
	#peopleFor(label: string, company: Company): People {
		if (takesClothesOff(label)) {
			return NOBODY;
		}
		const words = askedOf(this.#db, label);
		const who = (role: Role) => this.#whoIn(role, words, company[role]);
		return { adult: who("adult"), sibling: who("sibling") };
	}

	/** The text of `scene` with everyone who was asked for, whom a scene written for them may still have left out. */
	#joined({ text, withCharacter }: Scene, people: People): string {
		const missing = ROLES.flatMap((role) =>
			people[role].filter((id) => !relativesIn(role, text).includes(id)).map((id) => ({ role, id })),
		);
		return (withCharacter ? missing : []).reduce((scene, { role, id }) => {
			const { text: said, shown } = BESIDE[role];
			const theirs = { text: withRelatives(role, said, [id]), shown: withRelatives(role, shown, [id]) };
			return withSentence(this.#db, this.#language(), scene, theirs);
		}, text);
	}

	/** A scene that is there already, for a picture of `label` with others in it than it was written for, or in another place. */
	#staged(label: string, scene: Scene, people: People, place: Place | undefined): Scene {
		const there = place === undefined ? scene.text : this.#inPlace(scene.text, place);
		const text = this.#accompanied(there, label, people);
		return { ...scene, text: this.#joined({ ...scene, text }, people) };
	}

	/** What the writer wrote for `batch`, with the family's own people in it. */
	#companied(batch: Batch, label: string, { text, withCharacter }: Scene): string {
		const people = this.#peopleFor(label, batch.company);
		return this.#joined({ text: this.#accompanied(withCast(text, people), label, people), withCharacter }, people);
	}

	/**
	 * `text` with the people of the family it needs. Each is one who was asked for, or who is there already, or whom the
	 * words name, or else the next in turn, so that a family sees each of its own: the count of scenes gives whose turn it
	 * is. Nobody is left without a look, or the model would invent one.
	 */
	#accompanied(text: string, label: string, asked: Cast, character = currentRecipe(this.#db)?.character): string {
		const count = this.#db.get<{ count: number }>("SELECT count(*) AS count FROM scenes")?.count ?? 0;
		const words = askedOf(this.#db, label);
		return ROLES.reduce((scene, role) => {
			const ids = (character?.[`${role}s`] ?? []).map(({ id }) => id);
			const next = count % Math.max(ids.length, 1);
			const wanted = asked[role].flatMap((id) => ids.find((one) => one === id) ?? []);
			const others = [...this.#whoIn(role, words), ...ids.slice(next), ...ids.slice(0, next)];
			return withRelatives(role, scene, [...wanted, ...others], wanted.length > 0 ? wanted : ids);
		}, text);
	}

	#photoOf(conceptId: number): number | null {
		const row = this.#db.get<{ id: number }>(
			`SELECT photos.id FROM photos JOIN batches ON photo_id = photos.id WHERE concept_id = :conceptId
			 ORDER BY photos.id DESC LIMIT 1`,
			{ conceptId },
		);
		return row?.id ?? null;
	}

	/** Starts a batch, and gives its id. */
	#launch(batch: NewBatch): number {
		const id = this.#insert(batch);
		this.#start(id);
		return id;
	}

	#insert(batch: NewBatch): number {
		return this.#db.insert(
			`INSERT INTO batches (concept_id, draft_id, scene_id, recipe_version, photo_id, parent_id, company,
				instruction, asked, model_id, wanted, created_by, created_at)
			 VALUES (:conceptId, :draftId, :sceneId, :recipeVersion, :photoId, :parentId, :company,
				:instruction, :asked, :modelId, :wanted, :by, :now)`,
			{
				conceptId: batch.conceptId ?? null,
				draftId: batch.draftId ?? null,
				sceneId: batch.sceneId ?? null,
				recipeVersion: batch.recipeVersion ?? null,
				photoId: batch.photoId ?? null,
				parentId: batch.parentId ?? null,
				company: companyKept(batch.company ?? {}),
				instruction: batch.instruction ?? null,
				asked: batch.asked ?? null,
				modelId: batch.modelId ?? null,
				wanted: batch.wanted,
				by: batch.by,
				now: new Date().toISOString(),
			},
		);
	}

	/** `isSure`: see `Order`. After a stop of the app, a person is asked. */
	#start(id: number, isSure = false): void {
		if (this.#running.has(id)) {
			return;
		}
		const run = this.#run(id, isSure)
			.catch((error: unknown) => {
				if (!(error instanceof Refused)) {
					this.#log(`batch ${id} stopped`, error);
				}
				this.#db.run("UPDATE batches SET state = 'paused', problem = :problem WHERE id = :id", {
					id,
					problem: problemOf(error),
				});
			})
			.finally(() => this.#running.delete(id));
		this.#running.set(id, run);
	}

	/** Runs a batch from where it is to its end. What throws pauses it. */
	async #run(id: number, isSure: boolean): Promise<void> {
		const db = this.#db;
		if (candidatesOf(db, id).length === 0) {
			const batch = this.#batch(id);
			const { conceptId, wanted } = batch;
			const scenes =
				conceptId === null ? Array<null>(wanted).fill(null) : await this.#scenesFor(batch, conceptId, isSure);
			// The photo may have gone while the writer wrote: the batch then has its one candidate, which failed.
			if (candidatesOf(db, id).length === 0) {
				this.#addCandidates(batch, scenes);
			}
		}
		await this.#translated(this.#batch(id));
		await this.#drawAll(this.#batch(id));
		db.run("UPDATE batches SET state = 'done' WHERE id = :id", { id });
	}

	#batch(id: number): Batch {
		const batch = batchOf(this.#db, id);
		if (batch === undefined) {
			throw new Refused("gone");
		}
		return batch;
	}

	/**
	 * The scenes of a batch's ideas, each drawn once: its own when it has one, or the first the concept ever gets, or
	 * that of a photo, and then others from the writer. Without any other, there is one idea, never the same one twice.
	 * An abstract word stops here the first time, for a person to sign it instead, unless they are sure: its scene is
	 * kept, so that going on draws it.
	 */
	async #scenesFor(batch: Batch, conceptId: number, isSure: boolean): Promise<number[]> {
		const db = this.#db;
		const concept = conceptOf(db, conceptId) as Concept;
		if (isEdit(batch) && batch.sceneId !== null) {
			return [batch.revised === 1 ? batch.sceneId : await this.#revised(batch, concept, batch.sceneId)];
		}
		const known = scenesOf(db, conceptId);
		let own = batch.sceneId ?? undefined;
		if (own === undefined && (known.length === 0 || batch.photoId !== null || batch.asked !== null)) {
			own = await this.#firstScene(batch, concept);
			// Read again: the writer has just said what the concept is, unless a person had.
			const isTheirs = isSure || batch.photoId !== null || batch.asked !== null;
			if (!isTheirs && conceptOf(db, conceptId)?.kind === "core") {
				throw new Refused(SUGGESTION);
			}
		}
		const ideas = own === undefined ? [] : [own];
		if (ideas.length < batch.wanted) {
			ideas.push(...(await this.#others(batch, concept, batch.wanted - ideas.length)));
		}
		const scenes = ideas.length > 0 ? ideas : [this.#sameAgain(batch, concept, known)];
		db.run("UPDATE batches SET scene_id = :sceneId WHERE id = :id", { id: batch.id, sceneId: scenes[0] ?? null });
		return scenes;
	}

	/** One of the scenes a concept has, when no other came, with whom and where a person chose for this batch. */
	#sameAgain({ company, photoId }: Batch, { id, label }: Concept, known: readonly SceneRow[]): number {
		const scene = known.find(({ withCharacter }) => withCharacter || !isPeopled(label, company));
		if (scene === undefined) {
			throw new Error(`no scene of concept ${id} has the child, for those a person chose to be with them`);
		}
		const people = this.#peopleFor(label, company);
		const place = photoId === null ? this.#placeOf(company) : undefined;
		return keepScene(this.#db, id, this.#staged(label, scene, people, place), "writer");
	}

	/** Has the writer make the concept's first scene, or that of its photo, and say what the concept is. */
	async #firstScene(batch: Batch, concept: Concept): Promise<number> {
		const db = this.#db;
		const people = this.#peopleFor(concept.label, batch.company);
		const { kind, aliases, scene, withCharacter } = await this.#written(
			{
				...this.#told(concept.label, chosenKind(db, concept.id), batch),
				wish: batch.asked === null ? undefined : withAnyone(batch.asked, people),
			},
			batch.photoId !== null,
		);
		return db.transaction(() => {
			describeConcept(db, concept, { kind, aliases }, this.#language());
			const text = this.#companied(batch, concept.label, { text: scene, withCharacter });
			const sceneId = keepScene(db, concept.id, { text, withCharacter }, "writer");
			db.run("UPDATE batches SET scene_id = :sceneId WHERE id = :id", { id: batch.id, sceneId });
			return sceneId;
		});
	}

	/**
	 * The scene of a picture as it is once the change a person asks for is made, by the writer. Told the scene of before
	 * and a change that goes against it, an image model keeps the first: a child sent into a restaurant still held its
	 * door. Without a writer, or when it fails, the scene stays, and the request says the change after it.
	 */
	async #revised(batch: Batch, concept: Concept, sceneId: number): Promise<number> {
		const db = this.#db;
		const { writer } = this;
		const { id, asked } = batch;
		const scene = sceneById(db, sceneId);
		if (writer === undefined || scene === undefined || asked === null) {
			return sceneId;
		}
		const before = this.#changesIn(this.#startOf(batch));
		const shown = changed(scene.text, before);
		const from = { scene: shown, withCharacter: scene.withCharacter, place: placeIn(db, scene.text) };
		try {
			const value = await this.#ofWriter(writer, () => writer.revise(concept.label, from, asked, this.#language()));
			// Whom the new scene names, and then whom the change does, before whoever was there.
			const who = (role: Role) => [value.scene, asked, scene.text].flatMap((text) => relativesIn(role, text));
			const drawn = recipeVersion(db, batch.recipeVersion ?? 0)?.character;
			const people = { adult: who("adult"), sibling: who("sibling") };
			const text = withPlaceOf(scene.text, this.#accompanied(value.scene, concept.label, people, drawn));
			const withCharacter = value.withCharacter && !neverWithAChild(concept.label);
			const wrong = this.#wrongWith(concept, { text, withCharacter }, scene, [...before, asked]);
			if (wrong !== undefined) {
				throw new Error(wrong);
			}
			return db.transaction(() => {
				keepWording(db, this.#language(), text, value.shown && withPlaceOf(scene.text, value.shown, "le lieu"));
				const revised = keepScene(db, concept.id, { text, withCharacter }, "tightened");
				db.run("UPDATE batches SET scene_id = :revised, revised = 1 WHERE id = :id", { id, revised });
				return revised;
			});
		} catch (error) {
			if (error instanceof LimitReached) {
				throw error;
			}
			this.#log(`the scene of batch ${id} was not written again for its change`, error);
			return sceneId;
		}
	}

	/**
	 * Why `written` cannot stand for `scene` once `changes` are made to it, if it cannot: from then on, only the scene
	 * says them. Refuses one that may not be drawn.
	 */
	#wrongWith(concept: Concept, written: Scene, scene: Scene, changes: readonly string[]): string | undefined {
		const { label } = concept;
		const same = [scene.text, changed(scene.text, changes.slice(0, -1))].includes(written.text);
		if (same && written.withCharacter === scene.withCharacter) {
			return "it does not say the change";
		}
		if (!written.withCharacter && /(?<!\b(?:without|not) )\bthe child\b/i.test(written.text)) {
			return "it names the child, and says they are not in it";
		}
		// As the request will be: with its place described, and held to the changes too.
		const drawn = sceneOf(label, placed(this.#db, written.text), written.withCharacter);
		const held = guardedWith(label, drawn, changes);
		return held.guard === drawn.guard ? undefined : "it leaves out what decides on the clothes";
	}

	/** At most `count` scenes the concept has not had. One that may not be drawn is left out, and so are all if it fails. */
	async #others(batch: Batch, { id }: Concept, count: number): Promise<number[]> {
		const db = this.#db;
		const { writer } = this;
		const known = scenesOf(db, id);
		// Read again: the writer may have just said what the concept is.
		const concept = conceptOf(db, id);
		if (writer === undefined || concept === undefined) {
			return [];
		}
		const told = this.#told(concept.label, concept.kind, batch);
		const people = this.#peopleFor(concept.label, batch.company);
		try {
			const shown = known
				.slice(0, SCENES_SHOWN)
				.map(({ text, withCharacter }) => ({ ...withoutPlace(db, withAnyone(text, people)), withCharacter }));
			const value = await this.#ofWriter(writer, () => writer.others(told, shown, count, this.#language()));
			const kept = value.flatMap(({ withCharacter: withChild, ...idea }) => {
				try {
					const withCharacter = withChild && !neverWithAChild(concept.label);
					const scene = this.#settled(concept.label, { ...idea, withCharacter }, { chosen: told.place });
					const text = this.#companied(batch, concept.label, { text: scene, withCharacter });
					return keepScene(db, id, sceneOf(concept.label, text, withCharacter), "writer");
				} catch (error) {
					this.#log(`a scene of concept ${id} was left out`, error);
					return [];
				}
			});
			return [...new Set(kept)].filter((sceneId) => !known.some((old) => old.id === sceneId));
		} catch (error) {
			if (error instanceof LimitReached) {
				throw error;
			}
			this.#log(`concept ${id} got no other scene`, error);
			return [];
		}
	}

	/**
	 * Has what the family typed put in English, each text once, before a request says it. When that fails, the request
	 * goes with their own words: a model reads those too, only less surely.
	 */
	async #translated(batch: Batch): Promise<void> {
		const db = this.#db;
		const { assistant } = this;
		const texts = () => notInEnglish(db, this.#typedFor(batch)).slice(0, TRANSLATED_MAX);
		if (assistant === undefined || texts().length === 0) {
			return;
		}
		await this.#translator(async () => {
			const asked = texts();
			if (asked.length === 0) {
				return;
			}
			try {
				const { value } = await this.#spending.pay("writer", assistant.model, assistant.highest, () =>
					assistant.translate(asked),
				);
				db.transaction(() => {
					for (const [index, typed] of asked.entries()) {
						keepEnglish(db, typed, value[index] ?? typed);
					}
				});
			} catch (error) {
				if (error instanceof LimitReached) {
					throw error;
				}
				this.#log("the family's words were not translated", error);
			}
		});
	}

	/** Every text of a batch's requests that a person may have typed: who and where, the style, and what they ask. */
	#typedFor(batch: Batch): string[] {
		const db = this.#db;
		const draft = batch.draftId === null ? undefined : draftOf(db, batch.draftId);
		const recipe = draft ?? recipeVersion(db, batch.recipeVersion ?? 0);
		if (recipe === undefined) {
			return [];
		}
		const { character, style } = recipe;
		const described = candidatesOf(db, batch.id).flatMap(({ sceneId }) => {
			const scene = sceneId === null ? undefined : sceneById(db, sceneId);
			return scene === undefined ? [] : (placeIn(db, scene.text)?.description ?? []);
		});
		return [
			...CHILD_TEXTS.map((name) => character[name]),
			style,
			...ROLES.flatMap((role) => character[`${role}s`].map(({ description }) => description)),
			...(draft?.about === undefined ? [] : [draft.about.description]),
			...described,
			...this.#changesIn(this.#startOf(batch)),
			...(isEdit(batch) && batch.asked !== null ? [batch.asked] : []),
		];
	}

	/** A recipe or a draft as the models are told it: in English. */
	#inEnglish<R extends { character: Character; style: string }>(recipe: R): R {
		const told = (text: string) => englishOf(this.#db, text);
		return { ...recipe, style: told(recipe.style), character: characterWith(recipe.character, told) };
	}

	/** A candidate for each of `scenes`, a row before its picture is asked for. */
	#addCandidates({ id }: Batch, scenes: readonly (number | null)[]): void {
		this.#db.transaction(() => {
			for (const [index, sceneId] of scenes.entries()) {
				this.#addCandidate({ id, round: 1, place: index + 1, sceneId });
			}
		});
	}

	#addCandidate(row: { id: number; round: number; place: number; sceneId: number | null }) {
		return this.#db.insert(
			`INSERT INTO candidates (batch_id, round, place, scene_id)
			 VALUES (:id, :round, :place, :sceneId)`,
			row,
		);
	}

	/** Draws and checks what is left of each idea. One that fails never loses the others. */
	async #drawAll(batch: Batch): Promise<void> {
		const all = candidatesOf(this.#db, batch.id);
		// The last drawing of each, even one that failed: an idea is never drawn a third time.
		const ideas = all.filter((one) => !all.some(({ place, round }) => place === one.place && round > one.round));
		const results = await Promise.allSettled(ideas.map((candidate) => this.#drawIdea(batch, candidate)));
		const stopped = results.find((result) => result.status === "rejected");
		if (stopped !== undefined) {
			throw stopped.reason;
		}
	}

	/**
	 * Draws an idea, and once more when the reviewer finds a fault: its scene is then tightened on that fault. One drawn
	 * from a picture is not: its composition is the one a person approved, and another scene would lose it.
	 */
	async #drawIdea(batch: Batch, candidate: Candidate): Promise<void> {
		const { id, place, sceneId } = candidate;
		await this.#gate(() => this.#drawOne(batch, id));
		const drawn = candidateOf(this.#db, id);
		const { conceptId } = batch;
		if (batch.photoId !== null && this.#batch(batch.id).photoId === null) {
			return;
		}
		if (drawn?.checks === undefined || conceptId === null || sceneId === null || !isRedrawn(batch, drawn)) {
			return;
		}
		const next = await this.#tighten(batch, sceneId, drawn.checks);
		const again = this.#addCandidate({ id: batch.id, round: 2, place, sceneId: next });
		await this.#drawIdea(batch, candidateOf(this.#db, again) as Candidate);
	}

	/** Draws and checks one candidate, or only what is left of that. */
	async #drawOne(batch: Batch, id: number): Promise<void> {
		// Read once its turn has come: it may have been given up meanwhile.
		const candidate = candidateOf(this.#db, id);
		if (candidate?.state !== "waiting" && candidate?.state !== "drawn") {
			return;
		}
		const request = this.#requestOf(batch, candidate);
		let picture: Picture;
		if (candidate.pictureId === null) {
			const drawn = await this.#draw(candidate, request);
			if (drawn === undefined) {
				return;
			}
			picture = drawn;
		} else {
			picture = modelPicture(this.#db, candidate.pictureId);
		}
		await this.#check(batch, candidate, request, picture);
	}

	/** The page of the app's own book that goes with a request in `style`, if the provider takes one: see `stylePicture`. */
	#stylePicture(style: string, shown?: StarterConcept, other?: Picture): Picture | undefined {
		return this.images?.takesSeveral ? stylePicture(this.#db, style, shown, other) : undefined;
	}

	/** The request for a proposal: the portrait of a new character, or the picture of someone of the family or of a place. */
	#proposalOf(draft: Trial): Request {
		const db = this.#db;
		const { character, style, drawingId, about, modelId } = this.#inEnglish(draft);
		if (about === undefined) {
			const page = this.#stylePicture(draft.style);
			return {
				prompt: characterPrompt(character, style, { drawing: drawingId !== null, style: page !== undefined }),
				pictures: inOrder({ drawing: drawingId === null ? undefined : modelPicture(db, drawingId), style: page }),
				referenceId: drawingId,
				reference: undefined,
				label: character.description,
				kind: "action",
				scene: `The child stands facing us, in a ${character.top}, ${character.bottom} and ${character.shoes}.`,
				written: "The child stands facing us, in a {top}, {bottom} and {shoes}.",
				clothes: clothesIn({ text: "", withCharacter: true, guard: undefined }, character),
				guard: undefined,
			};
		}
		const { subject, name } = about;
		const description = englishOf(db, about.description);
		const model = modelId === null ? undefined : modelPicture(db, modelId);
		const shown = subject === "place" ? starterFor([name], this.#language()) : undefined;
		const page = this.#stylePicture(draft.style, shown, model);
		const sent = { model: model !== undefined, style: page !== undefined };
		const common = {
			pictures: inOrder({ model, style: page }),
			referenceId: null,
			reference: undefined,
			label: description,
		};
		return subject === "place"
			? {
					...common,
					prompt: placePrompt(description, style, sent),
					kind: "place",
					scene: `The place is empty: ${description}.`,
					written: "The place is empty.",
					clothes: undefined,
					guard: "nobody",
				}
			: {
					...common,
					prompt: relativePrompt(subject, description, style, sent),
					kind: "action",
					scene: `${subject === "adult" ? "One adult" : "One child"} stands facing us, with nothing else: ${description}.`,
					// Whoever it is, they are looked at as the child is in theirs: alone, so nobody hides an arm of theirs.
					written: "The child stands facing us.",
					clothes: description,
					guard: undefined,
				};
	}

	/**
	 * The pictures of the family and of the place that go with the request for `scene`, by the words it has for them, at
	 * most as many as there is `room` for. Whoever is left out is still described.
	 */
	#theirsIn(scene: Scene, character: Character, label: string, room: number): Map<string, number> {
		const db = this.#db;
		if (!this.takesPortraits) {
			return new Map();
		}
		const place = placeIn(db, scene.text);
		const there = place && placePicture(db, this.#language(), place, label);
		const people = scene.withCharacter ? [...peopleIn(scene.text, character)] : [];
		const theirs = people.flatMap(([word, { pictureId }]): [string, number][] =>
			pictureId === undefined ? [] : [[word, pictureId]],
		);
		return new Map(there === undefined ? theirs.slice(0, room) : [...theirs.slice(0, room - 1), ["place", there]]);
	}

	/** Everything a candidate's request is built from: its recipe, its scene, its photo and its parent. */
	#requestOf(batch: Batch, candidate: Candidate): Request {
		const db = this.#db;
		if (batch.draftId !== null) {
			const draft = draftOf(db, batch.draftId);
			if (draft === undefined) {
				throw new Refused("gone");
			}
			return this.#proposalOf(draft);
		}
		const version = batch.recipeVersion === null ? undefined : recipeVersion(db, batch.recipeVersion);
		const row = candidate.sceneId === null ? undefined : sceneById(db, candidate.sceneId);
		const concept = batch.conceptId === null ? undefined : conceptOf(db, batch.conceptId);
		if (version === undefined || row === undefined || concept === undefined) {
			throw new Refused("gone");
		}
		const recipe = this.#inEnglish(version);
		const told = (text: string) => englishOf(db, text);
		const asks = (text: string) => fillScene(told(text), recipe.character);
		const asked = isEdit(batch) && batch.asked !== null ? asks(batch.asked) : undefined;
		const revised = batch.revised === 1;
		// What the picture sent first shows and the scene does not say, then what this one is to show beside.
		const before = revised ? [] : this.#changesIn(this.#startOf(batch)).map(asks);
		const changes = asked === undefined ? before : [...before, asked];
		const text = placed(db, row.text, told);
		if (row.withCharacter && neverWithAChild(text) && !neverWithAChild(row.text)) {
			throw new Refused("placeNotDressed");
		}
		// Read again, whatever wrote it: a request never leaves with a child where none may be. The change itself is read
		// too, whatever the scene says of it.
		const scene = guardedWith(concept.label, sceneOf(concept.label, text, row.withCharacter), changes);
		// What the picture sent first shows: an edit's own change is the instruction.
		const shown = { ...scene, text: changed(scene.text, before) };
		const since = revised ? [] : changes;
		const reference = scene.withCharacter ? modelPicture(db, recipe.referenceId) : undefined;
		const photo =
			batch.photoId === null
				? undefined
				: db.get<Picture>("SELECT type, data FROM photos WHERE id = :id", { id: batch.photoId });
		const common = {
			referenceId: scene.withCharacter ? recipe.referenceId : null,
			reference,
			label: concept.label,
			kind: concept.kind,
			scene: changed(wordsFor(scene, recipe.character), since),
			written: changed(scene.text, since),
			clothes: scene.withCharacter ? clothesIn(scene, recipe.character) : undefined,
			guard: scene.guard,
		};
		if (isEdit(batch)) {
			const parent = batch.parentId === null ? undefined : candidateOf(db, batch.parentId);
			const pictureId = parent === undefined ? batch.modelId : parent.pictureId;
			if (pictureId === null) {
				throw new Refused("gone");
			}
			return {
				...common,
				prompt: fixPrompt(recipe, shown, { asked, repair: batch.instruction ?? "", revised }),
				pictures: [modelPicture(db, pictureId), ...(reference === undefined ? [] : [reference])],
			};
		}
		const model = batch.modelId === null ? undefined : modelPicture(db, batch.modelId);
		const drawnPlace = hasPlace(row.text) ? "place" : true;
		const modelFor = model === undefined ? false : drawnPlace;
		const starter = starterFor([concept.label, ...concept.aliases], this.#language());
		// One of them for the style, which is not known yet.
		const others = [model, reference, photo].filter((one) => one !== undefined).length + 1;
		const sent = this.#theirsIn(row, recipe.character, concept.label, SENT_MAX - others);
		const theirs = new Map([...sent].map(([word, id]) => [word, modelPicture(db, id)]));
		const place = theirs.get("place");
		theirs.delete("place");
		const style = this.#stylePicture(version.style, starter, place);
		return {
			...common,
			prompt: picturePrompt(recipe, shown, concept.kind, {
				photo: photo !== undefined,
				model: modelFor,
				family: [...theirs.keys()],
				place: place !== undefined,
				style: style !== undefined,
			}),
			pictures: inOrder({ model, portrait: reference, photo, family: theirs, place, style }),
			sent,
		};
	}

	/** The batch of the picture that `batch` starts from, when the app drew it. */
	#startOf({ parentId, modelId }: Batch): Batch | undefined {
		const model = modelId === null ? undefined : candidateOfPicture(this.#db, modelId);
		const from = parentId === null ? model : candidateOf(this.#db, parentId);
		return from === undefined ? undefined : batchOf(this.#db, from.batchId);
	}

	/** What people asked to change in the pictures of `batch`, the oldest first, and its scene does not say. */
	#changesIn(batch: Batch | undefined): string[] {
		return batch === undefined || batch.revised === 1
			? []
			: [...this.#changesIn(this.#startOf(batch)), ...(isEdit(batch) && batch.asked !== null ? [batch.asked] : [])];
	}

	/** Draws a candidate and keeps its picture, or writes why there is none. */
	async #draw(candidate: Candidate, asked: Request): Promise<Picture | undefined> {
		const { prompt, pictures, referenceId, sent = new Map() } = asked;
		const db = this.#db;
		const { images } = this;
		if (images === undefined) {
			throw new Refused("noImages");
		}
		const made = {
			provider: images.name,
			model: images.model,
			prompt,
			referenceId,
			sent: sent.size === 0 ? null : JSON.stringify(Object.fromEntries(sent)),
		};
		const request = this.#spending.reserve("picture", images.model, images.highest);
		try {
			const { data, cost = images.highest } = await images.draw({ prompt, pictures });
			return db.transaction(() => {
				this.#spending.settle(request, cost);
				db.run(
					`UPDATE candidates SET state = 'drawn', picture_id = :pictureId, provider = :provider, model = :model,
						prompt = :prompt, reference_id = ${KEPT_REFERENCE}, sent = :sent, cost = :cost, drawn_at = :now
					 WHERE id = :id`,
					{
						...made,
						id: candidate.id,
						pictureId: keepPicture(db, "generated", data),
						cost,
						now: new Date().toISOString(),
					},
				);
				return modelPicture(db, candidateOf(db, candidate.id)?.pictureId ?? 0);
			});
		} catch (error) {
			const cost = (error instanceof ProviderFailed ? error.cost : undefined) ?? images.highest;
			this.#spending.settle(request, cost);
			this.#log(`candidate ${candidate.id} was not drawn`, error);
			db.run(
				`UPDATE candidates SET state = 'failed', problem = :problem, provider = :provider, model = :model,
					prompt = :prompt, reference_id = ${KEPT_REFERENCE}, sent = :sent, cost = :cost WHERE id = :id`,
				{ ...made, id: candidate.id, problem: problemOf(error), cost },
			);
			return undefined;
		}
	}

	/** Has the reviewer look at a picture. Without one, or when it fails, the picture is shown unchecked. */
	async #check(
		batch: Batch,
		{ id }: Candidate,
		{ reference, label, kind, scene, written, clothes, guard }: Request,
		picture: Picture,
	): Promise<void> {
		const db = this.#db;
		const { reviewer } = this;
		let checks: Checks | undefined;
		let cost = 0;
		let problem: Text | null = null;
		if (reviewer !== undefined) {
			try {
				const asked = { picture, reference, label, kind, scene, written, clothes, guard, language: this.#language() };
				const answer = await this.#spending.pay("reviewer", reviewer.model, reviewer.highest, () =>
					reviewer.review(asked),
				);
				({ checks, cost } = answer);
			} catch (error) {
				if (error instanceof LimitReached) {
					throw error;
				}
				this.#log(`candidate ${id} of batch ${batch.id} was not checked`, error);
				problem = "problemUnchecked";
			}
		}
		if (checks !== undefined && !checks.fully_dressed.ok) {
			this.#delete(id, checks, cost);
			return;
		}
		db.run(
			"UPDATE candidates SET state = 'ready', checks = :checks, problem = :problem, cost = cost + :cost WHERE id = :id",
			{ id, checks: checks === undefined ? null : JSON.stringify(checks), problem, cost },
		);
	}

	/** Deletes the picture of a child who is not fully dressed. The row stays, and says so. */
	#delete(id: number, checks: Checks, cost: number): void {
		const db = this.#db;
		db.transaction(() => {
			const pictureId = candidateOf(db, id)?.pictureId ?? null;
			db.run(
				`UPDATE candidates SET state = 'deleted', picture_id = NULL, checks = :checks, cost = cost + :cost,
					problem = 'problemNotDressed' WHERE id = :id`,
				{ id, checks: JSON.stringify(checks), cost },
			);
			db.run("DELETE FROM pictures WHERE id = :pictureId", { pictureId });
		});
	}

	/** The scene again, on what was wrong: by the writer, or as it was when there is none or it fails. */
	async #tighten({ conceptId, company }: Batch, sceneId: number, checks: Checks): Promise<number> {
		const db = this.#db;
		const { writer } = this;
		const scene = sceneById(db, sceneId);
		const concept = conceptOf(db, conceptId ?? 0);
		if (writer === undefined || scene === undefined || concept === undefined) {
			return sceneId;
		}
		const problems = failed(checks).map((question) => `${question}: ${checks[question].reason}`);
		try {
			const value = await this.#ofWriter(writer, () =>
				writer.tighten(concept.label, scene.text, problems, this.#language()),
			);
			const text = withPlaceOf(scene.text, this.#accompanied(value.scene, concept.label, castOf(scene.text)));
			keepWording(db, this.#language(), text, value.shown && withPlaceOf(scene.text, value.shown, "le lieu"));
			const whole = this.#joined({ ...scene, text }, this.#peopleFor(concept.label, company));
			return keepScene(db, concept.id, sceneOf(concept.label, whole, scene.withCharacter), "tightened");
		} catch (error) {
			if (error instanceof LimitReached) {
				throw error;
			}
			this.#log("the scene was not tightened", error);
			return sceneId;
		}
	}
}
