# 🎨 Little Artists

A free, self-hosted drawing studio for kids (ages ~2–8). No ads, no subscriptions, no
accounts — just a web app on your home network where your kids draw, color, and every
masterpiece is saved forever.

## Features

- **Household profiles** — Netflix-style picker. Each kid taps their animal and starts
  drawing. No passwords.
- **A full drawing suite built for little hands** — huge buttons, emoji labels, and
  forgiving tools:
  - 🖌️ Brush, 🖊️ Marker, 🖍️ textured Crayon, 🌈 Rainbow brush, ✨ Sparkles, 🧽 Eraser
  - 🪣 Tap-to-fill paint bucket (respects coloring-page outlines)
  - 🔷 Stretchy shapes (line, circle, square, star, heart)
  - 😀 50+ emoji stamps
  - 19 big color swatches + a full color picker, 4 brush sizes
  - Undo / redo, cheerful sound effects (mutable)
  - **Auto-save** — everything saves itself a few seconds after the last scribble and
    before leaving the page; the ⭐ button is just for the satisfying ding
- **A forever gallery** — drawings are saved on *your* server as plain PNG files, per
  kid, with dates. Open them years from now, download, print, or keep coloring where
  they left off. Deleting is protected by a grown-ups-only gate.
- **Coloring pages**
  - 10 original pages built in (cat, puppy, dinosaur, rocket, fish, butterfly, house,
    tractor, unicorn, robot)
  - **Photo → coloring page**: upload any photo and it becomes line art to color, right
    in the browser — photos never leave the device
  - Drop your own SVG/PNG pages into `data/coloring-pages/` and they appear in the app
- **Works great on tablets and phones** — touch-first, palm-friendly; on small
  screens the tools tuck into a scrollable strip under the canvas.

## Quick start (Docker, recommended)

```bash
git clone <this repo>
cd draw
docker compose up -d --build
```

Open `http://<your-server>:3000` from any device on your network.

All app data lives in the `./data` folder next to `docker-compose.yml`.

## Quick start (plain Node)

Needs Node 22+.

```bash
npm ci            # if this fails on npm 10.x, use: npm install --legacy-peer-deps
npm run build
node .output/server/index.mjs
```

Environment variables:

| Variable     | Default  | Meaning                          |
| ------------ | -------- | -------------------------------- |
| `DATA_DIR`   | `./data` | Where profiles/drawings are kept |
| `NITRO_PORT` | `3000`   | HTTP port                        |
| `NITRO_HOST` | —        | Set `0.0.0.0` to serve your LAN  |

## Where the drawings live (and how to keep them forever)

```
data/
├── profiles.json                  # the household
├── drawings/<profile-id>/
│   ├── <drawing-id>.png           # the finished picture — a normal PNG
│   ├── <drawing-id>.paint.png     # paint layer (so "keep coloring" works)
│   ├── <drawing-id>.line.png      # coloring-page outlines, if any
│   └── <drawing-id>.json          # title + dates
└── coloring-pages/                # drop extra coloring pages here
```

**Back up the `data/` folder** — it *is* the archive. The `<drawing-id>.png` files are
ordinary images you can browse without the app. Removing a profile in the app never
deletes its drawings folder.

## Adding more coloring pages

Drop `.svg` or `.png` files into `data/coloring-pages/` — they show up in the
📖 page picker immediately (bold black outlines on white work best, so the fill
bucket has closed regions to fill). Good sources of free, public-domain line art:

- [openclipart.org](https://openclipart.org) (CC0)
- [publicdomainvectors.org](https://publicdomainvectors.org) (CC0)
- Or take a photo of anything and use the built-in 📷 photo converter!

## Notes for grown-ups

- The app has **no authentication** — host it on your home network, not the open
  internet.
- Destructive actions (deleting drawings/profiles) sit behind a multiplication
  question little kids can't answer.
- Everything runs locally; there are no external services, trackers, or CDNs.

## Tech

Nuxt 4 (Vue 3, SPA mode) + Nitro server routes. Drawings are stored as flat files —
no database to maintain or migrate. The photo → line-art converter (grayscale →
gaussian blur → Sobel edges → threshold → despeckle) runs entirely client-side on a
canvas.
