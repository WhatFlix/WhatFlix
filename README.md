# WhatFlix

Watch smarter. Share better. Decide faster. Live at <https://whatflix.github.io/WhatFlix/>.

It is plain HTML, CSS and JavaScript with no build step, served by GitHub Pages from `main`.
To run it locally: `python3 -m http.server`, then open <http://localhost:8000>.

| File | What's in it |
| --- | --- |
| `titles.js` | The catalogue: 40 films and series, with their vibes and pitches |
| `posters.js` | An SVG poster for each title, drawn for WhatFlix |
| `script.js` | Swiping, recommendations, browse, watchlist, tonight's pick, friends, profile |
| `fonts/` | Bodoni Moda and Hanken Grotesk, both under the SIL Open Font License 1.1 |

**Add a title:** add a line to `titles.js`. A poster in `posters.js` is optional; without one it gets a plain
lettered one. Never rename an `id`, because people's saved lists and shared links use it.

**Where the data lives:** in each person's own browser (`localStorage`). There is no server or account.
A shared link carries the list inside the link itself, after the `#`, so it is never sent to a server.

**Outside services:** searching in Browse asks [TVmaze](https://www.tvmaze.com/api) for TV shows (no key needed, data CC BY-SA).
