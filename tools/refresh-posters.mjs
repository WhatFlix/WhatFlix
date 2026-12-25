// Looks up the current poster for every title on TMDB and writes tmdb.js.
//   TMDB_TOKEN=<your API Read Access Token> node tools/refresh-posters.mjs
// TMDB doesn't allow its data to be kept for more than 6 months, so run this at least twice a year.
// If nobody does, script.js stops using the old posters by itself and shows WhatFlix's own artwork.
// Never put the token in a file here: this repository is public.
import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const token = process.env.TMDB_TOKEN;
if (!token) { console.error('Set TMDB_TOKEN to your TMDB API Read Access Token first.'); process.exit(1); }
const root = new URL('../', import.meta.url);
const titles = runInNewContext(readFileSync(new URL('titles.js', root), 'utf8') + ';TITLES');
const get = async path => {
  const res = await fetch('https://api.themoviedb.org/3' + path, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`TMDB answered ${res.status} for ${path.split('?')[0]}`);
  return res.json();
};
const plain = s => s.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

const posters = {}, missing = [];
for (let i = 0; i < titles.length; i += 8) {
  await Promise.all(titles.slice(i, i + 8).map(async t => {
    const film = t.k === 'film', year = Number(t.y.slice(0, 4));
    let hit = null;
    for (const y of [year, year + 1, year - 1]) {   // TMDB sometimes goes by another country's release
      const { results } = await get(`/search/${film ? 'movie' : 'tv'}?query=${encodeURIComponent(t.t)}&${film ? 'primary_release_year' : 'first_air_date_year'}=${y}`);
      hit = results.find(r => plain(r.title || r.name) === plain(t.t));
      if (hit) break;
    }
    if (!hit?.poster_path) return missing.push(t.t);
    posters[t.id] = hit.poster_path;
    if (process.argv.includes('--check')) {
      const d = await get(`/${film ? 'movie' : 'tv'}/${hit.id}`);
      console.log([t.id, `ours ${t.y} ${t.m}m`, film ? `tmdb ${d.release_date.slice(0, 4)} ${d.runtime}m` : `tmdb ${d.first_air_date.slice(0, 4)}-${d.last_air_date?.slice(0, 4)} ${d.status}, ${d.number_of_seasons} seasons, ${d.last_episode_to_air?.runtime}m`].join(' | '));
    }
  }));
}
if (missing.length) { console.error('No match for: ' + missing.join(', ') + '. tmdb.js was not changed.'); process.exit(1); }
const sorted = Object.fromEntries(titles.map(t => [t.id, posters[t.id]]));
writeFileSync(new URL('tmdb.js', root), `/* Written by tools/refresh-posters.mjs. Poster addresses from TMDB, fetched on the date below. */\nconst TMDB = ${JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), posters: sorted }, null, 2)};\n`);
console.log(`${titles.length} posters written to tmdb.js`);
