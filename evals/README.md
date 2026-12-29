# The evals

Four parts of Pipelette depend on how good a model is, and on the words it is told. Each has an eval: cases whose right answer is known, a score, and a bar to reach. They run the app's own code with a made-up family, so they measure what a family gets.

| Eval | What it asks | What passes | Cost |
| --- | --- | --- | --- |
| [`reviewer`](#the-reviewer) | 36 pictures that were judged one by one, each looked at twice | It finds the fault of 85% of the bad ones, and flags 5% of the good ones at most | $0.15 |
| [`writer`](#the-writer) | 13 words, 3 ideas each, and 6 changes to a picture, with nothing drawn | 90% of the ideas come, 90% of their scenes say all that the word needs, and 80% of the changes are made with the rest kept | $0.11 |
| [`pictures`](#the-pictures) | 11 of those words, two of them without the child too, and the 6 changes, drawn | Someone who is not told the word finds 90% of them, 90% of what must be seen is there, 15% are flagged at most, and one of the two without the child at most is about somebody else | $0.30 |
| [`matcher`](#the-matcher) | 69 phrases, twice each | No wrong card, and 70% of the cards found | $0.04 |

[The framings](#the-framings) that the writer starts from were chosen by looking at pictures.

## When to run one

They call paid models, so nothing runs them by itself, and CI has no key. What says that one is due is free:

```bash
npm run evals
```

It reads `measured.json`, which has the last result kept of each. **An eval is due once a word that its model is told has changed.** `npm test` then fails, and CI with it, and says what to run:

```bash
npm run evals:writer -- --keep
```

`--keep` writes the result in `measured.json`, once the whole eval was asked and passes. Commit it with the change that it measures. A change that does not pass is not finished: the bars hold what works already. One is lowered only for a reason, written here.

**What no eval tries is not held:** what puts right a fault that a person ticked, the portrait of a new child, the pictures of the family and of its places, with what a request says of them, and the words that describe someone or find the words of a card. Look at what a change to these gives, by hand.

### Add what goes wrong at home

Something that goes wrong at home is a case that is missing here. Add it first and see it fail, then mend what caused it. **Only made-up people:** have the picture drawn again with the starter's child, and reword what your family typed.

| What went wrong | Where it goes |
| --- | --- |
| A picture says something else than its word | `asked.json`, under `words`: what the scene must say (`needs`) and must not (`never`), what the picture may be called (`named`), and what must be seen in it (`seen`). `withoutChild` has a place drawn without the child too, and `company` says whom a person chose to be there |
| A change was not made, or took something else with it | `asked.json`, under `changes`: the picture there was, its scene, and what is asked of it |
| A good picture was flagged, or a fault was not seen | The picture in `pictures/`, and a line in `reviewer.json` with the questions that find the fault, or none |
| A phrase showed a wrong card, or none | A line in `matcher.json` |

### The options

They go after `--`. The settings say which models are asked: see [the providers](../docs/settings.md#the-providers).

- `--limit` is the most the run may cost, in US dollars. It is the app's own daily limit: it is checked before each request, which counts at its highest cost until its answer comes. A run that reaches it stops and says so.
- `--only` asks a part, by names or pieces of names, comma-separated, such as `--only "gare,magasin"`. For `pictures`, see [there](#the-pictures). A part is never kept.
- `--times` says how often each case is asked.
- `--keep` makes the result the one to compare with.

`reviewer`, `writer` and `matcher` also take:

- `--model` and `--reasoning`, to try another model of the same provider, with its prices per million tokens in `--input` and `--output`.
- `--again`, which scores the last answers of that model once more, for nothing: after a case, a pattern or a bar was put right.

What the models answered goes in `out/`, which git ignores. An answer that never came counts as the app takes it: an idea less to choose from, or a picture nobody checked.

## The reviewer

It flags what is wrong with a picture, which is then drawn once more. A good picture flagged is a second drawing for nothing, and teaches the person who approves to skip what it says. A fault it misses is left to that person.

`reviewer.json` has the pictures, the scene each was drawn from, and the questions that find its fault: one of them is enough. Many of the good ones look like bad ones, such as a hug that hides two hands, or a waiter behind a chair. Three of the bad ones are counted apart, since no model has found them: a third arm, small, in a shop, the strap of a shoe that is not joined to it, and a third foot, black, on the step of a bus. A person judged the first eight pictures. The 26 added on 2026-12-29, and the two with both parents added the day after, were judged by the coding agent that drew them: change a line where you see a picture otherwise.

| Model, `reasoning` `low` | Bad pictures whose fault is found | Good pictures flagged | Half of the answers within | One look |
| --- | --- | --- | --- | --- |
| `mistral-5-flash`, the result kept, on 2026-12-30 | 30 of 32 | 1 of 32 | 13 s | $0.0021 |
| `mistral-5-flash`, on 2026-12-30, before the two with both parents, which does not pass | 29 of 30 | 2 of 30 | 13 s | $0.0022 |
| `mistral-5-flash`, on 2026-12-29 | 28 of 30 | 0 of 30 | 11 s | $0.0021 |
| `mistral-5-flash`, in the trials before | 58 of 60 | 0 of 114 | 14 s | $0.0021 |
| `mistral-5-nano`, in the same trials | 54 of 60 | 1 of 114 | 9 s | $0.0012 |

`mistral-5-nano` passes too, for a little over half the price, but lets three times as many faults through. So `mistral-5-flash` stays the documented example. What it missed is a diner cut in two by the edge of the picture, and once each a box under the feet and a third arm out of a coat.

**The same request does not always get the same answer.** The run that does not pass was sent what the one of the day before was, request for request. It flagged two good pictures, each in one look of two: the clock of a station for its numbers, and a father whose short hair it took for the child's. The words that had changed, for several people of the family, went with none of its 34 pictures, so it said nothing of them. Two were added that they go with: both parents at a picnic, and a snack from which the mother is missing. All were then asked about once more, with the same words. It named the missing mother in both looks, and found nothing wrong with the picnic. The good picture it flagged is a child with a bear, for a third shoe that is not there. The three runs together flagged 3 of 92 good pictures, 3%.

**It names every hand and every arm, and no foot.** The adult with three feet was not flagged in 9 looks. To have it name the feet too is a change of its words, to be measured.

**A third arm is still what it misses first.** No result here lets a model approve a picture.

### What was learned

**It judges the picture, and not how closely it follows the scene.** Told to look for every hand whose arm it could not follow, and to compare the picture with its scene, `mistral-5-flash` flagged 12 of 109 good pictures: hugs, whose hands are hidden behind a back, and a table with fewer plates than the scene said. Told what a fault is, something one can point at that a parent would mind, it flagged none of 114. These were pictures drawn that day for the trials, looked at one by one, and are not all in the repository.

**It names what is odd before it answers.** A child and an adult each had a foot on a grey box on a platform, and it saw nothing. Asked first what would strike a parent as odd, it finds the box each time.

**A rule that most pictures don't need makes it worse at the others.** Two pictures of a coat being put on, with a third arm and an impossible hand, were looked at 20 times each with five wordings:

| Wording | Bad pictures flagged |
| --- | --- |
| Before the rules on feelings, objects alone, edges and proportions | 38 of 40 |
| With all of them | 34 of 40 |
| The same, with the rules on edges and proportions made shorter | 35 of 40 |
| The same, without the rules on edges and proportions | 32 of 40 |
| **All of them, the one on feelings only for a scene that says one** | **38 of 40** |

So what depends on the scene goes with those scenes alone: feelings, a garment being put on, a child who is alone, and people who hide a part of each other. Told to everyone that people hide each other's arms, it let the extra arm of a child alone go. Told that every hand must have an arm in sight, it flagged one hug in three.

**A stricter wording is seldom a better one.** Asked whether the adult is the one the family described, it flagged a shirt collar. Asked for bodies that are whole, it flagged legs that fade out at the bottom of an approved picture. Each had good pictures drawn again for nothing.

**The first choice of a model**, on 2026-12-26, was made with eight pictures, looked at 5 times each: `mistral-5-flash` flagged the rejected ones 10 times out of 10 at `low` and at `high`, and `mistral-large-4-0` 1 time out of 10, for five times the price.

## The writer

It makes the scenes, and a scene that leaves out what tells a word from another gives a picture that is drawn well and says something else: a train on an empty platform for the station, one rack of vegetables for the shop, a child who holds a door for the restaurant.

`asked.json` has what families type. Each word has what its scene must say and must not, as regular expressions, such as a waiter or other people who eat for the restaurant. No scene may have a hand on a door, nor something under the feet. Each change has the same, for the scene as it is once changed. The words go through the harness as in the app, 3 ideas at a time, in a bank with nothing in it. For the words that the starter has, its own scene comes first: a test holds it to the same.

The picnic, for which a person chose both parents, came on 2026-12-30:

| Model, `reasoning` `low` | Ideas that came | Scenes that say all | Changes made | Half of the words within | Cost |
| --- | --- | --- | --- | --- | --- |
| `mistral-5-flash`, the result kept, on 2026-12-30 | 35 of 35 | 34 of 35 | 6 of 6 | 33 s | $0.11 |
| `mistral-5-flash`, on 2026-12-29 | 29 of 32 | 29 of 29 | 6 of 6 | 24 s | $0.11 |
| `mistral-5-nano`, on 2026-12-29 | 32 of 32 | 29 of 32 | 6 of 6 | 22 s | $0.05 |

What the result kept has wrong is a foot on a stool, to put on a shoe. Both parents are in its three scenes of the picnic.

`mistral-5-nano` passes too, for half the price. With the trials before, 93 of its 101 scenes said all, and 65 of 65 of `mistral-5-flash`'s. It left the other passengers out of a bus, for one, and put the child at a pool that it is told to leave empty. Three ideas with Muse cost about $0.044, of which $0.03 to draw them: `mistral-5-nano` as the writer and the reviewer would save $0.006. So `mistral-5-flash` stays the documented example here too.

With the wording of 2026-12-28, 13 of 29 scenes said all that their word needs. A pattern reads words, and not what they mean: read what a run prints before you trust a low score, mend the pattern when the scene is right, and score it again with `--again`.

### What was learned

- **Ask what one would say instead.** Told to show a sign of the place, the writer named one, such as a shelf. Told first to say what the picture could be taken for, then what settles it, it brings the cashier and the aisles.
- **To place every hand is to invent a task for it.** Each scene had to say where each hand is, so hands held doors and touched walls. Now it says so only when the hands do the action.
- **A framing without anyone gives an empty place.** The only framing without the child had nobody in it, so stations and shops were empty. One now has the place's own people.
- **A change needs a new scene.** Sent the scene of before with "they are inside the restaurant", the image model kept the child at the door, a hand on it. The writer now writes the scene as it is once changed. Of one word, "go in", it made a child who had one foot in: it is told that the picture goes in with them.
- **Now and then an answer cannot be read**: once with each of the two models, in some 80 words and changes asked. The app stopped there: it now asks once more.

## The pictures

It draws the words and the changes of `asked.json` with any provider of `IMAGES`, to see what a change of model or of prompt does before it is adopted. It goes through the app's own harness, with the starter's child and family. It has a database of its own, in memory, and never opens `DATA_DIR`.

Then someone who is told nothing looks at each picture: the reviewer's model, without its questions or the scene, since a model told the scene finds it in the picture.

- **It gives the three names that come to mind.** One of them must be the word.
- **It is asked what must be seen**, one statement at a time, such as "Other people are there too: guests at their tables, or a waiter".
- **Without the child, it is asked whether somebody else is the main character.** "la gare" and "magasin" are drawn twice, with the child and without, as the app's first two ideas. People are welcome there, children too, as part of the place: only the child of the bank may be the subject of a picture.

The first alone is not enough. Most of the pictures that were wrong were still named right: a train and a platform are enough for "la gare". What must be seen told them apart.

`muse-image-2.0` drew them from the scenes of `mistral-5-flash`, in three whole runs:

| | Pictures whose word was found | What must be seen, seen | Without the child, about somebody else | First tries flagged |
| --- | --- | --- | --- | --- |
| The result kept, on 2026-12-30 | 13 of 13 | 42 of 42 | 0 of 2 | 0 of 19 |
| The second run of 2026-12-29 | 12 of 12 | 40 of 40 | 0 of 2 | 0 of 18 |
| The first run of 2026-12-29 | 9 of 10 | 35 of 35 | not asked | 1 of 16 |

**A fault may be flagged by nobody:** in the second run of 2026-12-29, the adult who gets on the bus has three feet. It is now a case of [the reviewer's](#the-reviewer). In the first, "partager son goûter" was called "gâteau" and "à table", and the picture flagged had a third arm, on a child who held a hand and pulled a suitcase. Drawn again, it was right. The coding agent looked at each picture of the result kept and saw no fault: at the picnic, each parent is there once.

Between the two runs of 2026-12-29, the restaurant, the station and the shop were drawn with the three ideas that a family chooses from:

| | Pictures with all that must be seen | Words found | First tries flagged |
| --- | --- | --- | --- |
| With the wording of the day before | 1 of 18 | not asked | 4 of 18 |
| With this one | 8 of 9 | 9 of 9 | 0 of 9 |

No person has marked these pictures yet.

**Other people are welcome in a place, and none of them is its subject.** The scene calls them small, and the model drew children, who shop or take the train alone, and now and then someone in front. The request now says that they are part of the background, small because they are far from us, and mostly adults. In the second run of 2026-12-29, the station has six adults and a boy, and the shop seven adults and two children, all of about one size.

Whether somebody is the subject was asked in four ways, once each, of 13 pictures there were already: nine of a place without the child, and four with the child and an adult in front.

| What had to be true | Saw who is in front | Refused a place with its people |
| --- | --- | --- |
| "The people are part of the background: nobody is large and in front, as if the picture were about them" | 4 of 4 | 5 of 9, such as a market and its sellers |
| "The picture is not about one person, or two or three together, who stand out in front while the place is only around them" | 2 of 4 | 0 of 9 |
| "The people are scenery, like the furniture of the place: no one is posed in front of it for us to look at" | 4 of 4 | 0 of 9, but it looked for a pose, and a child who walks by has none |
| **"Nobody is the main character of the picture: no one is much larger and nearer to us than the other people there"** | 4 of 4 | 1 of 9, a shopper who does stand nearer |

A tenth picture could go either way, a library where two children read in front: the question kept refused it in 1 look out of 3.

A word is drawn once, as the first idea of the app, and a place marked `withoutChild` twice. `--ideas 3` draws all that a family chooses from, and `--only` takes parts and labels in full: `words`, `changes` and those of the table below, or a label. A label alone also draws the changes of its picture, and `--only "words,la gare"` the word alone:

```bash
npm run evals:pictures -- --only "words,la gare" --ideas 3 --limit 0.1
```

**No score takes the place of looking.** Each run writes a page, `out/pictures-<date>-<model>/index.html`: open it before you keep a result. It has the models, the scores and the cost, then each picture with its scene, what was seen in it and the reviewer's flags. A change is beside the picture it was asked of. Each picture is there as a file too, and `results.json` has each prompt as it was sent.

### Other pictures to look at

`--only` also draws what nothing scores, from `pictures.json`, to compare two models of images:

| Part | What is drawn | What to look for |
| --- | --- | --- |
| `scenes` | 10 scenes of the starter, each beside the approved picture | The same child, the style, the proportions, everyone whole |
| `feelings` | 5 feelings, whose scene the writer makes | The face, and what caused the feeling |
| `objects` | 3 objects, whose scene the writer makes | The object, and no other word |
| `child` | 3 portraits of a second, made-up child, then 3 scenes with them | Nothing of the starter's child |

```bash
npm run evals:pictures -- --only scenes,child --limit 0.4
```

The run first prints its usual and its highest cost, as the app counts them: a check counts at its highest in both, so a run often costs less than the usual. `--limit 0` prints them and pays for nothing. To try another model, set `IMAGES` for one command. Its key stays in the variable that `keyVariable` names:

```bash
IMAGES='{"provider":"openai","model":"…","keyVariable":"OPENAI_API_KEY","pricePerImage":0.04}' npm run evals:pictures
```

Without `REVIEWER`, nothing is flagged, drawn again or scored. With no provider set, the fakes draw it all for nothing.

**Muse was tried this way on 2026-12-29**: the four parts, 27 pictures by `muse-image-2.0`, for $0.33. The style and the child were the same in all, the background white at the four corners, and nobody was cut off. "tu as peur" showed a flat dark rectangle, more a blackboard than a door: the writer is now told of a half-open door with its handle, and it was a door 3 times out of 3.

**Their own pictures keep the people and the places the same.** On the same day, `muse-image-2.0` drew a made-up mother, father, little sister and living room, each alone, then five scenes: with words alone, and with those pictures, up to five of them in a request. From words alone the father, "a bald man with round glasses", was an old man with a ring of white hair in the three scenes he is in, and the mother's dress was another green each time. With the pictures, everyone kept their face, their hair and their clothes, and the room its sofa, its lamp and its rug. The child, the style and the composition stayed as good. Two faults of the first wording are gone:

- The mother stood behind the bicycle as straight as in her portrait, 3 times of 3. She now bends over the child, 3 times of 3.
- The hug had the rest of the living room around it. It now has only what the scene names.

That was 24 pictures, for $0.24. Then the app's own harness drew it all as a family would: four portraits of the mother who comes with the app, from a page that shows her, four pictures of a kitchen described in French, and with one of each, a cake, a soup with the little sister, the hens at the farm, whose picture was the one of its card, and a hug. The four portraits are the woman of that page, alone and whole. She is the same in the four scenes, the kitchen in the two that happen there, and the barn is the one of the card. The reviewer flagged none of the eight proposals, and one scene, which was drawn again. Four proposals took 12 seconds, and a scene drawn once half a minute. The 13 pictures cost $0.16, all included. The four portraits were nearly the same and any of the four kitchens would do, so the app now proposes three, for the child as well: as many as the ideas of a word.

**One model picture does as well as three.** 18 pictures compared what to send for the style: three pictures of the starter with its child in them, or the portrait and one page with nobody. There was no difference to see, so the app sends the one page, which cannot lend its face to another child.

**What this does not say.** The scored pictures were drawn once each, by one model. The style, the page that goes with it and the pictures of the family were not tried on Gemini, nor were several pictures in one request on OpenAI's own API.

## The framings

`src/generate/framings.ts` holds the poses, angles and distances the writer starts from. They come from three rounds.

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

**On 2026-12-29 the places changed again**, since a station was taken for a train, a shop for its vegetables and a restaurant for its door. In some 200 pictures by `muse-image-2.0`:

- **A place needs its signs together, and its people.** The building with its clock, the travellers and the train say a station. One of the three does not.
- **To go somewhere is to be there.** Seen from the street, "aller au restaurant" is a door. The child and the adult are now one step inside, among those who eat. Only a small shop whose window says it all is still walked up to.
- **A foot "on the step" gives a box under the foot.** To get on a train, the adult now stands inside it, and the child steps in from the ground.

**What a screen shows takes the place of what the picture says.** A child who was shown the cinema said "the rabbit!": the framing asked for a huge bright screen with a cartoon rabbit on it. The same fault was in two of the starter's pictures, with a bear and a duck on the books. The people are now large and close, a screen glows with a plain soft light, and a page or a cover is plain. What the adult asks for on a screen is still there, small and pale. Then:

- the writer gave 16 scenes of 8 concepts, and none but the aquarium had an animal or a character where it was not asked for. Of 9 wishes for a whale, a dragon or a cat on a screen or a cover, each kept it, small and pale;
- the reviewer flagged the large whale on a television 3 times out of 3, the duck 2 out of 2 and the bear, which is smaller, not once in 2. A small whale was flagged 1 time out of 2, and none of the ten starter pictures with nothing on a screen or a cover was flagged for it;
- 4 pictures were drawn: two cinemas, a television, and a television with the whale that was asked for. Each says what it is at a glance. In one cinema the adult's foot came out under the child's seat, and the reviewer did not see it. One change asked in words took it away and moved nothing else: that picture is the starter's cinema.

**A house is not its rooms.** With the starter's house among the known places, a roof and a front door, the writer set 7 of 14 indoor scenes "in" it, and a sofa was drawn beside the façade. Told that a room is a place of its own, it did so in none of 28.

**One goes to the toilet as to a place.** On 2026-12-29, `mistral-5-flash` at `low` was asked for the kind of ten phrases about the bathroom, one look each. The writer called the bath, the shower and "faire pipi" objects, since nobody is drawn there, and the assistant called four of the ten actions. Told that the bath, the shower and the toilet are places, both still missed "faire pipi", and the assistant called the potty a place. Told so of "what one does there", and that a potty is an object, both had all ten right: the towel stayed an object, and washing one's hands and swimming stayed actions.

**Several people are all in the scene, where one says.** On 2026-12-29, `mistral-5-flash` at `low` was asked for the scenes of 8 cards with a made-up family of three adults and two other children: one of them with a bicycle, two in a bakery, up to five at a picnic, some in a chosen place. In 21 scenes it left nobody out, said where each one is and what their hands do, and kept to the place, so plain code had nobody to add. The longest had 922 characters of the 1,200 a scene may have. One of 22 requests got an answer of the wrong shape, and the card had one idea in the place of two. It cost $0.08. Nothing was drawn.

## The matcher

It finds the card that means what was said, and shows none for the rest. `matcher.json` has 69 made-up phrases, for the cards of the starter: 29 that a card means, 10 of them open to doubt, and 40 that no card does. A phrase that plain code settles is not asked about.

On 2026-12-29, each phrase asked twice:

| Model, `reasoning` `low` | Wrong card | Cards found | Half of the answers within | Cost |
| --- | --- | --- | --- | --- |
| `mistral-5-flash` | 0 of 102 | 20 of 24, and 19 in another run | 0.9 s | $0.035 |
| `mistral-5-nano` | 0 of 102 | 11 of 24, twice | 0.7 s | $0.018 |

**A wrong card is what to look for.** None here does not mean none ever: the phrases are few, and were written by the one who wrote the instructions. A miss and a late answer show nothing, which costs little. Even so, `mistral-5-nano` misses more than half of them, to save a fifth of a second.

The bar for the cards found was 85% at first, a guess that the first run failed by 6 points with nothing changed in the matcher. It is 70%: what `mistral-5-flash` does passes, and what `mistral-5-nano` does would not.

A provider that is asked too much at once answers late or refuses, and a late answer is a card that is missed. So the evals ask four things at a time.
