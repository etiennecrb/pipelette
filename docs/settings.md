# Settings

They are in two places. What belongs to the machine and the providers is in the environment, which `.env` fills with Docker Compose. What belongs to the family is on the **Settings** page of the studio, for the owner alone.

A setting that is wrong stops the start, with its name. No error ever quotes a key.

## The environment

| Setting | What it is |
| --- | --- |
| `OWNER_EMAIL` | The owner's address, as the way in gives it. Needed as soon as there is a sign-in. |
| `TZ` | The family's time zone, which says when a day's spending starts again. `Europe/Paris` unless set. |
| `COMPOSE_PROFILES` | The way in: `tailscale` or `cloudflare`. |
| `IMAGES`, `WRITER`, `REVIEWER`, `TRANSCRIPTION`, `MATCHER` | [The providers](#the-providers). |
| `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `OPENAI_API_KEY`, `META_API_KEY` | Their keys. |
| `TS_AUTHKEY`, `TS_HOSTNAME` | Tailscale's auth key, needed once, and the app's name on the tailnet. |
| `FAMILY` | With a proxy's header, such as Tailscale's: the other people let in, comma-separated. |
| `CLOUDFLARE_TUNNEL_TOKEN`, `ACCESS_TEAM`, `ACCESS_AUD` | The Cloudflare Tunnel, and the Access application in front of it. |

`compose.yaml` sets the rest itself:

| Setting | What it is |
| --- | --- |
| `SIGN_IN` | `access` for Cloudflare Access, `header` for a proxy. Unset, the app is local: it listens on `127.0.0.1` only, and every request is the owner's. |
| `IDENTITY_HEADER`, `TRUSTED_PROXIES` | With `header`: the header that names the person, and the addresses the proxy connects from. |
| `HOST`, `PORT`, `DATA_DIR` | Where the app listens, `127.0.0.1` and `8080` unless set, and where its database is, `data/` unless set. |

### With a proxy of your own

Set `SIGN_IN=header`, `IDENTITY_HEADER` and `TRUSTED_PROXIES`. The app believes the header only on a connection from an address you listed, and only for the owner and `FAMILY`. The proxy must remove a header of that name that a visitor sent, and nothing else may connect from its address: whoever can, can pass for anyone.

## The providers

Each is JSON on one line. **Each one may be left out**, and the app still works:

| | What it does | Without it |
| --- | --- | --- |
| `IMAGES` | Draws the pictures | You upload pictures |
| `WRITER` | Turns a concept into a scene, finds the words that lead to a card, makes a list of cards of what you say aloud, helps you describe your family and puts what you write in English | You describe each picture, what you write is sent as it is, and what you say is told apart by its commas and its "and" |
| `REVIEWER` | Looks at each picture and flags what is wrong | There are no flags |
| `TRANSCRIPTION` | Writes down what is said to the child, and what you say in the studio | No microphone: the favourites and the search stay, and you type |
| `MATCHER` | Finds the card that means what was said, when none has the words | A card shows for its own words only |

With none of them set, a local app starts on fakes, and says so. The word `fake` as a value does the same for one provider.

```ini
IMAGES='{"provider":"gemini","model":"gemini-nano-banana-3","keyVariable":"GEMINI_API_KEY","pricePerImage":0.0336,"pricePerMillionInput":1.50,"pricePerMillionOutput":7.50}'
WRITER='{"baseUrl":"https://api.mistral.ai/v1","model":"mistral-5-flash","keyVariable":"MISTRAL_API_KEY","reasoning":"low","pricePerMillionInput":0.21,"pricePerMillionOutput":0.60}'
REVIEWER='{"baseUrl":"https://api.mistral.ai/v1","model":"mistral-5-flash","keyVariable":"MISTRAL_API_KEY","reasoning":"low","pricePerMillionInput":0.21,"pricePerMillionOutput":0.60}'
TRANSCRIPTION='{"baseUrl":"https://api.mistral.ai/v1","model":"voxtral-mini-transcribe-3-1","keyVariable":"MISTRAL_API_KEY","vocabularyField":"context_bias","pricePerMinute":0.0035}'
MATCHER='{"baseUrl":"https://api.mistral.ai/v1","model":"mistral-5-flash","keyVariable":"MISTRAL_API_KEY","reasoning":"low","pricePerMillionInput":0.21,"pricePerMillionOutput":0.60}'
```

| Field | For | What it is |
| --- | --- | --- |
| `provider` | `IMAGES` | `gemini`, or `openai` for OpenAI's image API and the servers that copy it |
| `baseUrl` | all | The API's address. Optional for `IMAGES`. `http://` only on your own network |
| `model` | all | The model's name, as the provider writes it |
| `keyVariable` | all, optional | The name of the variable that holds the key, never the key itself |
| `quality` | `IMAGES`, optional | OpenAI's `quality` |
| `reasoning` | `WRITER`, `REVIEWER`, `MATCHER`, optional | Sent as `reasoning_effort`. Each model has its own levels |
| `vocabularyField` | `TRANSCRIPTION`, optional | The field that takes words to expect, such as Mistral's `context_bias`. The words of your cards go there |
| `pricePerImage`, `pricePerMillionInput`, `pricePerMillionOutput`, `pricePerMinute` | all | The price in US dollars. The daily limit counts with it, so check it on the provider's page. `0` for a server of your own |

**A picture of Gemini costs more than its `pricePerImage`.** Google also bills what the model reads, at `pricePerMillionInput`, and what it thinks before it draws, at `pricePerMillionOutput`. The app counts them from each answer: $0.05 to $0.06 for a picture in all, over 72 of them. Set both, or neither: without them only `pricePerImage` is counted, the daily limit lets more through than it says, and `npm run doctor` says so. They go with `gemini` only: for `openai`, set a `pricePerImage` that covers the whole request. Up to eight pictures go with one: the child's portrait, those of the people and of the place that are in it, and the app's page for the style. Gemini reads each for less than $0.002. If you set this price when there were three at most, check it again.

**Meta's Muse draws too.** Its API copies OpenAI's, so its `provider` is `openai`. Put this line in place of the `IMAGES` above, and its key after `META_API_KEY=` in `.env`:

```ini
IMAGES='{"provider":"openai","baseUrl":"https://api.meta.ai/v1","model":"muse-image-2.0","keyVariable":"META_API_KEY","pricePerImage":0.01}'
```

A picture costs $0.01 in all, against $0.05 to $0.06 with Gemini: the pictures sent with a request are not billed apart. Check the price on Meta's page, since the daily limit counts with it.

**On any other server that copies OpenAI's image API**, the style, the adults, the other children and the places go in words alone, and **Family and places** offers no picture of them. Those pictures go only to Gemini, OpenAI and Meta, which are known to take several.

`WRITER`, `REVIEWER`, `TRANSCRIPTION` and `MATCHER` take any OpenAI-compatible endpoint, one on your own network included. Such a server on the machine that runs Docker is not at `127.0.0.1`: inside the container, that is the container itself.

With Docker Compose, only the variables that `compose.yaml` names reach the app, the four keys above included. For the key of another provider, add its line there, or in a `compose.override.yaml` of your own.

`npm run doctor` tries each provider and says what is wrong. All three of the writer, the reviewer and the matcher change what you get: [the evals](../evals/README.md) say how `mistral-5-flash` was chosen, what the cheaper `mistral-5-nano` misses, and measure another model.

## The Settings page

| Setting | At first |
| --- | --- |
| The app's name | Pipelette |
| The language of the pages: French, English, or each browser's own | Each browser's own |
| The language you speak to the child. French is the only one for now | French |
| The favourites, on the page the child looks at, eight at most | manger, boire, dormir, toilettes |
| The word under the picture | Written |
| Continuous listening | Not allowed |
| The drawing style, which holds for every new picture | The app's own. While you leave it as it is, a picture that comes with the app shows it to the model that draws, and a release may bring a better one: your cards stay |
| The most to spend in a day | $2 |

The page also says which address the sound and the words go to, and what the last days have cost. The child and the family are on the **Family** page.
