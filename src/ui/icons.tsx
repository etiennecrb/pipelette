// The icons are Lucide's, some of them from Feather: their licences are in icons.LICENSE, beside this file.

const SHAPES = {
	add: () => <path d="M5 12h14M12 5v14" />,
	back: () => <path d="m12 19-7-7 7-7M19 12H5" />,
	bank: () => (
		<>
			<rect width="7" height="7" x="3" y="3" rx="1" />
			<rect width="7" height="7" x="14" y="3" rx="1" />
			<rect width="7" height="7" x="14" y="14" rx="1" />
			<rect width="7" height="7" x="3" y="14" rx="1" />
		</>
	),
	character: () => (
		<>
			<circle cx="12" cy="8" r="5" />
			<path d="M20 21a8 8 0 0 0-16 0" />
		</>
	),
	chevron: () => <path d="m9 18 6-6-6-6" />,
	close: () => <path d="M18 6 6 18M6 6l12 12" />,
	crop: () => <path d="M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2" />,
	edit: () => (
		<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM15 5l4 4" />
	),
	heard: () => (
		<path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4" />
	),
	history: () => <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2" />,
	help: () => (
		<>
			<circle cx="12" cy="12" r="10" />
			<path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5M12 17h.01" />
		</>
	),
	listen: () => <path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3" />,
	live: () => (
		<>
			<rect width="16" height="20" x="4" y="2" rx="2" />
			<path d="M12 18h.01" />
		</>
	),
	menu: () => (
		<>
			<rect width="18" height="18" x="3" y="3" rx="2" />
			<path d="M9 3v18" />
		</>
	),
	picture: () => (
		<>
			<path d="M16 5h6M19 2v6M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5" />
			<path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
			<circle cx="9" cy="9" r="2" />
		</>
	),
	print: () => (
		<>
			<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
			<path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" />
			<rect x="6" y="14" width="12" height="8" rx="1" />
		</>
	),
	review: () => (
		<>
			<path d="M22 12h-6l-2 3h-4l-2-3H2" />
			<path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11" />
		</>
	),
	search: () => (
		<>
			<path d="m21 21-4.34-4.34" />
			<circle cx="11" cy="11" r="8" />
		</>
	),
	settings: () => (
		<>
			<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
			<circle cx="12" cy="12" r="3" />
		</>
	),
	talk: () => (
		<>
			<path d="M12 19v3M19 10v2a7 7 0 0 1-14 0v-2" />
			<rect x="9" y="2" width="6" height="13" rx="3" />
		</>
	),
};

export type IconName = keyof typeof SHAPES;

/** An icon beside its words, or in a control that has a name of its own. */
export function Icon({ name, class: className = "size-4" }: { name: IconName; class?: string }) {
	const Shape = SHAPES[name];
	return (
		<svg
			class={className}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<Shape />
		</svg>
	);
}
