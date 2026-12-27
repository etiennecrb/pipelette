# Where your data goes

Everything an installation owns is in one database, on your machine. This page lists what leaves it, and when.

| What | Where it goes | When |
| --- | --- | --- |
| The scene, the character's reference picture, what an adult, another child or a place of the family looks like, the picture to fix | The address of `IMAGES` | An adult generates, retries or fixes |
| A photo of a real place or thing, a drawing to start a character from | The address of `IMAGES` | Only if you add one. The page names the address. It is deleted here once you have chosen, or after a day, and nothing more is then drawn from it |
| The concept you type, and the names and looks of your places | The address of `WRITER` | A scene is written |
| Each generated picture, with its concept, its scene and the reference | The address of `REVIEWER` | A picture arrives |
| The sound, and the words of your bank if `vocabularyField` is set | The address of `TRANSCRIPTION` | Someone holds the microphone button, or speaks while continuous listening is on |
| What was said, as text, and your cards' names | The address of `MATCHER` | No card has the words. What is denied or over is left out |
| The word you search | ARASAAC | You search pictograms |

The name you give someone of the family stays here, unless a phrase you type has it, such as "un câlin à papi". The name of a place is sent, so write "maison" rather than an address.

Nothing else leaves it: no statistics, no update check, no library loaded from elsewhere.

**Never sent anywhere**: a picture you upload as a card, a pictogram, the list of your family.

**Never kept**: the sound, which passes through the app's memory only. What was heard stays in memory until the app restarts, so that you can turn it into a card, and is never written in the database nor in the log.

What a provider keeps, and for how long, is in its own terms.

## The live display calls two providers

`/live` calls `TRANSCRIPTION`, then `MATCHER` when no card has the words, and nothing else. `MATCHER` may only choose among the cards you approved. Leave it out, and what is said goes to `TRANSCRIPTION` alone. It generates nothing, writes no scene, and holds none of the code that does. A test enforces both.

Two reasons:

- **A wrong picture is worse than none.** A child should only ever see a picture that an adult looked at.
- **The providers' terms.** Gemini's, for instance, refuse apps directed at minors. Generating is an adult's act, in the studio, and the page a child looks at has no part in it.

## Your providers' terms

You are the one who has an account with each provider, so its terms bind you. Read them before you start: whether your use is allowed, who may use it, and whether what you send trains a model. A paid plan and a free one often differ. This page is not legal advice.

A server on your own network is a way out: `WRITER`, `REVIEWER`, `TRANSCRIPTION` and `MATCHER` take any OpenAI-compatible one, and then the sound and the words of your home stay there.

## Continuous listening

It is off until the owner allows it on the **Settings** page, which names the addresses the sound and the words go to. While it is on, whatever is said near the tablet goes there, other people's words included: tell those who are in the room. The browser sends only the stretches with speech, and stops by itself after ten quiet minutes.

## Who sees what

Everyone in the family sees the whole studio and the live display. Only the owner changes the settings and the recipe. Whoever has the machine can read the database.

With Cloudflare Access, the traffic is decrypted at Cloudflare. With Tailscale, only your devices can read it.
