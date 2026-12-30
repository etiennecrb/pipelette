// The key one presses to be heard: the same on the live display and in the studio, so that who knows one knows the other.

import { Icon } from "./icons.tsx";

/**
 * It is inside the button, whose name and word are its own. What it shows is what `data-ear` says, on the page or the
 * dialog around it: it goes down as the microphone opens, turns red once it hears, and a ring turns while what was said
 * is looked at (`.talk`).
 */
export const TalkKey = () => (
	<span class="talk">
		<Icon name="talk" class="size-[46%]" />
	</span>
);
