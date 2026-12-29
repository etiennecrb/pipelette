// What a picture is checked for: the reviewer's questions, always the same, and what each failure asks of a fix. The
// reviewer flags and sorts. It approves nothing, and hides nothing but a child who is not fully dressed.

export const QUESTIONS = [
	"character_is_main_subject",
	"matches_reference",
	"action_readable",
	"needed_objects_only",
	"two_arms_two_hands",
	"plausible",
	"no_text",
	"fully_dressed",
] as const;
export type Question = (typeof QUESTIONS)[number];

export type Check = { ok: boolean; reason: string };
export type Checks = Record<Question, Check>;

export const failed = (checks: Checks): Question[] => QUESTIONS.filter((question) => !checks[question].ok);

/** Whether the reviewer found something wrong. One that could not look found nothing. */
export const isFaulty = (checks: Checks | undefined): boolean => checks !== undefined && failed(checks).length > 0;

/** What a person ticks to have a picture fixed, or to say why they reject it. */
export const DEFECTS = [
	"hands",
	"wrong_object",
	"too_small",
	"text",
	"not_same_character",
	"unclear",
	"impossible",
] as const;
export type Defect = (typeof DEFECTS)[number];
export const isDefect = (value: unknown): value is Defect => (DEFECTS as readonly unknown[]).includes(value);

/** What a fix asks for, for each defect. */
const REPAIRS: Record<Defect, string> = {
	hands:
		"the child has exactly two arms and two hands, each hand joined to its own arm, and any extra arm or hand is gone",
	wrong_object: "only the objects the scene names are there, each drawn as it is in real life, and any other is gone",
	too_small: "the main subject is larger and fills most of the frame, still fully visible",
	text: "every letter, number and word is gone",
	not_same_character: "the child has the face and the hair of the reference picture, and wears the clothes named below",
	unclear: "the pose shows the scene at a glance, with the face and the hands fully visible",
	impossible:
		"nothing goes through anything else, each object is held and used as in real life, each body has the proportions of its " +
		"age, and nobody in front is cut by the edge, unless the scene asks for a closer view, such as from the waist up",
};

/** The defect each failed question is. A child not fully dressed is never fixed: the picture is gone. */
const DEFECT_OF: Record<Question, Defect | undefined> = {
	character_is_main_subject: "too_small",
	matches_reference: "not_same_character",
	action_readable: "unclear",
	needed_objects_only: "wrong_object",
	two_arms_two_hands: "hands",
	plausible: "impossible",
	no_text: "text",
	fully_dressed: undefined,
};

/** The defects the reviewer found, as a person would tick them. */
export function defectsOf(checks: Checks | undefined): Defect[] {
	const found = checks === undefined ? [] : failed(checks).map((question) => DEFECT_OF[question]);
	return DEFECTS.filter((defect) => found.includes(defect));
}

/** What `defects` ask of the next picture, in the words of the app: nothing when there are none. */
export const repairOf = (defects: readonly Defect[]): string =>
	defects.length === 0 ? "" : `${defects.map((defect) => REPAIRS[defect]).join("; ")}.`;

/** The one instruction that changes a picture: what a person asks for, and what puts its faults right. */
export const changeOf = (asked: string | undefined, repair: string): string =>
	[asked === undefined ? "" : `change this, which the family asks for: ${JSON.stringify(asked)}.`, repair]
		.filter((part) => part !== "")
		.join(" Also, ");
