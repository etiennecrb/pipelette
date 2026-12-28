// Every picture ever drawn, kept or not, and why not: what a person looks at to see what goes wrong most, and to ask
// for better. Nothing here is deleted by the app, but a child who was not fully dressed, whose place stays.

import type { Database } from "../db/database.ts";
import { type Candidate, drawnCandidate, drawnCandidates } from "./batches.ts";
import { type Defect, defectsOf } from "./checks.ts";

/**
 * What became of a picture. `kept` was approved, `rejected` by a person, `aside` drawn again after the check flagged
 * it, `passed` left when another one was chosen, `waiting` is still to decide, and `deleted` was not fully dressed.
 */
export const OUTCOMES = ["kept", "waiting", "rejected", "aside", "passed", "deleted"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const isOutcome = (value: unknown): value is Outcome => (OUTCOMES as readonly unknown[]).includes(value);

export type Past = Candidate & {
	outcome: Outcome;
	/** What a person rejected it for, or else what the reviewer flagged. */
	defects: readonly Defect[];
	/** What was asked for, or `undefined` for a character's proposal, which has its draft. */
	concept: { id: number; label: string } | undefined;
	draftId: number | null;
};

type Origin = { conceptId: number | null; label: string | null; draftId: number | null; settled: number };

/** Where the pictures of a batch come from. It is settled once one of them, or a later one of the same, was approved. */
const ORIGIN = `SELECT batches.id, concept_id AS conceptId, concepts.label, draft_id AS draftId,
	EXISTS (SELECT 1 FROM candidates JOIN batches AS later ON later.id = candidates.batch_id
		WHERE candidates.decision = 'approved' AND later.id >= batches.id
			AND (later.concept_id = batches.concept_id OR later.draft_id = batches.draft_id)) AS settled
	FROM batches LEFT JOIN concepts ON concepts.id = batches.concept_id`;

function outcomeOf({ state, decision, replaced }: Candidate, settled: boolean): Outcome {
	if (state === "deleted") {
		return "deleted";
	}
	if (decision !== null) {
		return decision === "approved" ? "kept" : "rejected";
	}
	if (replaced) {
		return "aside";
	}
	return settled ? "passed" : "waiting";
}

const past = (candidate: Candidate, { conceptId, label, draftId, settled }: Origin): Past => ({
	...candidate,
	outcome: outcomeOf(candidate, settled === 1),
	defects: candidate.reason === null ? defectsOf(candidate.checks) : [candidate.reason],
	concept: conceptId === null || label === null ? undefined : { id: conceptId, label },
	draftId,
});

/** Every picture drawn, the latest first. */
export function pastPictures(db: Database): Past[] {
	const batches = new Map(db.all<Origin & { id: number }>(ORIGIN).map((batch) => [batch.id, batch]));
	return drawnCandidates(db).flatMap((candidate) => {
		const batch = batches.get(candidate.batchId);
		return batch === undefined ? [] : past(candidate, batch);
	});
}

/** One of them, by its candidate's id. */
export function pastPicture(db: Database, id: number): Past | undefined {
	const candidate = drawnCandidate(db, id);
	const batch = candidate && db.get<Origin>(`${ORIGIN} WHERE batches.id = :id`, { id: candidate.batchId });
	return batch && past(candidate, batch);
}
