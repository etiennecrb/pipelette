# Back up and restore

One file holds everything: the pictures, the cards, the recipe, the settings and what was spent. The keys are not in it: they are in `.env`.

## Back up

This runs while the app runs:

```bash
mkdir -p -m 700 ~/pipelette-backups
docker exec -u node pipelette-app npm run -s backup -- /tmp/copy.sqlite &&
docker cp -q pipelette-app:/tmp/copy.sqlite ~/pipelette-backups/pipelette-$(date +%F-%H%M).sqlite
docker exec pipelette-app rm -f /tmp/copy.sqlite
```

Do it after each day in the studio, or put these lines in a script that runs every night. Keep a copy on another machine, with one of `.env`, and keep both private.

Without Docker, `npm run backup -- <file>` does the same, on the database of `DATA_DIR`.

## Restore

What was added since the copy is lost. Give the copy's name:

```bash
copy=pipelette-2026-12-26-2130.sqlite
```

```bash
cd ~/pipelette &&
test -s ~/pipelette-backups/$copy &&
docker compose down &&
docker run --rm -v pipelette_data:/data -v ~/pipelette-backups:/from:ro --entrypoint sh pipelette \
  -c "rm -f /data/pipelette.sqlite* && cp /from/$copy /data/pipelette.sqlite" &&
docker compose up -d
```

On a new machine, [install Pipelette](install.md) first, with the `.env` you kept, then run the same command.

A copy opens with the version of Pipelette that made it, or a later one, never an earlier one.
