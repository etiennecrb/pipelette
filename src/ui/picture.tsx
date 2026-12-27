import type { Crop } from "../bank/bank.ts";

/** What of a picture to draw, and where its bytes are served. */
export type Shown = { pictureId: number; width: number; height: number; crop?: Crop | undefined };

/** The square a crop keeps, or the whole picture, as an SVG's viewBox. */
function viewBox({ width, height, crop }: Shown): string {
	const side = Math.min(width, height);
	return crop === undefined
		? `0 0 ${width} ${height}`
		: `${crop.x * side} ${crop.y * side} ${crop.size * side} ${crop.size * side}`;
}

/**
 * A picture through its crop. An SVG does it with attributes alone: the page's policy lets no style be written in it,
 * and the picture's own bytes never change. `from` is the part of the app that serves it, `/studio` or `/live`.
 */
export function PictureView({
	shown,
	label,
	from,
	class: className,
}: {
	shown: Shown;
	label: string;
	from: "/studio" | "/live";
	class?: string;
}) {
	const { pictureId, width, height } = shown;
	return (
		<svg class={className ?? "aspect-square w-full"} viewBox={viewBox(shown)} role="img" aria-label={label}>
			<title>{label}</title>
			<image href={`${from}/pictures/${pictureId}`} width={width} height={height} />
		</svg>
	);
}
