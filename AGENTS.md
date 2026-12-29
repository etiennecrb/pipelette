# AGENTS.md

Instructions for coding agents working in this repository. This is the only agent instructions file.

## What Pipelette is

Pipelette is a self-hosted picture library for a young child: an adult makes and approves pictures in the studio, and the live display shows the matching one as a parent speaks. It is one TypeScript process on Node 24: Hono, server-rendered Hono JSX with Basecoat and htmx, and one SQLite file. Read [README.md](README.md) for what it is, [ARCHITECTURE.md](ARCHITECTURE.md) for the decisions and their reasons, and the code for the how.

## Repository map

- `src/config.ts`: every setting read from the environment, here alone. `src/i18n.ts`: every word of the interface.
- `src/bank/`: cards, pictures, the family's settings, spending. The app calls the bank the library, *l'imagier* in French. `src/recipe/`: the character, the style, the prompt, and what a child is never drawn in.
- `src/generate/`: the harness, the writer, the reviewer, and `images/` for the picture providers.
- `src/live/`: from sound to cards. `src/shared/`: what both halves use, `speech/` with one module per language included.
- `src/db/`: the database and its migrations. `src/cli/`: `doctor`, `generate`, `backup`.
- `src/server/`: HTTP, sign-in, and the routes of each half. `src/ui/`: the pages. `public/app/`: the browser's scripts. `styles/`: the theme.
- `starter/`: the starter character, its pictures, and the list of concepts. `evals/`: what measures the reviewer, the writer, the matcher and the pictures. They are billed, and run by hand.
- `docs/`: for the person who hosts it. `docker/` and `compose.yaml`: how.

## Commands

```bash
scripts/setup.sh        # Node, the packages and a Chromium; safe to run twice
npm run format          # Biome
npm run lint            # npm run lint:fix fixes most
npm run lint:scripts    # ShellCheck, which scripts/lint-requirements.txt pins
npm run typecheck
npm test                # every file; one file: node --test --import tsx test/app.test.ts
npm run check           # the edit loop
npm run check:ci        # Biome CI, type check, tests and the build: the definition of done
npm run check:browser   # the whole app in a browser, on the fakes; pictures of each page in screenshots/
npm run doctor          # reads the settings and tries each provider
npm run generate -- "se brosser les dents" --n 4 --starter
npm run backup -- /tmp/copy.sqlite
npm run evals           # what each eval last said, and which is due, for nothing
```

The image, with Docker:

```bash
docker build -f docker/Dockerfile -t pipelette:ci .
scripts/image-check.sh pipelette:ci
```

### A local instance

**Never start `npm run dev` on the default port or data folder:** someone's own server may run on `:8080` against `./data`. Start one of your own, with an empty database and a free port:

```bash
bash -c 'set -m; dir=$(mktemp -d /tmp/pipelette-agent.XXXXXX); DATA_DIR=$dir PORT=0 npm run dev > "$dir/server.log" 2>&1 & sleep 5; echo "pgid=$!"; grep -H "listening on" /tmp/pipelette-agent.*/server.log'
```

- Stop only what you started, with `kill -- -<pgid>`, never `pkill` on a shared pattern.
- Without a provider set, the fakes answer. With the settings of [docs/settings.md](docs/settings.md), the same command calls the real ones, which are billed.
- The CLI and the server never run on the same `DATA_DIR` at once: the second one refuses. `doctor` and `backup` may.
- **Never read, print or store a secret yourself.** When a key is missing, say which.

## Coding conventions

- Strict TypeScript, run as it is by Node's rules: import paths end in `.ts` or `.tsx`, no enum, no namespace. Biome formats and lints: fix the cause rather than silence it.
- Small modules, each with a comment that says what it is for and why. A comment says a reason, never what the line does.
- `/live` calls no provider but `TRANSCRIPTION` and `MATCHER`, which may only choose among approved cards, and imports nothing of `src/generate/`: a test holds it to that.
- Only `src/config.ts` reads the environment. No error, log or page ever holds a key, a transcript or a request's text.
- A text a person sees goes in `src/i18n.ts`, in French and in English. A refusal is a `Refused`, with its text's name.
- **Nothing on a page is folded, or behind a question mark.** What a person needs is in sight, on the page it belongs to; what they do not need is left out.
- **The app is worded as any app is.** A title or a label is a name, such as "Card name", never a question, with no explanation under it: only what leaves the machine, what costs money and what cannot be undone are spelled out. A button starts with a verb and says what a click does, such as "Create 3 new pictures", never a name to guess, such as "Other ideas". A notification is a few words, such as "Saved" or "Creating 3 cards…". An error says what is wrong, then what to do.
- A migration that has been released is never edited. A change is a new step, with a test on a database of the version before.
- No inline script or style, nothing from another address: the CSP refuses both. A class name that Basecoat has, such as `card` or `sheet`, is not ours to reuse.
- What a model writes, an upload and a header are untrusted: check them where they come in.
- Tests are named as sentences about behaviour, use the fakes and recorded answers, and never reach the network.
- Dependencies have exact versions. Think twice before adding one: there are two at run time.

## Commits

`<type>(<scope>): <summary>`, then a blank line and a body that says why, and how it was checked.

- **Type:** `feat` for new behaviour, `fix`, `docs` for words only, `test` for tests only, `refactor` for no change in behaviour, `chore` for the rest, such as dependencies, CI and tooling.
- **Scope:** optional. The area touched, each also an `area:<scope>` label on issues:
  - `bank`: cards, aliases, pictures, uploads;
  - `recipe`: the character, the style, the rules, the prompt, the starter;
  - `generate`: the harness, the writer, the reviewer, the picture providers, the spending, the evals;
  - `studio`: the studio's pages;
  - `live`: the live display, the matcher, the transcription;
  - `auth`: sign-in, the family and the owner;
  - `ui`: the rest of the interface: layout, theme, copy;
  - `server`: the rest: settings, database, HTTP, the image and self-hosting.
- **Summary:** lower case, no final period, at most 72 characters with the type. It says what changes in behaviour rather than which file.
- One logical change per commit, with its tests and docs. The hooks format, lint and check the message, and CI checks every commit: don't bypass them.

## Definition of done

- `npm run check:ci` and `npm run lint:scripts` pass, and every CI job with them.
- A change a person sees is tried in a browser, at desktop width and at 390 px, and its pictures are looked at.
- `docs/` changes with a button, a command, a setting or a limit it names, and [docs/your-data.md](docs/your-data.md) with anything that leaves the machine. `ARCHITECTURE.md` changes with a decision, `README.md` only with what Pipelette is.
- A default of the harness, such as the number of pictures or the reviewer's model, changes only for a result measured in `evals/`.
- A change to what a model is told is measured: `npm test` fails until the eval it names was run with `--keep`. An eval is billed, so say first what it costs, set `--limit`, and make the wording final before: `--again` scores the last answers once more for nothing. See [evals/README.md](evals/README.md).
- A picture that came out wrong becomes a case of an eval, with made-up people, before what caused it is mended.

## Data and writing

- No real person anywhere in the repository: no photo, no first name, no health detail. Write "a child". Tests and examples use made-up people.
- Never commit an ARASAAC pictogram, nor send one to a model: banks from before still have some.
- Never mention anyone's own deployment, in the code, the docs, a commit, an issue or a pull request.
- Code, docs and commits are in plain, short English sentences. File names are in English too, pictures included: only what a child hears or a person reads is in French.
