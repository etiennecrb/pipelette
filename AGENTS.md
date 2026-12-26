# AGENTS.md

Instructions for coding agents working in this repository. This is the only agent instructions file.

## What Pipelette is

Pipelette is a self-hosted picture bank for a young child: an adult makes and approves pictures in the studio, and the live display shows the matching one as a parent speaks. It is one TypeScript process on Node 24: Hono, server-rendered Hono JSX with Basecoat and htmx, and one SQLite file. Read [README.md](README.md) for what it is, [ARCHITECTURE.md](ARCHITECTURE.md) for the decisions and their reasons, and the code for the how.

## Commands

```bash
scripts/setup.sh     # Node, the packages and a Chromium; safe to run twice
npm run format       # Biome
npm run lint         # npm run lint:fix fixes most
npm run typecheck
npm test             # every file; one file: node --test --import tsx test/app.test.ts
npm run check        # the edit loop
npm run check:ci     # Biome CI, type check, tests and the build: the definition of done
```
