# WhatFlix

Watch smarter. Share better. Decide faster. Live at <https://whatflix.github.io/WhatFlix/>.

It is plain HTML, CSS and JavaScript with no build step, served by GitHub Pages from `main`.
To run it locally: `python3 -m http.server`, then open <http://localhost:8000>.

| File | What's in it |
| --- | --- |
| `titles.js` | The catalogue: 40 films and series, with their vibes and pitches |
| `tmdb.js` | Where TMDB keeps each title's real poster. Written by `tools/refresh-posters.mjs` |
| `posters.js` | WhatFlix's own artwork, shown when a real poster can't load |
| `relay/worker.js` | Film search: a small Cloudflare Worker that asks TMDB, so the key stays private |
| `script.js` | Swiping, recommendations, browse, watchlist, tonight's pick, friends, profile |
| `tools/lookout.mjs` | The daily check of the public sites |
| `fonts/` | Bodoni Moda and Hanken Grotesk, both under the SIL Open Font License 1.1 |

**Add a title:** add a line to `titles.js`. A poster in `posters.js` is optional; without one it gets a plain
lettered one. Never rename an `id`, because people's saved lists and shared links use it.

**Where the data lives:** in each person's own browser (`localStorage`). There is no server or account.
A shared link carries the list inside the link itself, after the `#`. Search words go to the relay and TVmaze, and the TMDB
numbers of saved films go to the relay to refresh their details. Names and lists don't.

**It looks after itself.** `.github/workflows/keep-going.yml` runs every day on GitHub:

- When the posters are 28 days old it looks them all up again, saves them and publishes the site. TMDB doesn't allow its
  data to be kept for more than 6 months, so after 180 days without a refresh the site shows its own artwork instead.
- It checks that this site, film search, TV search, The Golden Apple and Groat Pocket all work. If something is wrong it opens
  one issue here saying what and where to look, and closes it once everything works again.

Films are refreshed through the relay, with no key. To refresh the TV posters too, add a repository secret called
`TMDB_TOKEN` (Settings → Secrets and variables → Actions) holding the TMDB API Read Access Token. Without it, the 11 series
go back to WhatFlix's own artwork from late June 2027. To do it by hand: `TMDB_TOKEN=... node tools/refresh-posters.mjs`
(Node 18 or later).

Never commit the token. This repository is public.

**Outside services:** posters load from [TMDB](https://www.themoviedb.org), which must stay credited in the footer. It is free for non-commercial use only.
Searching in Browse asks TMDB for films, through the relay, and [TVmaze](https://www.tvmaze.com/api) for TV shows (no key needed, data CC BY-SA).

**Film search:** `relay/worker.js` runs on Cloudflare's free plan, with the TMDB token saved there as a secret called `TMDB_TOKEN`.
Cloudflare doesn't follow this repository, so after changing the file, paste it into the Worker again and deploy.
The relay's address goes in two places: `RELAY` at the top of `script.js`, and `connect-src` in `index.html`.
With `RELAY` empty, WhatFlix searches TV shows only. Opening the relay's address in a browser says whether it's working.
