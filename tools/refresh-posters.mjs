// Looks up the current poster for every title on TMDB and writes tmdb.js.
// GitHub runs this by itself: see .github/workflows/keep-going.yml.
//   node tools/refresh-posters.mjs                  films, through WhatFlix's own relay. No key needed
//   TMDB_TOKEN=... node tools/refresh-posters.mjs   films and TV, straight from TMDB
//   --older-than 28                                 do nothing until the posters are 28 days old
// TMDB doesn't allow its data to be kept for more than 6 months. Past that, script.js ignores it and shows WhatFlix's own artwork.
// Never put the token in a file here: this repository is public.
import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const token = (process.env.TMDB_TOKEN || '').trim().replace(/^Bearer\s+/i, '');
const file = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(file(name), 'utf8');
const titles = runInNewContext(read('titles.js') + ';TITLES');
const saved = runInNewContext(read('tmdb.js') + ';TMDB');
const relay = read('script.js').match(/RELAY = '(https:[^']+)'/)?.[1];
const at = process.argv.indexOf('--older-than'), wait = at < 0 ? 0 : Number(process.argv[at + 1]);
if (!(wait >= 0)) { console.error('--older-than needs a number of days.'); process.exit(1); }

const today = new Date().toISOString().slice(0, 10);
const age = kind => (Date.now() - Date.parse(saved[kind]?.fetched || 0)) / 864e5;
const plain = s => s.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const get = async (url, headers) => {
  for (let go = 1; ; go++) {
    let why;
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
      if (res.ok) return await res.json();
      why = `answered ${res.status}`;
      if (res.status < 500 && res.status !== 429) go = 9;   // asking again won't change a refusal
    } catch (err) { why = err.name === 'TimeoutError' ? 'took too long' : 'couldn’t be reached'; }
    if (go >= 4) throw new Error(`${new URL(url).host} ${why}`);
    await new Promise(r => setTimeout(r, 2000 * go));
  }
};

const fromTmdb = async t => {
  const film = t.k === 'film', year = Number(t.y.slice(0, 4));
  for (const y of [year, year + 1, year - 1]) {   // TMDB sometimes goes by another country's release
    const { results } = await get(`https://api.themoviedb.org/3/search/${film ? 'movie' : 'tv'}?query=${encodeURIComponent(t.t)}&${film ? 'primary_release_year' : 'first_air_date_year'}=${y}`, { Authorization: `Bearer ${token}`, Accept: 'application/json' });
    const hit = results.find(r => plain(r.title || r.name) === plain(t.t));
    if (hit) return hit.poster_path;
  }
};
const fromRelay = async t => {
  const year = Number(t.y.slice(0, 4)), off = f => Math.abs(Number(f.y) - year);
  const { films } = await get(`${relay}/?q=${encodeURIComponent(t.t.toLowerCase())}`, { Origin: 'https://whatflix.github.io' });
  return films.filter(f => plain(f.t) === plain(t.t) && off(f) <= 1).sort((a, b) => off(a) - off(b))[0]?.p;
};

const next = { film: saved.film, tv: saved.tv };
let failed = false;
for (const kind of token ? ['film', 'tv'] : ['film']) {
  if (age(kind) < wait) { console.log(`${kind}: posters are ${Math.floor(age(kind))} days old, nothing to do`); continue; }
  const all = titles.filter(t => t.k === kind), found = {}, missing = [];
  try {
    for (let i = 0; i < all.length; i += 4) await Promise.all(all.slice(i, i + 4).map(async t => {
      const path = await (token ? fromTmdb : fromRelay)(t);
      if (/^\/[\w-]+\.(jpg|png|webp)$/.test(path || '')) found[t.id] = path; else missing.push(t.t);
    }));
    // One or two titles without a match get WhatFlix's own artwork. More than that means something is wrong, so change nothing.
    if (missing.length > all.length / 10) throw new Error(`no match for ${missing.join(', ')}`);
    next[kind] = { fetched: today, posters: Object.fromEntries(all.filter(t => found[t.id]).map(t => [t.id, found[t.id]])) };
    console.log(`${kind}: ${Object.keys(found).length} posters${missing.length ? `, own artwork for ${missing.join(', ')}` : ''}`);
  } catch (err) { failed = true; console.error(`${kind}: ${err.message}. Kept what was there.`); }
}
if (age('tv') > 175 && next.tv === saved.tv) next.tv = { fetched: saved.tv.fetched, posters: {} };   // too old to keep

if (JSON.stringify(next) !== JSON.stringify({ film: saved.film, tv: saved.tv })) {
  writeFileSync(file('tmdb.js'), `/* Written by tools/refresh-posters.mjs. Poster addresses from TMDB, fetched on the dates below. */\nconst TMDB = ${JSON.stringify(next, null, 2)};\n`);
  // A new address for tmdb.js, so returning visitors get the new one at once.
  writeFileSync(file('index.html'), read('index.html').replace(/tmdb\.js\?v=[\w-]+/, `tmdb.js?v=${today}`));
}
process.exit(failed ? 1 : 0);
