// How far each idea of a batch is, for whoever shows it: an idea keeps one place from the moment it is asked for,
// whatever is drawn for it meanwhile.

import { type Batch, type Candidate, isRedrawn, isSuggestion } from "./batches.ts";

/** One idea: the drawing that counts, or is awaited, and those before it. */
export type Slot<Drawing extends Candidate = Candidate> = {
	id: string;
	shot: Drawing | undefined;
	/** The drawings it had before, the last one first. */
	earlier: readonly Drawing[];
	step: "writing" | "drawing" | "checking" | "redrawing" | "stopped" | "done";
};

type Busy = Slot["step"] & ("writing" | "drawing" | "checking" | "redrawing");

/** Whether something is being done for an idea. */
export const isBusy = <One extends Slot>(slot: One): slot is One & { step: Busy } =>
	slot.step !== "done" && slot.step !== "stopped";

/** The ideas of a batch, in the order they were asked for, which never changes. It has none while a sign is suggested. */
export function slotsOf<Drawing extends Candidate>({
	batch,
	candidates,
}: {
	batch: Batch;
	candidates: readonly Drawing[];
}): Slot<Drawing>[] {
	if (isSuggestion(batch)) {
		return [];
	}
	const running = batch.state === "running";
	const count = candidates.length === 0 ? batch.wanted : Math.max(...candidates.map(({ place }) => place));
	return Array.from({ length: count }, (_, index) => {
		const id = `slot-${batch.id}-${index + 1}`;
		const all = candidates.filter(({ place }) => place === index + 1).sort((a, b) => b.round - a.round);
		const shot = all.find(({ replaced }) => !replaced);
		const earlier = all.filter((one) => one !== shot && one.pictureId !== null);
		if (shot === undefined) {
			return { id, shot, earlier, step: running ? "writing" : "stopped" };
		}
		if (shot.state === "waiting") {
			const next = earlier.length > 0 ? "redrawing" : "drawing";
			return { id, shot, earlier, step: running ? next : "stopped" };
		}
		if (shot.state === "drawn") {
			return { id, shot, earlier, step: running ? "checking" : "stopped" };
		}
		// A picture with a fault is drawn once more: its scene is being written again.
		const again = running && shot.state === "ready" && shot.decision === null && isRedrawn(batch, shot);
		return { id, shot, earlier, step: again ? "redrawing" : "done" };
	});
}
