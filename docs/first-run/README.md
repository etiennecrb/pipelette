# The first real pictures

## One scene drawn three times

Made on 26 December 2026 with the starter character, `gemini-nano-banana-3` for the pictures and `mistral-5-flash` for the reviewer: 3 candidates for each of 3 concepts, with `npm run generate -- "manger" --n 3 --starter`. None is approved: that is for a person.

![Three pictures of a child eating, three of the same child brushing her teeth, and three of an empty swimming pool](sheet.jpg)

| Concept | Scene | Flags | Cost |
| --- | --- | --- | --- |
| manger | The child sits at a table, a fork with a piece of carrot in front of the mouth, the other hand flat on the table. | none | $0.11 |
| se brosser les dents | The child from the waist up, a toothbrush against the teeth, a cup in the other hand. | none | $0.11 |
| piscine | An empty indoor pool with metal steps, a foam board and a ring. | none | $0.10 |

The scenes were the starter's. "piscine" has another one since, with the child.

**What was seen by looking**

- The nine pictures came back in one round, in under 40 seconds for each concept.
- Every child has two arms and two hands, and is fully dressed. Nobody is at the pool.
- **The three pictures of a concept are nearly the same.** They cost three times one picture, and leave nothing to choose from.
- "piscine 2" has a ladder and a flight of steps, each with its rails, where the scene asks for one set of steps. The reviewer let it pass.

**The cost** is $0.32: nine pictures at the `pricePerImage` of the settings, $0.0336, and $0.018 for the reviewer at its measured tokens. That leaves out what Gemini reads and thinks for each picture, which the app did not count yet: the real cost was higher.

## Three ideas, each drawn once

The same day, with the same models and `mistral-5-flash` as the writer: `npm run generate -- "manger" --starter`, which now asks for three different scenes. None is approved either.

![Three different pictures of a child eating, three of her brushing her teeth, and three of her beside a swimming pool in a sun suit](ideas.jpg)

| Concept | The three ideas | Drawn again | Cost |
| --- | --- | --- | --- |
| manger | A fork at a table, an apple in both hands, a bowl of soup on the floor | none | $0.11 |
| se brosser les dents | From the waist up with a cup, on a step at the sink, on a chair with an electric toothbrush | none | $0.11 |
| piscine | A foam board in both arms, both hands on the ladder, one hand on the edge | two | $0.19 |

**What was seen by looking**

- The ideas can be told apart at a glance. The third pool picture is close to the second.
- At the pool, a top and shorts in two pieces left the waist or the thighs bare: the reviewer deleted the three pictures of that try. The suit is in one piece since.
- With the child standing in the water, the legs show through it: four such pictures out of five were deleted. The writer now puts the child beside the water.
