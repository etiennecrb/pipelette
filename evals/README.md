# The evals

They call paid models, so they run by hand only. Two parts of Pipelette depend on how good a model is: [the reviewer](#the-reviewer) and [the matcher](#the-matcher).

## The reviewer

The eval measures whether the reviewer flags the pictures a person rejected, and leaves alone those a person approved. Finding a third arm is hard for a vision model, so the model is chosen here.

### Run it

With `REVIEWER` and its key set, as in [the settings](../docs/settings.md#the-providers):

```bash
npm run evals -- --times 5
```

- `--model` and `--reasoning` try another model of the same provider, and `--input` and `--output` give its prices per million tokens.
- `--times` says how often each picture is looked at, 3 unless set.

The result goes in `evals/out/`, which git ignores. `reviewer.json` lists the pictures, what a person said of each, and the faults to find.

### What was measured

On 2026-12-26, each picture looked at 5 times. A picture is flagged when at least one question fails.

| Model | `reasoning` | Rejected pictures flagged | Of which for their hands | Approved pictures flagged by mistake | Cost |
| --- | --- | --- | --- | --- | --- |
| `mistral-5-flash` | `low` | 10 of 10 | 9 of 10 | 0 of 25 | $0.06 |
| `mistral-5-flash` | `high` | 10 of 10 | 10 of 10 | 0 of 25 | $0.10 |
| `mistral-large-4-0` | `low` | 1 of 10 | 0 of 10 | 0 of 25 | $0.31 |

`mistral-5-flash` at `low` is the documented example: it missed no rejected picture, for less.

**Eight pictures prove little.** Only two of them are rejected ones, both of a coat being put on, so "10 of 10" is two pictures looked at five times. One more, a jumper, is in doubt: no person has decided, so it is not scored. A reviewer that does well here can still miss an extra finger, or a hand in another pose. No result here lets a model approve a picture.

Add the pictures you reject to make it say more: only ones of an invented child, never a photo.

## The matcher

The eval measures whether the matcher finds the card that means what was said, and shows none for the rest. `matcher.json` has 69 made-up phrases, for the cards of the starter: 29 that a card means, 10 of them open to doubt, and 40 that no card does. A phrase that plain code settles is not asked about.

With `MATCHER` and its key set, and the same options as the reviewer's:

```bash
npm run evals:matcher -- --times 2
```

On 2026-12-26, each phrase asked twice:

| Model | `reasoning` | Right | Wrong card | Card missed | No answer in 5 seconds | Half of the answers within | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `mistral-5-flash` | `low` | 114 of 118 | 0 | 2 | 2 | 0.7 s | $0.03 |

One phrase, "le déjeuner est prêt", was missed both times. A miss and a late answer show nothing, which costs little. **A wrong card is what to look for**, and none here does not mean none ever: the phrases are few, and were written by the one who wrote the instructions. Add those that go wrong at home.
