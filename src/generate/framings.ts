// The framings that work: a pose, an angle and a distance that gave pictures a person approved, for the writer to start
// from. A model left to itself finds a new pose each time, and most new poses are drawn badly. The ones measured, and
// how, are in evals/README.md: add one only for pictures that were looked at.

import type { Kind } from "../bank/bank.ts";

export type Framing = {
	name: string;
	/** What it is for. A place or a thing never takes a framing of an action, nor the other way round. */
	for: "action" | "place or object";
	/** The child of the bank, only the people of the place, or nobody at all. */
	shows: "the child" | "its own people" | "nobody";
	when: string;
	how: string;
	/** A scene as the writer should write one. */
	example: string;
};

export const FRAMINGS: readonly Framing[] = [
	{
		name: "at_table",
		for: "action",
		shows: "the child",
		when: "what is done sitting at a table: eating, drawing, cutting, a game",
		how: "three-quarter angle, the child, the chair and the small table all whole. One hand does the gesture, the other lies flat on the table or holds the thing still.",
		example:
			"The child sits on a small wooden chair at a low wooden table, seen from a three-quarter angle, in {their} {top}, {bottom} and {shoes}. One hand holds a sheet of white paper flat on the table, the other holds a thick red crayon, its tip on the paper.",
	},
	{
		name: "close_face",
		for: "action",
		shows: "the child",
		when: "a small gesture at the mouth or the face that would be lost from afar: teeth, glasses, a hat",
		how: "from the front, from the waist up, the face large. One hand holds the object against the face, the other holds one other useful object at chest height, or nothing.",
		example:
			"The child is seen from the front, from the waist up, smiling wide with {their} teeth showing. One hand holds a green toothbrush against {their} front teeth. The other hand holds a white cup at chest height.",
	},
	{
		name: "on_chair",
		for: "action",
		shows: "the child",
		when: "a calm gesture on oneself: hair, nose, hands, socks",
		how: "three-quarter angle, sitting on a small wooden chair, the whole child. One hand does the gesture, the other holds the same object or lies flat on the knee.",
		example:
			"The child sits on a small wooden chair, seen from a three-quarter angle, in {their} {top}, {bottom} and {shoes}. One hand holds a hairbrush against the hair at the side of {their} head, the other hand lies flat on {their} knee.",
	},
	{
		name: "on_floor",
		for: "action",
		shows: "the child",
		when: "playing, building, looking at something small",
		how: "from the front, cross-legged on the floor, the thing in front of the child, both hands seen and the face not hidden.",
		example:
			"The child sits cross-legged on the floor, seen from the front, behind a tower of four large coloured wooden blocks, placing a fifth block on top with one hand, the other hand on {their} knee.",
	},
	{
		name: "standing_at",
		for: "action",
		shows: "the child",
		when: "a gesture made standing, on one thing: drinking, watering, laying the table, washing hands, tidying",
		how: "from the side or a three-quarter angle, the whole child, standing beside the thing. Both hands are on the one object that matters, each named with its place on it.",
		example:
			"The child stands beside a low wooden table, seen from a three-quarter angle, in {their} {top}, {bottom} and {shoes}. Both hands hold a blue watering can, one on its handle and one under its base, its spout over the soil of a potted plant, a thin stream of water falling into the pot.",
	},
	{
		name: "on_something_big",
		for: "action",
		shows: "the child",
		when: "using something bigger than the child: a slide, stairs, a car seat, an armchair, a swing",
		how: "three-quarter angle, the thing whole and the child whole on it, at the start of the movement. Each hand and each foot has a named place on the thing.",
		example:
			"The child sits at the top of a small red slide, seen from a three-quarter angle, in {their} {top}, {bottom} and {shoes}. Each hand holds one side rail, and both feet are on the slide, ready to go down.",
	},
	{
		name: "gesture_alone",
		for: "action",
		shows: "the child",
		when: "a gesture that needs no object: waving, clapping, pointing, waiting",
		how: "from the front, standing, the whole child, on the plain background with nothing else at all: no door, no bag. One arm makes the gesture well away from the body, the other hangs down.",
		example:
			"The child stands facing us, seen from the front, smiling, in {their} {top}, {bottom} and {shoes}. One arm is raised high to the side, the palm open towards us, waving. The other arm hangs down by {their} side. Nothing else is in the picture.",
	},
	{
		name: "feeling_and_its_cause",
		for: "action",
		shows: "the child",
		when: "a feeling: happy, sad, angry, afraid, surprised, proud",
		how: "three-quarter front angle, close enough for the face to be large, the child sitting or kneeling, whole. The cause is right beside the child, large, in full colour, and nothing else is there. The head is turned towards it, both eyebrows, both eyes and the mouth in sight. Each hand has a named place, away from the face.",
		example:
			"The child kneels on the floor, large and close to us, seen from a three-quarter front angle, in {their} {top}, {bottom} and {shoes}. Right in front of {them}, a pink ice cream has fallen upside down on the floor, its cone in the air. The child looks at it, the inner ends of the eyebrows raised, the eyes wet, the corners of the mouth turned down, one tear on the cheek. Both hands lie open on {their} knees. Nothing else is in the picture.",
	},
	{
		name: "arriving_in_a_place",
		for: "action",
		shows: "the child",
		when: "going to a place that has an inside: a restaurant, the library, the hairdresser's, the canteen, a friend's home",
		how: "inside the place, three-quarter angle, its open door at one side. The child, whole and in front, and {adult} walk in, hand in hand, already one step past the door, and look at what is there. The life of the place is all around them: the people who work there, and others who do what one does there.",
		example:
			"The child, in {their} {top}, {bottom} and {shoes}, and {adult} walk hand in hand into a restaurant, one step inside its open door, seen from inside the room at a three-quarter angle, and look at the tables with a smile. All around them, people sit and eat at tables with white tablecloths, plates and glasses. A waiter with short black hair, in a white shirt and a black apron, carries two plates of food and welcomes them.",
	},
	{
		name: "going_somewhere",
		for: "action",
		shows: "the child",
		when: "walking, running, leaving, coming home, and going to a place without an inside, or known by its front: the park, the bakery",
		how: "from the side at a slight angle. On one half of the picture, the place they go to, large, near, in full colour and hidden by nobody. On the other half, the child, whole and in front, and {adult} walk towards it, hand in hand, in the middle of a step, and both look at it.",
		example:
			"On the right half of the picture, a small bakery, near and as tall as the picture, with a dark red wooden front and a large window full of loaves, baguettes and round rolls, hidden by nobody. On the left half, the child, whole and in front, in {their} {top}, {bottom} and {shoes}, and {adult} walk towards it, hand in hand, seen from the side at a slight angle, and both look at the bakery with a smile.",
	},
	{
		name: "beside_the_water",
		for: "action",
		shows: "the child",
		when: "swimming, or playing at a pool or a beach",
		how: "a three-quarter front angle, the child whole on the dry edge and upright, the water large right behind or in front. Both arms hold one thing that is for swimming.",
		example:
			"The child sits on the pale tiled edge of a swimming pool, seen from a three-quarter front angle, in {their} {top} and {shoes}, only the feet in the clear blue water, which makes a small splash. Both hands hold a yellow foam board flat on {their} lap. A metal ladder goes down into the water beside {them}.",
	},
	{
		name: "with_an_adult",
		for: "action",
		shows: "the child",
		when: "what takes two: a hug, holding hands, being carried",
		how: "a three-quarter angle, {adult} kneels, so that both faces are close and the child stays the subject. Every arm can be followed to its hand.",
		example:
			"{Adult} kneels upright on the floor, seen from a three-quarter front angle. The child stands behind the adult, {their} cheek on the adult's shoulder, both arms around the adult's shoulders, each hand flat on the adult's chest. The adult's hands hold the child's forearms, and both smile.",
	},
	{
		name: "place_and_what_one_gets",
		for: "place or object",
		shows: "the child",
		when: "a small shop known by the one thing one brings back from it, which its window shows: the bakery, the florist's",
		how: "the front of the place behind, three-quarter angle, from edge to edge of the picture. In the foreground, close to us and away from the corner, the child stands whole, facing us, half as tall as the picture, and holds up the thing one gets there, large and easy to see. {Adult} stands right beside the child, one hand on the child's shoulder, the other arm hanging down.",
		example:
			"In the foreground, close to us and half as tall as the picture, the child stands whole, facing us, in {their} {top}, {bottom} and {shoes}. Both hands hold one long golden baguette upright against {their} chest, half of it out of its paper bag. Right beside {them} stands {adult}, whole, one hand on the child's shoulder, the other arm hanging down. Just behind them, a bakery fills the picture from edge to edge, seen from a three-quarter angle, with a dark red wooden front and a large window full of loaves, baguettes and round rolls.",
	},
	{
		name: "inside_a_place",
		for: "place or object",
		shows: "the child",
		when: "a place where many come for the same thing: a supermarket, a restaurant, a library, a museum, a pharmacy, a market",
		how: "in the middle of the place, wide, three-quarter angle: what fills it runs along both sides to the back, large and in colour. In front, close to us, the child, whole, and {adult} do together the one thing one does there, and look at it. Behind them, smaller, someone who works there is at work, and a few others do the same thing as they do.",
		example:
			"In the middle of a supermarket aisle, seen from its end, with long shelves full of colourful boxes, tins, bottles and fruit on both sides, running to the back. The child, in {their} {top}, {bottom} and {shoes}, puts a carton of milk into the shopping trolley that {adult} pushes, and both look at it. Behind them, smaller, other shoppers fill their baskets, and a cashier in a green apron sits at her till at the end of the aisle.",
	},
	{
		name: "place_one_travels_from",
		for: "place or object",
		shows: "the child",
		when: "a place where one takes a train, a plane or a boat: a station, an airport, a port",
		how: "the building or the hall of the place, large, with its big clock, and the train, the plane or the boats in sight beside it or behind it, never alone. In front, the child, whole, and {adult} walk hand in hand, each pulling a small suitcase, and look at where they go. Around them, smaller, other travellers wait with their bags, walk or get on.",
		example:
			"On the platform of a busy railway station. The station building stands large behind, long and of pale stone, with tall arched windows and a big round clock with hands and no numbers, and a white train waits along the platform. In front, the child, in {their} {top}, {bottom} and {shoes}, and {adult} walk hand in hand towards the train, each pulling a small suitcase, and look at it. Around them, smaller, other travellers wait on a bench with their bags, talk, or get on the train.",
	},
	{
		name: "watching",
		for: "place or object",
		shows: "the child",
		when: "a place where one goes to watch something: a cinema, a theatre, a puppet show, an aquarium",
		how: "from behind those who watch, a little above, at a three-quarter angle. In front, large and close to us, the child and {adult} sit or stand side by side, seen from behind, their heads turned to what they watch, half their faces in sight. Around them is what only that place has, such as rows of red seats, a curtain or a stage. What they watch is farther and paler than they are, and a screen shows nothing but a soft light: what is on it would be named instead of the place.",
		example:
			"Inside a dark cinema, seen from behind, a little from above and at a three-quarter angle. In front, large and close to us, the child, in {their} {top}, {bottom} and {shoes}, and {adult}, sit side by side on red seats, their heads turned towards the screen, half their faces in sight. The child holds a big striped box of popcorn on {their} lap with both hands. Rows of red seats with a few people, seen from behind, go down to a wide screen at the back, which glows with a plain soft white light, with nothing drawn on it.",
	},
	{
		name: "at_a_screen",
		for: "action",
		shows: "the child",
		when: "what is watched on a screen at home: the television, a cartoon, a tablet, a video call",
		how: "from the side, three-quarter angle. The child sits, large and close to us, the face in sight and turned to the screen. The screen is smaller than the child, on the other side, seen at a sharp angle, and shows only a few pale soft shapes of colour.",
		example:
			"The child sits on a large grey sofa, large and close to us, seen from the side at a three-quarter angle, in {their} {top}, {bottom} and {shoes}, both hands on {their} knees, and smiles at a television. The television stands on a low wooden stand on the other side of the picture, smaller than the child and turned to {them}, so that we see it at a sharp angle. It shows only pale, soft shapes of colour.",
	},
	{
		name: "going_in",
		for: "place or object",
		shows: "the child",
		when: "a vehicle one gets into: a bus, a train, a plane, a boat",
		how: "the vehicle, large, three-quarter angle, its open door in sight and close to the ground. The child, whole, and {adult} go in together, hand in hand, seen from the side, both turned towards the door: the adult already stands inside it, and the child steps in from the ground. Nothing is put under their feet. What one always takes there is in the adult's other hand, in a bright colour, such as a suitcase for a train or a plane.",
		example:
			"A large red city bus fills most of the picture, seen whole from a three-quarter front angle, its front door open. {Adult} stands in the doorway of the bus, holding the hand of the child, in {their} {top}, {bottom} and {shoes}, who steps up from the pavement into the bus. Both are seen from the side, turned towards the inside, and smile. Behind the wide windows, a few people sit on the seats, and a driver sits at the wheel.",
	},
	{
		name: "place_and_whom_one_meets",
		for: "place or object",
		shows: "the child",
		when: "a place known by the person one sees there, and whose building says nothing: the doctor's, the dentist's, the hairdresser's",
		how: "inside, never the building. The one big piece of furniture of the place, three-quarter angle, the child sitting on it, and the person at work on one side, in the clothes of the job, using on the child the one tool everyone knows: the doctor's stethoscope, the hairdresser's open scissors at the tips of the hair, the dentist's little round mirror. The tool is large enough to be seen at once. On the other side, {adult}, who came with the child, holds the child's hand. Every arm can be followed to its hand.",
		example:
			"Inside a doctor's room, seen from a three-quarter angle. The child, in {their} {top}, {bottom} and {shoes}, sits on the edge of a green examination couch. At the right, a doctor in a white coat, a stethoscope in the ears, holds its round end against the child's {top} with one hand, the other hand resting on the couch. At the left, {adult} stands close and holds the child's hand. The child's other hand lies flat on the couch.",
	},
	{
		name: "place_with_its_people",
		for: "place or object",
		shows: "the child",
		when: "a place that makes no sense empty, since it is made by the many people there: school, the nursery, the canteen, the playground, the market, a birthday party",
		how: "inside when the place has an inside, three-quarter angle, the place large all around and lively. The child, whole, in front and close to us, the largest of all, does what one does there. Behind, smaller, five or six other people of the place, such as other children at school, each with other hair and other clothes, in small groups that each do one simple thing. The adult who looks after the child, or came along, is there too.",
		example:
			"Inside a lively nursery school classroom, seen from a three-quarter angle. On the wall behind, large and in plain sight, a wide whiteboard in a metal frame, on which the teacher, standing beside it in a grey dress and black tights, draws a big blue sun with a marker. In front, close to us, the child sits at a small school table, whole, the face turned towards us, in {their} {top}, {bottom} and {shoes}, one hand drawing on a sheet of paper with a thick red crayon, the other flat on the paper, a red school bag hanging on the back of {their} chair. Behind {them}, smaller, six other children, each with other hair and other clothes, sit at rows of small tables and look at the whiteboard.",
	},
	{
		name: "using_the_thing",
		for: "place or object",
		shows: "the child",
		when: "a thing the child knows by using it: a bicycle, a comforter, a pushchair",
		how: "the thing is whole, hidden by nothing that tells what it is, turned to show its best side. The child uses it in the plainest way and looks at it.",
		example:
			"A small red bicycle with training wheels, seen whole from the side at a slight angle. The child, in {their} {top}, {bottom}, {shoes} and a blue helmet, sits on its saddle, both hands on the handlebar and one foot on the pedal we see.",
	},
	{
		name: "place_and_its_own_people",
		for: "place or object",
		shows: "its own people",
		when: "a place that people make, shown without the child: a station, a supermarket, a restaurant, a school, a market",
		how: "from a little above, wide, three-quarter angle: the signs of the place, large and in plain sight, fill most of the picture. Its own people are there, small and few, five to eight of them, each with other hair and other clothes, and do what one does there. None of them is the child.",
		example:
			"A railway station on an ordinary day, seen from a little above at a three-quarter angle. The station building stands large in the middle, long and of pale stone, with tall arched windows, a wide door and a big round clock with hands and no numbers. In front of it, a white train stands along the platform. Seven travellers, small, with other hair and other clothes, walk with their suitcases, sit on a bench or get on the train.",
	},
	{
		name: "place_alone",
		for: "place or object",
		shows: "nobody",
		when: "a place one often finds empty, and still knows at a glance: a swimming pool, a beach, a forest, a house, a bathroom",
		how: "from a little above, three-quarter angle, the one thing that makes the place filling most of the picture, with two or three objects that are found only there. Nobody.",
		example:
			"An indoor swimming pool, seen from the edge at a three-quarter angle, a little from above: clear blue water with small ripples, one metal ladder going down into it, and a yellow foam board and an orange swimming ring on the tiled floor beside it. The place is empty.",
	},
	{
		name: "thing_alone",
		for: "place or object",
		shows: "nobody",
		when: "a thing known at a glance by its shape: a car, an apple, a bed, a cup",
		how: "one single thing, whole, large, in the middle, from the side at a slight angle, in its most common colour. Nothing else but what it stands on. Nobody.",
		example:
			"A blue family car, seen whole from the side at a slight angle, on a patch of grey road. Its doors are closed and its seats are empty.",
	},
];

/** Whether the child does something, or a place or a thing is what the picture is about. An abstract word is a gesture. */
export const isOfAThing = (kind: Kind): boolean => kind === "place" || kind === "object";

/** The framings, as the writer reads them. */
export const framingsText = (): string =>
	FRAMINGS.map(
		({ name, for: kind, shows, when, how, example }) =>
			`- ${name} (${kind}, shows ${shows}), for ${when}.\n  How: ${how}\n  Example: ${example}`,
	).join("\n");
