# Architecture

The main decisions behind Pipelette, each with its reason. How each one is carried out is in the code and its tests.

## Four rules that no setting turns off

- **Nothing is generated live.** The live display only shows approved cards. A child must never be the first to see a picture.
- **A wrong picture is worse than none.** When in doubt, the live display changes nothing. A child learns the link between a picture and a thing, and a wrong one teaches a wrong link.
- **A person approves every picture.** A model may check and sort, never approve. The database refuses a card without the name of who approved it.
- **A generated child is always fully dressed.** Bath and toilet are drawn as the place or the object, with nobody. Plain code refuses such a scene with a child before a request leaves, whoever wrote it. At the pool or the beach, it puts the character alone in a one-piece suit from the neck to the knees, with short sleeves and nothing over it, in place of their clothes. In the first real tries, two pieces left the waist or the thighs bare. In each case a picture whose child the reviewer finds undressed is deleted, and said to be.

## One process, one file

- **One Node process, one package, one SQLite file** (`node:sqlite`). A family has a few people and a few hundred pictures. The pictures are blobs in the database, so a backup is one file and a picture is never apart from its card.
- **One writer.** The server and the CLI take a lock beside the database, so only one of them runs on it at a time.
- **The rollback journal, not a WAL.** Once the app is stopped, one file is all there is to copy.
- **The database keeps the promises that matter**: two active cards never share an alias, a concept has one active card, and a picture, a scene and a recipe version never change. A bug in the code cannot break them.
- **Migrations go forward only**, each tested on a database of the version before.
- **Pages rendered on the server**, with htmx and a little script for the microphone, the keyboard, the crop and the card one opens. There is no state in the browser worth losing, no bundler, and a CSP that allows nothing inline and nothing from elsewhere.
- **A phone installs it from the browser**, with its own icon and the whole screen. The icon opens on the half of the app it was added from, and the other half opens in the same window: a page that the manifest left out would open in a browser over the app. It has no service worker: every picture is at home, and a page kept on the phone would show a bank that is no longer the one there is.
- **The bank is one page, in three parts**: the cards, the pictures to choose from, and what comes with the app. What has yet to be a card is never among the filters of the cards, the number of a part is that of what one sees in it, and a search looks in them all. A card opens beside the others and leaves them where they were. Nothing on it has to be saved: each change is kept as it is made.
- **On a phone, what opens over a page is a page.** It has the whole screen, an arrow before its title, and the phone's own way back closes it, since each one is a step in the history. A larger screen shows the same thing as a dialog. Only what asks to confirm is a dialog everywhere.
- **Choosing leads on, and stays in the bank.** One word at a time, under the menu one came by, with the way back to the words that wait and an arrow to each side, as an open card has: a page with none of them left one lost. One click under a picture keeps it, and on a phone that button takes the place of the menu. A decision or a request opens the next word that waits, since pictures take a while and a parent has a minute. No click asks whether one is sure: what it did is said, and one more click takes it back.

## Two halves

The studio is under `/studio`, the live display under `/live`, which the menu calls "Show to the child". `/live` has one link to the studio, for the adult who holds the tablet, and nothing else of it: it calls no provider but the transcription and the matcher, and its modules import none of the generation code. `test/live.test.ts` follows the imports to hold it to that.

The reasons: the page a child looks at stays small and predictable, and providers' terms may refuse an app directed at minors. Generating is an adult's act, in the studio.

## Settings

- **The environment** holds what belongs to the machine and the providers. `src/config.ts` alone reads it, once, at start: a wrong setting stops the start with its name, and an error never quotes a key.
- **The database** holds what belongs to the family, changed on a page by the owner.
- **Every provider may be left out, and has a fake.** Locally, with none set, the app starts on the fakes and says so. Behind a sign-in it never does: a family is never shown made-up pictures.
- **Pictures go through `ImageProvider`**, with two real implementations, Gemini and OpenAI, so that the interface is no one's in particular. The rest is any OpenAI-compatible endpoint. No code outside `src/generate/images/` names a picture provider, but `src/config.ts`, which reads which one is set.

## Sign-in

