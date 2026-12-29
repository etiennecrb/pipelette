# The evals

They call paid models, so they run by hand only. Three parts of Pipelette depend on how good a model is: [the reviewer](#the-reviewer), [the matcher](#the-matcher) and what draws [the pictures](#the-pictures). [The framings](#the-framings) the writer starts from were chosen by looking at pictures.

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

On 2026-12-27 its questions changed, for places with people in them. `mistral-5-flash`, without `reasoning` set, still flagged the two rejected pictures 6 times out of 6, for their hands, and none of the approved ones in 10 looks. One allowance made after that, for a child on the way to a larger place, was not measured alone.

Its questions changed again the same day, to hold the child to their own clothes. The result was the same: the two rejected pictures flagged 6 times out of 6, and no approved one in 10 looks. What it is asked of people seen from behind came after, and was not measured.

A third time, it was asked whether the adult is the one the family described. A first wording was too strict: it flagged a shirt collar and a doctor's own clothes, and had two pictures drawn again for nothing. The one kept flagged none of 8 new pictures, flagged both of 2 that were said to show the other adult, and still flagged the two rejected pictures 6 times out of 6. The approved pictures of a red coat and of yellow pyjamas are kept here for that: the starter has others since, in the colours of its clothes.

It then wrote its reasons in French, in five looks at each picture. It flagged the rejected ones 9 times out of 10, 8 of them for the hands, and no approved one in 25 looks. The one it missed was an impossible hand. It cost $0.11.

Its questions changed once more, for a screen or a book whose picture stands out: see [the framings](#the-framings). In four looks at each picture, it flagged the rejected ones 7 times out of 8, 6 of them for the hands, and no approved one in 20 looks. The one it missed was again the impossible hand. It cost $0.05.

On 2026-12-29 its questions changed for feelings, for objects shown alone, for people cut off by the edge and for bodies out of proportion. A first wording was too strict: it flagged an approved picture 2 times out of 3, since the child's legs fade out at the bottom, and four fruits side by side for "un fruit", which were then drawn again as one large apple.

The wording that followed was right about those, but looked less well at hands. So the two rejected pictures were looked at 20 times each, with five wordings:

| Wording | Rejected pictures flagged |
| --- | --- |
| Before the change | 38 of 40 |
| With all the new rules | 34 of 40 |
| The same, with the rules on edges and proportions made shorter | 35 of 40 |
| The same, without the rules on edges and proportions | 32 of 40 |
| **All the new rules, the one on feelings only for a scene that says one** | **38 of 40** |

**A rule that most pictures don't need makes the reviewer worse at the others.** The last wording is the one kept. It flagged one approved picture in 20 looks. For a feeling, it flagged the wrong face 6 times out of 6, and the right one not once in 6. The five wordings cost $0.44. No picture here has someone cut off or a body out of proportion, so nothing says that it finds them.

Add the pictures you reject to make it say more: only ones of an invented child, never a photo.

## The framings

`src/generate/framings.ts` holds the poses, angles and distances the writer starts from. They come from two rounds.

**On 2026-12-27, twenty concepts were each drawn twice** with the same image model, once from one plain sentence and once by the harness, and a person marked them without knowing which was which:

| | Harness | Plain sentence |
| --- | --- | --- |
| 15 actions | 14 approved | 12 approved |
| 5 places and objects | 2 approved | 5 approved |

The harness drew every place and object with nobody. The plain sentence put the child there, with a loaf in front of the bakery or on the bicycle, and was approved each time. The approved pictures of both sides gave the first framings.

**Then the new rules were tried, in 49 pictures** of 17 concepts, with the framings corrected on the way:

![Thirty pictures: places with the child and an adult, a classroom full of children, places and objects alone, and actions](framings.jpg)

What was learned by looking:

- **A child "much smaller than the shop" ends in a corner**, and what they hold cannot be seen. A size said against the picture, "half as tall as the picture", works.
- **A building says nothing of a doctor.** Inside, with the stethoscope, it is seen at once.
- **A reviewer that wants only the objects of the scene** flags the plant by a door, and has the picture drawn again for nothing.
- **A place is understood from the inside.** A school yard with the school behind it was taken for a park. A classroom is not.
- **To go somewhere is to see where.** A child and an adult walking, with a small shop far behind, says only "walking". The shop is now near, and the child points at it.
- **A place needs a sign that no other place has.** The first classroom had toys and drawings on the wall, and could have been a bedroom. A whiteboard with the teacher at it settles it, as open scissors do for a hairdresser and a suitcase for a station.
- **People look at what they came to see**, even when that shows them from behind: in a cinema, a child who looks at us says "sitting".
- **A picture tells more than its scene.** On a platform, an adult turned to the child, a hand on their shoulder, says goodbye to a child who leaves alone, which is frightening. Hand in hand, on the step of the train, each with a suitcase, they leave together.
- **"An adult" is another person each time.** Described once for the family, in French as it happens, a father was the same man in four places.
- **A place is another place each time too.** For "la forêt" and "se balader en forêt", the writer invented a leafy wood with a path, a pine wood with a stream, and a footbridge. Described once and only named after that, it was the same forest in the pictures of both, down to the ferns and the mushrooms. Told the places by name, the writer took that forest for "se promener dans les bois" and "ramasser des champignons" as well, the starter's park for "jouer au parc", and no place at all for brushing teeth or a snack: 8 phrases, one try each. Those mushrooms were red with white dots, which are poisonous: the writer is now told never to have one, which was not tried since.
- **Another child of the family is kept apart from the character**: in the one picture drawn, an older brother had his own hair, age and clothes.
- **Many people behind cost little**: a yard and a classroom with six other children came out well each time.

A person marked nineteen of the pictures and approved 17. The two rejected, the school yard and the walk to the bakery, were drawn again in the last form: the school was rejected once more, for want of a clear sign. Then 15 more pictures were drawn, of 11 concepts, with the clothes that never change and the signs. The station was rejected. Then 8 more, of 6 concepts, with the adults of a made-up family. It was not blind, and each concept was drawn only once or twice in its last form. A picture cost $0.05 to $0.06 on average, what the model reads and thinks included. Then 4 more, of 3 concepts, with one forest for two of them and an older brother in the third. One, with a third arm, was flagged and drawn again. The same person then approved every picture of the last form that was not marked yet, and the two new ones of the starter: the green coat and the purple pyjamas.

Then the writer gave each scene in French too, and 6 more pictures were drawn, of 4 concepts. The mushrooms were brown. A scene typed in French was drawn as it says, then flagged and drawn again, since the adult stood out more than the child. No person marked these six. The French repeated "l’enfant" too often and named a place "chez le médecin": the writer was told otherwise, and 4 more scenes, not drawn, had neither fault.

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

**What a screen shows takes the place of what the picture says.** A child who was shown the cinema said "the rabbit!": the framing asked for a huge bright screen with a cartoon rabbit on it. The same fault was in two of the starter's pictures, with a bear and a duck on the books. The people are now large and close, a screen glows with a plain soft light, and a page or a cover is plain. What the adult asks for on a screen is still there, small and pale. Then:

- the writer gave 16 scenes of 8 concepts, and none but the aquarium had an animal or a character where it was not asked for. Of 9 wishes for a whale, a dragon or a cat on a screen or a cover, each kept it, small and pale;
- the reviewer flagged the large whale on a television 3 times out of 3, the duck 2 out of 2 and the bear, which is smaller, not once in 2. A small whale was flagged 1 time out of 2, and none of the ten starter pictures with nothing on a screen or a cover was flagged for it;
- 4 pictures were drawn: two cinemas, a television, and a television with the whale that was asked for. Each says what it is at a glance. In one cinema the adult's foot came out under the child's seat, and the reviewer did not see it. One change asked in words took it away and moved nothing else: that picture is the starter's cinema.

**A house is not its rooms.** With the starter's house among the known places, a roof and a front door, the writer set 7 of 14 indoor scenes "in" it, and a sofa was drawn beside the façade. Told that a room is a place of its own, it did so in none of 28.

## The pictures

The eval draws a fixed set of pictures with any provider of `IMAGES`, to see what a change of model or of prompt does before it is adopted. It goes through the app's own harness, with the starter's child and family, so it shows what a family would get. It has a database of its own, in memory, and never opens `DATA_DIR`. **It gives no score: a person looks at the page and decides.**

`pictures.json` has the set, 26 pictures before those drawn again:

| Part | What is drawn | What to look for |
| --- | --- | --- |
| `scenes` | 10 scenes of the starter, each beside the approved picture | The same child, the style, the proportions, everyone whole |
| `feelings` | 5 feelings, whose scene the writer makes | The face, and what caused the feeling |
| `objects` | 3 objects, whose scene the writer makes | The object, and no other word |
| `child` | 4 portraits of a second, made-up child, then 3 scenes with them | Nothing of the starter's child |
| `correction` | One change asked in words, to a picture of the run | Everything else stays |

### Run it

With `IMAGES`, `WRITER`, `REVIEWER` and their keys set, as in [the settings](../docs/settings.md#the-providers):

```bash
npm run evals:pictures -- --limit 0.5
```

- `--only` draws some of it: parts or labels, comma-separated, such as `--only scenes,child` or `--only "cantine,un fruit"`.
- `--times` says how often each picture is drawn, 1 unless set. The portraits are drawn once.
- `--limit` is the most the run may cost, in US dollars, 0.50 unless set. It is the app's own daily limit: it is checked before each request, which counts at its highest cost until its answer comes. When it is reached, the run stops, says so, and still writes the page.

The run first prints its usual and its highest cost, as the app counts them: a check counts at its highest in both, so a run often costs less than the usual. `--limit 0` prints them and pays for nothing.

To try another model, set `IMAGES` for one command. Its key stays in the variable that `keyVariable` names:

```bash
IMAGES='{"provider":"openai","model":"…","keyVariable":"OPENAI_API_KEY","pricePerImage":0.04}' npm run evals:pictures
```

Without `WRITER`, the feelings and the objects are left out, and the page says so. Without `REVIEWER`, nothing is flagged or drawn again. With no provider set, the fakes draw it all for nothing.

### What it writes

Each run has a folder in `evals/out/`, which git ignores:

- `index.html`, one file to open or to send. At the top are the provider, the models, the date, the cost, and how many first tries were flagged. Below, each new picture is beside the approved one, with its scene, its cost and the reviewer's flags with their reasons. One that was flagged and drawn again shows both. One that never came says why.
- Each picture as a file, under a name that is the same in every run.
- `results.json`, with all the page says and each prompt as it was sent, to compare two runs.

### What was measured

On 2026-12-29, `muse-image-2.0` drew the whole set once, with `mistral-5-flash` at `low` as the writer and the reviewer: 27 pictures for $0.33, all included, so about $0.012 a picture. The reviewer flagged one first try out of 26, "un fruit", and was wrong: see [the reviewer](#the-reviewer).

- **The style** is the same in all, on a background that measures white at the four corners of each picture.
- **The child** is the starter's in every scene, and the second child kept their own face, hair and clothes in the three scenes, with nothing of the starter's.
- **Nobody is cut off**, adults included, but for the scene that shows the child from the waist up.
- **The correction** changed the colour of the toothbrush, and nothing else that one can see. So did another, tried apart, on the ice cream of a sad child, who stayed sad.
- **"tu as peur"** showed a flat dark rectangle, more a blackboard than a door. The writer is now told of a half-open door with its handle. Drawn 3 times more, it is a door each time.
- **"un fruit"**, drawn 3 times more, shows four fruits each time, with no flag.

**One model picture does as well as three.** Before that, 18 pictures compared what to send for the style: three pictures of the starter with its child in them, or the portrait and one page with nobody. There was no difference to see, so the app sends the one page, which cannot lend its face to another child.

**What this does not say.** Each scene was drawn once, and by one model: the new style and the page that goes with it were not tried on Gemini. Several pictures in one request were not tried on OpenAI's own API either.
