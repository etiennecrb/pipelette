# Pipelette

A picture library for a young child, with a studio to make the pictures and a live display to show them.

A child who has difficulties understanding speech is helped by a picture shown at the moment something is said, provided it is **always the same picture for the same thing**. A *pipelette* is a chatterbox: here, the adult talks and the pictures follow.

It is for what can be seen: actions above all, even complex ones, then places and objects. An abstract word, such as "encore" or "attends", is better said with a sign.

- **The studio.** An adult writes "se brosser les dents", clicks once, and picks among three different ideas, with the same invented child in the same style, each one checked for a third arm. There is no chat: when none is right, one asks for other ideas, says which detail to change, or describes the picture. More than forty pictures come with the app, and can be drawn again with a family's own people.
- **The live display.** A parent holds a button and speaks. "Après on va à la piscine" shows the pool. "On ne va pas à la piscine" shows nothing.

Each family hosts its own, with its own character, its own pictures and its own providers.

## Four rules that no setting turns off

1. **Nothing is generated live.** The live display only shows cards already in the library.
2. **A wrong picture is worse than none.** When in doubt, the live display changes nothing.
3. **A person approves every picture.** A model checks and sorts, and never approves.
4. **A generated child is always fully dressed.** The bath and the toilet are drawn as the place or the object, with nobody. At the pool, the child wears a suit from the neck to the knees.

## Try it

With Node.js 24, and no key: the pictures and what is heard are made up.

```bash
git clone https://github.com/etiennecrb/pipelette.git
cd pipelette
npm install
npm run dev
```

Then open [localhost:8080](http://localhost:8080).

## Host it

One container on a Linux machine, with Docker Compose, behind Tailscale or Cloudflare Access. No port is published, and the whole installation is one SQLite file.

- [Install](docs/install.md)
- [Settings](docs/settings.md): any picture model of Gemini or OpenAI, or of an API that copies OpenAI's, such as Meta's, any OpenAI-compatible model for the rest, one on your own network included. Each one may be left out.
- [Making your library](docs/making-your-library.md)
- [Back up and restore](docs/backup.md)
- [Where your data goes](docs/your-data.md)

## What it does not promise

Pipelette is a family tool, **not a medical device**. It diagnoses nothing, treats nothing, and replaces neither a speech therapist nor the pictures they chose with you: ask them before you change those.

It understands French only for now. It mishears, and it stays silent when it is not sure. The models that draw and check make mistakes, which is why a person looks at every picture. Read your providers' terms: you are the one they bind.

## Work on it

[ARCHITECTURE.md](ARCHITECTURE.md) has the decisions and their reasons, [AGENTS.md](AGENTS.md) how to work here, [CONTRIBUTING.md](CONTRIBUTING.md) what is welcome, and [SECURITY.md](SECURITY.md) how to report a weakness.

## Licence

Pipelette is under the [GNU Affero General Public License v3.0 only](LICENSE).