Pipelette has no password and no session. Cloudflare Access's signed token is verified, or a proxy's header is believed from its own address only. Without either, the app listens on `127.0.0.1` alone. The mode is never guessed. The image refuses to start without a sign-in, and behind the tunnel with anything but Access.

One installation is one family: everyone in it uses both halves, and only the owner changes the settings, the family and the places.

## The recipe

A bank is consistent because every request is built the same way, from a character, a style, fixed rules and one reference picture. A change makes a new version. A card keeps the version it was made with, since a picture the child has learned should not change by itself.

**The drawing style is Pipelette's own, in its own words**, not the habit of the model of the day. The first look came partly from one model's own taste, and another model given the same request drew another bank. So the words in `starter/character.json` say it all: the line, the washes, the colours, the background. It stays a setting of the family. A bank that never changed those words gets the new ones when a release has some, once, as a new version of its recipe (`src/recipe/style.ts`): its next pictures have them, and its cards stay. That is remembered in the settings and is no migration, so that an older version of the app still opens the bank, and an owner who puts the old words back keeps them. A **Settings** page left open through the update says the old words too, so the page sends what it showed with what it has, and only what someone changed counts. The words the app had before stay beside the new ones, in both languages, for that and for the pictures drawn with them. The command line does it as the server does, since either may be the first to open the bank.

**A page of the app's own book goes with each request**, last, for the model to match: words alone left each model some of its own taste. It is one of the ready pictures, with nobody in it, so that no other child's face can slip in: the farm, or the beach for the card of the farm. With the child's portrait it did as well as three pictures of the starter's child. It goes only while the bank has the app's style of today, since it would go against any other, and never with a change to a picture, which keeps all the rest as it is. It goes only to a provider known to take several pictures, which each one says of itself: a server that copies OpenAI's API may take one, or none, and gets the style in words alone. The request names each picture by its place among those sent, and says that the composition and the real place still come from theirs.

**Another model may draw the pictures.** Run the eval of the pictures in [evals/README.md](evals/README.md) on it, read its scores, look at them beside those of the bank, then change `IMAGES`. No score takes the place of looking, and the cards that are there stay.

**When the family or a place changes, the app says which cards show them as before, and a person chooses which to draw again.** `src/generate/likeness.ts` compares what the card was drawn from with today's words, for only the people, the clothes and the place that are in it. The picture of the card goes with the request, before the child's portrait, and gives the composition: only the people and the place are new. It is drawn once, whatever the reviewer says, since another scene would lose that composition. It is one more candidate, and the card stays until a person replaces it. The pictures that come with the app are drawn again for another family in the same way. A change to one detail is the other way round: its request describes everyone as they were when the picture was drawn, or the model would change them too. A picture drawn again later keeps every detail that was changed.

**The studio opens after its first steps**: a child, then one adult at least. Every picture needs both, and a page that offers to draw before they are known can only refuse. The pictures of the third step may wait.

**A description is looked at once before it is used.** Plain code says what makes pictures change from one to the next: a garment with no colour, two that touch in the same one, hair that is not described. The writer's model adds what plain code cannot see, and what it would write instead. Neither one refuses: the person takes the suggestion or goes on. What is refused is only what undresses a child. The rules are in `src/recipe/advice.ts` and `src/generate/assistant.ts`.

What changes from one concept to the next is only the scene. What it is about depends on the concept:

