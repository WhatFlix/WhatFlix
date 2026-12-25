// WhatFlix film search: a small Cloudflare Worker that asks TMDB on the website's behalf, so the TMDB key stays private.
// The key is a secret called TMDB_TOKEN in the Worker's settings. Never write it in this file: the repository is public.
//   /?q=local+hero   up to 8 films with that name
//   /?ids=11,346648  up to 8 films by their TMDB number, to refresh saved ones
//   /                says whether it's set up properly
const SITES = ['https://whatflix.github.io'];   // the only websites whose pages may use it
const DAY = 86400;

const tmdb = async (path, token) => {
  const res = await fetch('https://api.themoviedb.org/3' + path, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    cf: { cacheTtl: DAY, cacheEverything: true },
  });
  if (!res.ok) throw Object.assign(new Error(`TMDB answered ${res.status}`), { status: res.status });
  return res.json();
};
const film = d => ({ id: d.id, t: d.title, y: (d.release_date || '').slice(0, 4), m: d.runtime || 0, g: (d.genres || []).map(g => g.name), line: d.overview || '', p: d.poster_path || '' });

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin'), url = new URL(request.url);
    const token = (env.TMDB_TOKEN || '').trim().replace(/^Bearer\s+/i, '');
    const say = (text, status = 200) => new Response(text + '\n', { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    const send = (body, status = 200) => Response.json(body, { status, headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': status === 200 ? `public, max-age=${DAY}` : 'no-store' } });

    if (request.method !== 'GET') return say('Only GET works here.', 405);
    const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
    const ids = [...new Set((url.searchParams.get('ids') || '').split(',').filter(id => /^[1-9]\d{0,8}$/.test(id)))].slice(0, 8);

    if (!q && !ids.length) {
      if (!token) return say('Nearly there: add a secret called TMDB_TOKEN in this Worker’s settings.');
      try { await tmdb('/authentication', token); return say('WhatFlix film search is working.'); }
      catch (err) { return say(err.status === 401 ? 'TMDB didn’t accept the key. Check that TMDB_TOKEN is the long API Read Access Token, not the short API Key.' : 'TMDB isn’t answering right now. Try again in a few minutes.'); }
    }
    if (!SITES.includes(origin)) return say('This search only works from the WhatFlix website.', 403);
    if (!token) return send({ error: 'TMDB_TOKEN is missing' }, 500);

    try {
      const found = q ? (await tmdb(`/search/movie?include_adult=false&query=${encodeURIComponent(q)}`, token)).results.slice(0, 8) : ids.map(id => ({ id }));
      // Search results leave out running times, so look each film up. One that fails doesn't spoil the rest.
      const films = await Promise.all(found.map(f => tmdb(`/movie/${f.id}`, token).then(film, () => f.title ? film(f) : null)));
      return send({ films: films.filter(Boolean) });
    } catch { return send({ error: 'TMDB isn’t answering' }, 502); }
  },
};
