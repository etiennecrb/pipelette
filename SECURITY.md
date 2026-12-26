# Security

Pipelette keeps a family's pictures and settings, holds the keys to the services it calls, and listens to a microphone when a parent asks it to. Reports of a weakness are welcome.

## Reporting a vulnerability

Report it privately, never in a public issue: through GitHub's private vulnerability reporting, under this repository's **Security** tab.

Say what you found, how to reproduce it, and what it lets someone do. You get an answer as soon as the maintainer can give one. Please wait for a fix before you speak of it in public. Pipelette is free and kept by one person: there is no bug bounty.

## In scope

- Getting round Cloudflare Access's signed token or a trusted proxy's header, or passing as another person.
- Someone who isn't the owner changing the settings or the recipe.
- Another site that makes this one write, or reads what it answers.
- A key that leaks to a page, the log or an error.
- Sound or a transcript that is stored or logged, or sent anywhere but to the transcription address.
- A picture a person uploaded that is sent to a provider when the app says it is not.
- The live display showing a picture that nobody approved.
- What a model writes, or an uploaded file, that runs as script in a page.
- The code in this repository.

## Out of scope

- Denial of service, load and rate limits.
- A picture that is poor or wrong: a person approves each one.
- Bugs in a provider, Cloudflare, Tailscale or a vendored library themselves: report them to their makers.
- An installation's own setup, such as its Access policy, its network or its secrets.
- Reports from automated scanners with no proof of an effect, and social engineering.
