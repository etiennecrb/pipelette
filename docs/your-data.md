# Where your data goes

Everything an installation owns is in one database, on your machine. This page lists what leaves it, and when.

| What | Where it goes | When |
| --- | --- | --- |
| The scene, the drawing style, the character's reference picture, a picture that comes with the app as a model of the style, what an adult, another child or a place of the family looks like, with the picture you chose for them, the picture to change or to draw again and what you ask to change | The address of `IMAGES` | An adult has a picture drawn, changed or updated |
| A photo of a real place or thing, a photo or a drawing of an adult of the family, a drawing of a child | The address of `IMAGES` | You have a photo redrawn, or give a picture to draw the character, a person or a place from. The page names the address. Each is deleted here once you have chosen, or after a day, and nothing more is then drawn from it |
| The concept you ask for, the picture you describe, and the names and looks of your places | The address of `WRITER` | A scene is written |
| What you said aloud to add cards, once it is text | The address of `WRITER` | You have spoken, for a list of cards to be made of it |
| What you write about the child, an adult, another child or a place, and what the others look like | The address of `WRITER` | You save it, or press **Improve the description** or **Fill in the form** |
| What you typed about them, or asked to change, to be put in English | The address of `WRITER` | The first picture that needs it |
| The concept and the scene of a picture, the look of its place and what you ask to change in it, never the picture | The address of `WRITER` | You edit a detail, for the scene to say what the picture becomes |
| The concept of a picture you upload, never the picture | The address of `WRITER` | You add it as a card, to find the words that lead to it |
| Each generated picture, with its concept, its scene and the reference | The address of `REVIEWER` | A picture arrives |
| The sound, and the words of your cards if `vocabularyField` is set | The address of `TRANSCRIPTION` | Someone holds the microphone button, or speaks while continuous listening is on |
| The sound alone | The address of `TRANSCRIPTION` | You hold **Dictate** in the studio, or press it, until you press again or stop talking |
| What was said, as text, and your cards' names | The address of `MATCHER` | No card has the words. What is denied or over is left out |

The name you give someone of the family stays here, unless the concept you type has it, such as "un câlin à papi". In a picture you describe, or a change you ask for, it is replaced by what that person looks like, and in what you say aloud by a number. A name that is also a word, such as Rose, is found by its capital letter. The name of a place is sent, so write "maison" rather than an address.

Nothing else leaves it: no statistics, no update check, no script loaded from elsewhere.

**Never sent anywhere**: a picture you upload and keep as it is, the list of your family.

**Never kept**: the sound, which passes through the app's memory only. What was heard in front of the child stays in memory until the app restarts, so that you can turn it into a card, and is never written in the database nor in the log. What you say in the studio goes in the field in front of you, as if you had typed it.

**Kept here, and sent nowhere**: how much each card was shown lately, as one number for each, so that the search of the live display starts with those you use most. There is no list of when a card was shown, nor of what was said.

What a provider keeps, and for how long, is in its own terms.

## The live display calls two providers

`/live` calls `TRANSCRIPTION`, then `MATCHER` when no card has the words, and nothing else. `MATCHER` may only choose among the cards you approved. Leave it out, and what is said goes to `TRANSCRIPTION` alone. It generates nothing, writes no scene, and holds none of the code that does. A test enforces both.

Two reasons:

- **A wrong picture is worse than none.** A child should only ever see a picture that an adult looked at.
- **The providers' terms.** Gemini's, for instance, refuse apps directed at minors, and Meta's refuse products aimed at people under 18. Generating is an adult's act, in the studio, and the page a child looks at has no part in it.

## Your providers' terms

You are the one who has an account with each provider, so its terms bind you. Read them before you start: whether your use is allowed, who may use it, and whether what you send trains a model. A paid plan and a free one often differ. This page is not legal advice.

A server on your own network is a way out: `WRITER`, `REVIEWER`, `TRANSCRIPTION` and `MATCHER` take any OpenAI-compatible one, and then the sound and the words of your home stay there.

## Continuous listening

It is off until the owner allows it on the **Settings** page, which names the addresses the sound and the words go to. While it is on, whatever is said near the tablet goes there, other people's words included: tell those who are in the room. The browser sends only the stretches with speech, and stops by itself after ten quiet minutes.

## Who sees what

Everyone in the family sees the whole studio and the live display. Only the owner changes the settings, the family and the places. Whoever has the machine can read the database.

With Cloudflare Access, the traffic is decrypted at Cloudflare. With Tailscale, only your devices can read it.
