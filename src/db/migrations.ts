// The database's shape, one numbered step at a time. Steps run in order as the app starts, forward only. One that has
// been released is never edited: a change is a new step, with a test on a database of the version before.

/** Each step's SQL. A database at version N has had the first N. */
export const MIGRATIONS: readonly string[] = [
	`
	-- What the family chose, a name and a JSON value (bank/settings.ts).
	CREATE TABLE settings (
		name TEXT PRIMARY KEY,
		value TEXT NOT NULL
	) STRICT, WITHOUT ROWID;

	-- Every picture kept, as it came. Its origin says who may be sent it: see modelPicture (bank/pictures.ts).
	CREATE TABLE pictures (
		id INTEGER PRIMARY KEY,
		origin TEXT NOT NULL CHECK (origin IN ('generated', 'starter', 'drawing', 'upload', 'arasaac')),
		type TEXT NOT NULL CHECK (type IN ('image/jpeg', 'image/png', 'image/webp')),
		width INTEGER NOT NULL CHECK (width > 0),
		height INTEGER NOT NULL CHECK (height > 0),
		data BLOB NOT NULL,
		created_at TEXT NOT NULL
	) STRICT;
	CREATE TRIGGER pictures_never_change BEFORE UPDATE ON pictures
		BEGIN SELECT RAISE(ABORT, 'a picture never changes'); END;

	-- A recipe is a character, a style, the rules and a reference picture. Changing one makes the next version.
	CREATE TABLE recipes (
		version INTEGER PRIMARY KEY CHECK (version > 0),
		character TEXT NOT NULL,
		style TEXT NOT NULL,
		rules TEXT NOT NULL,
		reference_id INTEGER NOT NULL REFERENCES pictures (id),
		created_by TEXT NOT NULL,
		created_at TEXT NOT NULL
	) STRICT;
	CREATE TRIGGER recipes_never_change BEFORE UPDATE ON recipes
		BEGIN SELECT RAISE(ABORT, 'a recipe version never changes'); END;

	-- A character being made: described, or drawn, until one of its pictures is chosen as a recipe's reference.
	CREATE TABLE drafts (
		id INTEGER PRIMARY KEY,
		character TEXT NOT NULL,
		style TEXT NOT NULL,
		drawing_id INTEGER REFERENCES pictures (id),
		created_by TEXT NOT NULL,
		created_at TEXT NOT NULL
	) STRICT;

	-- One thing said to a child. 'aliases' is what its next card will answer to, a JSON list. Until its kind is chosen,
	-- by a person or by the starter, the writer may say it.
	CREATE TABLE concepts (
		id INTEGER PRIMARY KEY,
		label TEXT NOT NULL,
		normal TEXT NOT NULL UNIQUE,
		kind TEXT NOT NULL CHECK (kind IN ('action', 'place', 'object', 'core')),
		kind_chosen INTEGER NOT NULL DEFAULT 0 CHECK (kind_chosen IN (0, 1)),
		aliases TEXT NOT NULL DEFAULT '[]',
		created_at TEXT NOT NULL
	) STRICT;

	-- What a concept's pictures show. An edit is the next number; the earlier ones stay, with their pictures.
	CREATE TABLE scenes (
		id INTEGER PRIMARY KEY,
		concept_id INTEGER NOT NULL REFERENCES concepts (id),
		number INTEGER NOT NULL,
		text TEXT NOT NULL,
		with_character INTEGER NOT NULL CHECK (with_character IN (0, 1)),
		source TEXT NOT NULL CHECK (source IN ('starter', 'writer', 'person', 'tightened')),
		created_at TEXT NOT NULL,
		UNIQUE (concept_id, number)
	) STRICT;
	CREATE TRIGGER scenes_never_change BEFORE UPDATE ON scenes
		BEGIN SELECT RAISE(ABORT, 'a scene never changes'); END;

	-- A family's photo of a real place or object, to draw from: deleted once its batch is decided.
	CREATE TABLE photos (
		id INTEGER PRIMARY KEY,
		type TEXT NOT NULL CHECK (type IN ('image/jpeg', 'image/png', 'image/webp')),
		data BLOB NOT NULL,
		created_at TEXT NOT NULL
	) STRICT;

	-- One click on Generate, Retry, Fix or a new character: what it was asked for, and how far it is.
	CREATE TABLE batches (
		id INTEGER PRIMARY KEY,
		concept_id INTEGER REFERENCES concepts (id),
		draft_id INTEGER REFERENCES drafts (id),
		scene_id INTEGER REFERENCES scenes (id),
		recipe_version INTEGER REFERENCES recipes (version),
		photo_id INTEGER REFERENCES photos (id) ON DELETE SET NULL,
		parent_id INTEGER REFERENCES candidates (id),
		instruction TEXT,
		wanted INTEGER NOT NULL CHECK (wanted BETWEEN 1 AND 8),
		state TEXT NOT NULL DEFAULT 'running' CHECK (state IN ('running', 'paused', 'done')),
		problem TEXT,
		created_by TEXT NOT NULL,
		created_at TEXT NOT NULL,
		CHECK ((concept_id IS NULL) <> (draft_id IS NULL)),
		CHECK ((parent_id IS NULL) = (instruction IS NULL))
	) STRICT;
	CREATE INDEX batches_by_concept ON batches (concept_id);

	-- One picture asked for: 'waiting' until it is drawn, then 'drawn' until it is checked. 'failed' got none, and
	-- 'deleted' lost its own because the child was not fully dressed.
	CREATE TABLE candidates (
		id INTEGER PRIMARY KEY,
		batch_id INTEGER NOT NULL REFERENCES batches (id),
		round INTEGER NOT NULL,
		place INTEGER NOT NULL,
		scene_id INTEGER REFERENCES scenes (id),
		state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'drawn', 'ready', 'failed', 'deleted')),
		picture_id INTEGER REFERENCES pictures (id),
		provider TEXT,
		model TEXT,
		prompt TEXT,
		reference_id INTEGER REFERENCES pictures (id),
		cost REAL NOT NULL DEFAULT 0,
		checks TEXT,
		problem TEXT,
		decision TEXT CHECK (decision IN ('approved', 'rejected')),
		reason TEXT,
		decided_by TEXT,
		decided_at TEXT,
		drawn_at TEXT,
		UNIQUE (batch_id, round, place),
		CHECK ((state IN ('drawn', 'ready')) = (picture_id IS NOT NULL)),
		CHECK ((decision IS NULL) = (decided_by IS NULL))
	) STRICT;

	-- The bank: what the live display shows. A person approved each one, and one replaced or put away is archived.
	CREATE TABLE cards (
		id INTEGER PRIMARY KEY,
		concept_id INTEGER NOT NULL REFERENCES concepts (id),
		picture_id INTEGER NOT NULL REFERENCES pictures (id),
		crop TEXT,
		source TEXT NOT NULL CHECK (source IN ('candidate', 'starter', 'upload', 'arasaac')),
		candidate_id INTEGER REFERENCES candidates (id),
		recipe_version INTEGER REFERENCES recipes (version),
		credit TEXT,
		approved_by TEXT NOT NULL CHECK (approved_by <> ''),
		approved_at TEXT NOT NULL,
		archived_at TEXT,
		CHECK ((source = 'arasaac') = (credit IS NOT NULL)),
		CHECK ((source = 'candidate') = (candidate_id IS NOT NULL))
	) STRICT;
	CREATE UNIQUE INDEX one_active_card_per_concept ON cards (concept_id) WHERE archived_at IS NULL;

	-- The words a card answers to. 'active' follows the card, so that no two active cards share one.
	CREATE TABLE aliases (
		card_id INTEGER NOT NULL REFERENCES cards (id),
		text TEXT NOT NULL,
		normal TEXT NOT NULL CHECK (normal <> ''),
		active INTEGER NOT NULL CHECK (active IN (0, 1)),
		PRIMARY KEY (card_id, normal)
	) STRICT, WITHOUT ROWID;
	CREATE UNIQUE INDEX one_active_card_per_alias ON aliases (normal) WHERE active = 1;
	CREATE TRIGGER aliases_follow_their_card_in BEFORE INSERT ON aliases
		WHEN NEW.active <> (SELECT archived_at IS NULL FROM cards WHERE id = NEW.card_id)
		BEGIN SELECT RAISE(ABORT, 'an alias is active as its card is'); END;
	CREATE TRIGGER aliases_follow_their_card BEFORE UPDATE ON aliases
		WHEN NEW.active <> (SELECT archived_at IS NULL FROM cards WHERE id = NEW.card_id)
		BEGIN SELECT RAISE(ABORT, 'an alias is active as its card is'); END;
	CREATE TRIGGER cards_carry_their_aliases AFTER UPDATE OF archived_at ON cards
		BEGIN UPDATE aliases SET active = (NEW.archived_at IS NULL) WHERE card_id = NEW.id; END;

	-- Every request to a provider. Written at its highest cost before it is sent, then corrected: a request that a
	-- crash cut short stays counted.
	CREATE TABLE requests (
		id INTEGER PRIMARY KEY,
		day TEXT NOT NULL,
		at TEXT NOT NULL,
		purpose TEXT NOT NULL CHECK (purpose IN ('picture', 'writer', 'reviewer', 'transcription', 'matcher')),
		model TEXT NOT NULL,
		cost REAL NOT NULL CHECK (cost >= 0)
	) STRICT;
	CREATE INDEX requests_by_day ON requests (day);
	`,
	`
	-- The adult of the family a person chose for a batch, by their number in the recipe. NULL: each in turn.
	ALTER TABLE batches ADD COLUMN adult INTEGER;
	`,
	`
	-- The other child of the family a person chose for a batch, by their number in the recipe. NULL: whom the words name.
	ALTER TABLE batches ADD COLUMN sibling INTEGER;
	`,
	`
	-- What each place looks like, the same in every picture. One a person removed stays for the scenes that have it.
	CREATE TABLE places (
		id INTEGER PRIMARY KEY,
		name TEXT NOT NULL,
		description TEXT NOT NULL,
		created_at TEXT NOT NULL,
		removed_at TEXT
	) STRICT;
	`,
	`
	-- What a text the writer made in English is in the language of the family, who read and change that one.
	CREATE TABLE wordings (
		id INTEGER PRIMARY KEY,
		language TEXT NOT NULL,
		text TEXT NOT NULL,
		shown TEXT NOT NULL,
		UNIQUE (language, text)
	) STRICT;
	`,
	`
	-- What a person asked for in their own words: a whole picture, or a change to the one it starts from.
	ALTER TABLE batches ADD COLUMN asked TEXT;
	-- A picture whose composition is kept, when it is no candidate's: the starter's, or a card's drawn with other people.
	ALTER TABLE batches ADD COLUMN model_id INTEGER REFERENCES pictures (id);
	-- The words that keep its card off the live display, a JSON list.
	ALTER TABLE concepts ADD COLUMN avoid TEXT NOT NULL DEFAULT '[]';
	-- The English of what a family typed in its language, which is what the models are told.
	CREATE TABLE translations (
		typed TEXT PRIMARY KEY,
		english TEXT NOT NULL
	) STRICT;
	`,
	`
	-- When a person left a batch's pictures aside: they wait for nobody any more. NULL: they never did.
	ALTER TABLE batches ADD COLUMN dropped_at TEXT;
	-- A word they were told to sign waits until they drop it from now on. Those from before were left there, and stay so.
	UPDATE batches SET dropped_at = created_at WHERE problem = 'abstractWord';
	`,
	`
	-- Whether the scene of a batch already says what was asked to be changed: 1 once the writer wrote it again so.
	ALTER TABLE batches ADD COLUMN revised INTEGER NOT NULL DEFAULT 0 CHECK (revised IN (0, 1));
	`,
	`
	-- The bath, the shower and the toilet are where one goes. The starter and the writer said objects, since nobody is
	-- drawn there. What a person called an action stays one.
	UPDATE concepts SET kind = 'place' WHERE kind = 'object' AND normal IN (
		'bain', '(le) bain', 'prendre un bain', 'prendre (le) bain', 'douche', '(le) douche', 'prendre une douche',
		'prendre (le) douche', '(se) doucher', 'toilettes', '(le) toilettes', 'aller aux toilettes', 'faire pipi', 'faire caca'
	);
	`,
	`
	-- Whom of the family a person chose for a batch, and where, as JSON: the numbers of the adults and of the other
	-- children, and the name of the place. NULL: nothing was chosen. It takes the place of one adult and one child.
	ALTER TABLE batches ADD COLUMN company TEXT;
	UPDATE batches SET company = json_patch('{}', json_object(
		'adult', json('[' || adult || ']'), 'sibling', json('[' || sibling || ']')
	)) WHERE adult IS NOT NULL OR sibling IS NOT NULL;
	ALTER TABLE batches DROP COLUMN adult;
	ALTER TABLE batches DROP COLUMN sibling;
	`,
	`
	-- The picture that whatever happens in a place is drawn from. That of a person is in the recipe, with their words.
	ALTER TABLE places ADD COLUMN picture_id INTEGER REFERENCES pictures (id);
	-- Whose picture a draft proposes, as they were called and described then: someone of the family, by their number in the
	-- recipe, or a place. NULL: the child's. The model is a page that shows them already.
	ALTER TABLE drafts ADD COLUMN subject TEXT CHECK (subject IN ('adult', 'sibling', 'place'));
	ALTER TABLE drafts ADD COLUMN subject_id INTEGER;
	ALTER TABLE drafts ADD COLUMN name TEXT;
	ALTER TABLE drafts ADD COLUMN description TEXT;
	ALTER TABLE drafts ADD COLUMN model_id INTEGER REFERENCES pictures (id);
	-- The pictures of theirs that went with a request, as JSON: each one by the word its scene has for them, such as
	-- "adult_2". NULL: none did.
	ALTER TABLE candidates ADD COLUMN sent TEXT;
	`,
	`
	-- How much the live display shows a concept, as one number and no history: the moment, in milliseconds, when a single
	-- use would count as much as all it had, each of which counts half as much after a week (bank/uses.ts). NULL: never.
	ALTER TABLE concepts ADD COLUMN used_at INTEGER;
	`,
	`
	-- How the picture of each person and place was drawn, which the bank asks for every card that shows them.
	CREATE INDEX candidates_by_picture ON candidates (picture_id);
	`,
];