- **An action is about the child**, who is always there, large.
- **A place or an object is about the place or the object.** The child is there only when that helps to understand it, such as a baguette in the arms in front of a bakery, whose front alone looks like any shop's. A swimming pool is understood by itself, and has nobody. Of three ideas for a place or an object, one is without the child and one has them, since only the adult knows which one their child understands.
- **The child is never alone where a young child would not be**: in the street, in a shop, on a bus, at the doctor's. An adult is with them.
- **No family is assumed.** A family says who its adults are before anything is drawn, as many as it has, each with a name and a look, in its own words. A scene has only `{adult}`, and the app puts one of them there, by number: `{adult_2}`. So the same scene works for any family, a person changes who is in a picture without writing it again, and the adult is the same from one picture to the next, as the clothes are. The writer never chooses who it is, and the name is not sent, unless the phrase itself has it.
- **Another child of the family is there only when asked for,** by the phrase that names them or by a person's choice. They take no turns as the adults do: a child who is there for no reason makes it unclear who the picture is about. They are never at the water, where only the character has a suit.
- **As many of the family as a person wants are in one picture.** The writer is then told how many, and has a word for each, by rank: `{adult_1}` is the first asked for, whoever that is, so its scene still works for any two. "The adult" would be any of them, so it writes their word at each mention, and the request says "the first adult" and "the second child" once they are described. Whomever the phrase names, or can only mean, stays among them: for "un câlin à papa", another adult one ticks comes beside him. Someone the writer leaves out is added beside the child by plain code, and the reviewer looks for one missing or drawn twice.
- **A place is the same everywhere,** as the clothes and the people are: the forest of "se balader en forêt" is the one of the card "la forêt". The writer describes a place the first time, the app keeps those words, and every scene has only `{place_3}`. The writer is told the places by name, since only a model sees that "les bois" is that forest. A family may write a place itself, or change one: the pictures already drawn stay. It may also say where a picture happens: that place then takes the one of the scene, and is said after a scene that is nowhere.
- **A picture never worries the child.** An adult who faces the child beside a train says goodbye, though the scene only meant "the station". They travel together, turned the same way, each with a suitcase. The writer is asked what else its scene could tell.
- **A feeling is shown with its cause**, on a face described part by part. In [a study of 120 children aged 4 to 10](https://pubmed.ncbi.nlm.nih.gov/20849034/), a short story of cause and consequence told a feeling better than a face overall, most of all for fear. Only surprise was clearer on the face. The stories were told in words, not in pictures. The cause is mild and ordinary, such as a door half open on a dark room for "avoir peur", since the picture may name a fear but not give one. What is felt in the body, such as tired or cold, has no cause to show, only its sign.
- **An object shown alone is one whole thing, with the part that tells it from what looks like it.** With nobody using it, only its shape says what it is, so a garment is flat or on a hook, never filled out as if someone wore it. A word for many things, such as "un fruit", shows several: one apple is the picture of "la pomme".
- **A place made by its people has them**, with the child or without: a school with no other child is only a building, and a train along an empty platform is the picture of a train, not of the station. They are its background, other children too: **a picture that has somebody as its clear subject is about the child of the bank.** Without that child, they are small, few and mostly adults, and none of them stands out. Only a place one often finds empty, such as a beach or a swimming pool, has nobody.
- **A place is shown from the inside**, where the child lives it: a classroom says school, and its front could be anything. A house, or a small shop whose window says it all, is seen from the street.
- **To go somewhere is to be there at last.** The child and the adult are already inside, and look at what is there. At the door of a restaurant, a hand on its handle, a child says "the door".
- **A place shows two or three signs that only it has**, large: the whiteboard of a school, the open scissors of a hairdresser. One alone is often the picture of something else: a shelf of vegetables says "vegetables", not "the shop". So the writer first says what one would name instead, then the signs that settle it, and only then writes the scene.

**A body has the proportions of its age, and is whole.** One model drew large heads on short bodies, and cut an adult's head off. The request says how a body is made and that nobody in front is cut, unless the scene asks for a closer view, such as from the waist up for brushing teeth. It asks for a narrow margin: with a generous one, the child came out small. This is in the request itself and not in the rules, which a recipe version keeps as they were. The reviewer flags both under the question that was there for what cannot be, only when they are plain: a false alarm has a good picture drawn again for nothing.

The prompt and the reviewer follow the same split: a rule that the child is large, meant for actions, once turned each place into a portrait.

**The writer starts from framings that worked**, in `src/generate/framings.ts`: a pose, an angle and a distance, each with a scene to copy. A model that finds a new pose each time finds many that are drawn badly. One is added only for pictures that a person looked at: see [evals/README.md](evals/README.md#the-framings).

These rules for writing one come from many failed pictures, and are in the writer's instructions (`src/generate/writer.ts`):

- **Show the start or the end of a gesture, never its tangled middle.** Image models draw a half-worn garment badly: a coat being put on gave three arms, then an impossible hand. Pulling up its zip worked the first time.
- **Describe the pose, not the result**: where each hand is, and what it holds. "Is washing" leaves the model to invent the hands.
- **Clothes that touch have clearly different colours.** Otherwise a sleeve melts into the one below, and an arm is lost or doubled.
- **A hand has a task only when the action is made by the hands.** Told to place every hand, the writer gave each one something to do: a door to hold, a wall to touch, and a box under a foot. Elsewhere it says what people do and look at, and the image model knows how one stands.
- **Name the furniture and the angle.** On a white background, a child with no chair floats.
- **Two scenes never have the same pose.** The child tells cards apart by their shape before their details.
- **The clothes never change.** The day clothes, the pyjamas, the coat, the hat, the gloves and the swimsuit are chosen once, with the character, and a scene names them only by a placeholder, such as `{top}` or `{pyjamas}`. So a scene works with any character, and a child is not dressed in one way in one picture and in another way in the next. The code says in each request which of them are worn, and the reviewer checks it. Of the swimsuit, only the colour can be chosen: its cut is what covers the child. In the starter each colour carries one idea: green to go outside, pink for the cold, on both the hat and the gloves, purple for the night, orange for the water.

## The harness

**Every picture drawn is kept**, chosen or not, with its request, its checks and what a person said of it: a picture that failed teaches more about the scenes than one that worked. The page that shows them all is `src/generate/history.ts`. The one exception is a child who is not fully dressed: that picture is deleted at once, and only the reason stays.

**What a person decides, they can take back.** A card just added goes as if nobody had added it, and pictures left aside wait again: a click on a phone goes wrong easily, and a question before each one would be read by nobody. Leaving pictures aside deletes none of them.

`src/generate/harness.ts` is one module, used by the studio and by the CLI.

- **Cards are asked for as a list, typed or said, and looked over before anything is drawn.** One misheard word would be three pictures of the wrong thing. Plain code reads what is typed, as one types it: it is instant, costs nothing, and always reads a text the same way. Only what is said aloud, with its hesitations and without a comma, goes to the writer's model, and plain code reads it when the model is late. Code then says what each card would be: new, there already, ready with the app, or refused.
- **One click does the rest.** For a word alone the writer makes 3 different scenes, each is drawn once, and the reviewer checks each picture. One with a fault is drawn once more, its scene made tighter on that fault, and never a third time: the highest cost is known before the click. The new picture takes the place of the first, which stays under it, small.
- **The page shows each picture's place from the click on**, and what is being done there. Nothing appears that is then taken away: a picture that is being drawn again stays, faded, in its place.
- **A person asks in their own words**: a whole picture, from which the writer makes the scene, or one detail to change in a picture that is there. An edit sends that picture and the sentence, and the next one starts from its result, so that changes add up. The writer first writes the scene again as it is once changed, and keeps the rest: told the scene of before and a change that goes against it, an image model kept the first, and a child sent into a restaurant still held its door. Without a writer, or when it fails, the request says the scene of before, then the changes. The reviewer is told of them all, or it would flag what was asked for.
- **No scene is drawn twice for a choice.** Several pictures of one scene came out [nearly the same](docs/first-run/README.md): they cost more and gave nothing to choose from. So a scene that a person wrote, or a place on a photo, is one picture.
- **Every request stands alone.** No provider's session, no history. The same recipe and scene give the same request, and what was asked can be read again on the picture's own page.
- **Money is checked before each request**, at the most it may cost, against the day's limit, then counted at what the answer says it used, at the prices of the settings. Each picture is saved as it arrives, so one failure never loses the others, and a restart never pays twice for one received.
- **Only 429 and 5xx are asked again**, and an answer of the writer that nobody can read, once. A model fails at the shape of its answer now and then, and without a scene the card would stop there: both tries are counted. A request that timed out may have been billed. An account without credit is answered 429 too, and is told apart, since asking again never helps.
- **The reviewer answers fixed questions**, yes or no with a short reason, and lists every hand and every arm, and what is odd, before it answers. It flags and sorts. It hides nothing but a child who is not fully dressed.
- **It judges the picture, and not how closely it follows the scene.** A fault is something one can point at, that a parent would mind: another number of plates, or a hand hidden in a hug, is none. What only some pictures need to be told, such as how people hide each other's arms, goes with those alone, since a rule that most pictures do not need makes the reviewer worse at the others.
- **The models are measured, and so is what they are told**: [evals/README.md](evals/README.md). A change of a few words once made the reviewer miss more hands. The evals are billed, so no test runs them. But a test fails when what a model is told has changed since its last result, and says which one to run.

What a model writes is untrusted: it is read against a schema, cut to a length, and escaped like anything a person types.

## The live display

- **Plain code matches first.** It is instant, the same phrase always gives the same cards, and a test can say why. It matches whole words, the longest phrase first, then each step may only take cards away: something denied, something over, an abstract word when a concrete one is there.
- **A model is asked only for what plain code did not find**, such as "au jardin" for the card "parc". It chooses among the approved cards or answers none, and code checks that the card exists and that the words were said. Plain code keeps the last word: what is denied or over is never asked about, nor is an abstract word such as "stop". A late answer shows nothing. It was [measured](evals/README.md#the-matcher), and `MATCHER` left out turns it off.
- **What depends on a language is one module** in `src/shared/speech/`. A second language is a second module.
- **All a person reads or types is in the language of the app, and only the request to the image model is in English.** The rules, the framings and the starter were measured in English, so they stay so. What the writer makes in English, a scene or the look of a place, comes with the same thing in the family's language, and the pages show that one: `src/recipe/wording.ts`. What a family types is put in English once, by the writer's model, and kept: one request speaks one language, and without a writer the text goes as it was typed. No page shows a word between braces: a scene is read with the family's own names and clothes in it, and a name typed in a request is understood, then replaced by what that person looks like. The guard against an undressed child reads both languages. The whole request can be read on each picture's page, in **Picture history**.
- **The words of a card are found, not asked for.** The writer gives the short forms an adult says, and the matcher's model finds close meanings. A person adds a word or takes one away. None can be named to keep a card away: a card "voiture de police" already wins over "voiture", since the longest phrase does. The database still has the words that were, unused.
- **Hold to talk is the default.** It says when the parent means to be heard, sends less, and mishears less. Continuous listening waits for the owner to allow it.
- **The favourites exist because speech is late.** Two taps show a card at once, where a phrase waits for its transcription. They start with what is said every day, and each is one of the starter's ideas, so that a new family can have them all.
- **One picture shown is alone on the screen.** Others beside it, however small, are as many things the child may think are meant. So the favourites and the search wait in menus, over the picture, and a card chosen closes them. A card shown full screen from the bank is the same picture and word, on the same white. A touch on it does nothing: a child points at what they see, and the studio is right under it.
- **The button says where one is.** It goes down as it is pressed, and turns red once the microphone hears, which comes a little later: what is said before is lost. Its ring follows the voice, then turns while a card is looked for. All the app says is under it, away from the picture and its word, and nothing else on the page moves.
- **Sound is never stored, and a transcript is never written.** What matched nothing stays in memory until a restart, so that a parent can make a card of it.

## Abstract words

The bank is for what can be seen: actions above all, even complex ones, then places and objects. "Encore" or "attends" have no scene, and an adult says them better with a sign, such as those of the LSF, the French sign language. The studio is not made to draw signs: a wrong one would teach the child something false, and nothing here can check it. So a word the writer finds abstract stops before anything is drawn, and waits in the bank with that suggestion, until a person drops it. It refuses nothing, since the writer can be wrong: a person may have it drawn all the same, as the child making a gesture, which is no sign of a language.

The studio once took pictograms from ARASAAC for these words. They were in another style than the rest of the bank, under a licence that is not the repository's. A card made from one stays, with its credit, and is still never sent to a model.

## What was left out

A website, accounts, several families in one installation, an app in a store, a queue, a second process. A family needs none of them, and each would be one more thing to keep alive.
