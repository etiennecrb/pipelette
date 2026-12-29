# Install

Pipelette runs on one Linux machine, with Docker Compose. One installation is one family.

## Just looking

With Node.js 24, and without any key. The pictures, the checks and what is heard are made up, and everything stays in the folder `data`.

```bash
git clone https://github.com/etiennecrb/pipelette.git
cd pipelette
npm install
npm run dev
```

Open [localhost:8080](http://localhost:8080).

## What you need

- **A Linux machine**, x86-64, with Docker Engine and Compose. The image also has what ARM needs, but nobody has tried it there.
- **A way in**: a Tailscale account, or a domain on Cloudflare. Pipelette has no passwords of its own: what stands in front of it signs people in, and says who each one is.
- **Keys**, if you want them: one for the pictures, one for the texts, the checks and the transcription. [Every provider may be left out](settings.md#the-providers).

**The microphone needs https.** A browser opens it only on an https address, or on `localhost`. Both ways in below give one. On a plain `http://` address of your network, the live display has its favourites and its search, and no microphone, and you add cards by typing.

## 1. Get the code

```bash
git clone https://github.com/etiennecrb/pipelette.git ~/pipelette
cd ~/pipelette
[ -e .env ] || cp .env.example .env
chmod 600 .env
```

`.env` holds your settings and your keys. Every command below runs in `~/pipelette`.

## 2. Prepare the way in

| | Tailscale | Cloudflare Access |
| --- | --- | --- |
| You need | An account | An account, and a domain there |
| Your family | Installs Tailscale on each device | Installs nothing, and signs in on a page |
| Open to the internet | Nothing | The sign-in page |
| Who else could read the traffic | Nobody | Cloudflare |

### Tailscale

1. On the [DNS page](https://login.tailscale.com/admin/dns), turn on **MagicDNS** and **HTTPS Certificates**. The machine's name goes on the public list of certificates.
2. On the [Keys page](https://login.tailscale.com/admin/settings/keys), generate an auth key with the default options.
3. In `.env`, keep `COMPOSE_PROFILES=tailscale`, and write the key after `TS_AUTHKEY=`.
4. After `FAMILY=`, write the Tailscale logins of the other people to let in, separated by commas.

Pipelette will answer at `https://pipelette.<your tailnet>.ts.net`. The tailnet's name is at the top of the DNS page.

### Cloudflare Access

Do it in this order, so that the address is never open without its sign-in. The steps are in the [Cloudflare dashboard](https://dash.cloudflare.com), under **Zero Trust**.

1. Add a way to sign in, such as **One-time PIN**.
2. Add a policy that allows your family's email addresses, and nobody else.
3. Create a **Self-hosted** application on `pipelette.example.com`, your own address, with that policy. Copy its **Application Audience (AUD) Tag**.
4. Create a tunnel, and copy its token. Skip the command it shows: Pipelette runs the connector itself.
5. In the tunnel, publish the same address, to `http://localhost:8080`.
6. In `.env`, set `COMPOSE_PROFILES=cloudflare`, then `CLOUDFLARE_TUNNEL_TOKEN`, `ACCESS_AUD`, and `ACCESS_TEAM`, the start of `your-team.cloudflareaccess.com`.

## 3. Fill in .env

`OWNER_EMAIL` is the address you sign in with, at Tailscale or in Cloudflare Access. If you sign in to Tailscale with GitHub, it is `alex@github`. The owner alone changes the settings and the recipe.

Then the providers. `.env.example` has a complete set: Gemini for the pictures, Mistral for everything else. Write the two keys after `GEMINI_API_KEY=` and `MISTRAL_API_KEY=`, or empty the lines of the providers you do without. A line that names a key you have not set stops the start, and says so.

- **Gemini** needs billing on. Without it, the picture model has a quota of zero, and every request is refused.
- **Muse**, by Meta, can draw the pictures instead: see [the providers](settings.md#the-providers) for its line and its key.
- Read each provider's terms before you use it: see [Where your data goes](your-data.md#your-providers-terms).

## 4. Start it

```bash
docker compose up -d --build
```

Then ask it what is missing:

```bash
docker exec -u node pipelette-app npm run -s doctor
```

It tries each provider that is set, and says in plain words what is missing or refused. It spends a fraction of a cent, and never prints a key.

If the container restarts instead, its log names the setting to correct:

```bash
docker logs --tail 20 pipelette-app
```

## 5. Open it

Open its address and sign in. The studio asks for a character first: [Making your library](making-your-library.md) goes on from there. The page to open on the child's tablet is `/live`, **Show to the child** in the menu.

- **"Access denied"** shows the address you signed in with. Write that one in `OWNER_EMAIL`, or in `FAMILY`, then run `docker compose up -d`.
- With Tailscale, find `pipelette` on the [Machines page](https://login.tailscale.com/admin/machines) and choose **Disable key expiry**. Otherwise it is signed out one day.

### On a phone or a tablet

It installs as an app, with its own icon and the whole screen:

- **iPhone and iPad**: in Safari, **Share**, then **Add to Home Screen**.
- **Android**: in Chrome, the menu, then **Add to Home screen**.

Do it from the https address you signed in to. The icon opens on the half of the app you were in: add it from **Show to the child** for the child's tablet, and from the library for your own phone. Nothing is kept on the phone: the app needs your machine to answer.

If an icon from before an update opens pages in a browser window over the app, remove it and add it again.

Last, [set up a backup](backup.md).

## Update

[Make a backup](backup.md), then:

```bash
git pull
docker compose up -d --build
```

The database moves to the new version by itself as the app starts, and never back: to return to the version before, restore the backup with it.

## Change the way in

The two never run together. Stop the first, change `.env`, then start the other. The data stays.

```bash
docker compose down
```

```bash
docker compose up -d --build
```
