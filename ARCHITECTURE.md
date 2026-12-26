# Architecture

The main decisions behind Pipelette, each with its reason. How each one is carried out is in the code and its tests.

## Four rules that no setting turns off

- **Nothing is generated live.** The live display only shows approved cards.
- **A wrong picture is worse than none.** When in doubt, the live display changes nothing.
- **A person approves every picture.** A model may check and sort, never approve.
- **A generated child is always fully dressed.** Bath, toilet and swimming pool are drawn as the place or the object, with no child.
