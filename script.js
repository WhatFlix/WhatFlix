'use strict';
{
  // The film search relay (relay/worker.js). Leave it empty and WhatFlix searches TV shows only.
  // Its address must also be in connect-src in index.html.
  const RELAY = 'https://whatflix-search.sebbthompson.workers.dev';

  /* ---------- small helpers ---------- */
  const $ = sel => document.querySelector(sel);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const pad = n => String(n).padStart(2, '0');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => (b % 36).toString(36)).join('');
  const length = m => !m ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + pad(m % 60) : ''}`;
  const clock = (mins = 0) => new Date(Date.now() + mins * 6e4).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  // A film that finishes at 1 a.m. still counts as last night, so a "night" runs until 5 a.m.
  const night = (back = 0) => { const d = new Date(Date.now() - 5 * 36e5); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  /* ---------- saved state ---------- */
  const KEY = 'whatflix.v1';
  const OWN_ID = /^(tv|m|x)-[a-z0-9]{1,16}$/;   // titles that aren't in the catalogue: from TVmaze, from TMDB, and hand-typed
  const FILM_ID = /^m-[1-9]\d{0,8}$/;
  const age = t => (Date.now() - t.at) / 864e5;   // days since a film's details came from TMDB
  const catalogue = new Map(TITLES.map(t => [t.id, t]));
  const blank = () => ({ me: randomId(), name: '', want: [], no: [], seen: {}, extra: {}, friends: [] });

  // Everything read from storage or from a friend's link goes through these two.
  const cleanTitle = (id, o) => {
    if (!OWN_ID.test(id) || !o || typeof o !== 'object' || typeof o.t !== 'string' || !o.t.trim()) return null;
    const words = a => Array.isArray(a) ? a.filter(s => typeof s === 'string').slice(0, 6).map(s => s.slice(0, 24)) : [];
    const img = typeof o.img === 'string' && o.img.startsWith('https://static.tvmaze.com/') ? o.img : '';
    const t = { id, t: o.t.trim().slice(0, 90), y: String(o.y || '').slice(0, 12), k: o.k === 'tv' ? 'tv' : 'film', m: Math.min(999, Math.max(0, Math.round(Number(o.m)) || 0)), g: words(o.g), v: [], by: '', line: String(o.line || '').slice(0, 400), img };
    if (!id.startsWith('m-')) return t;
    if (!FILM_ID.test(id)) return null;
    t.at = Math.min(Date.now(), Number(o.at) || 0);
    t.p = /^\/[\w-]{5,60}\.(jpg|png)$/.test(o.p) ? o.p : '';
    // TMDB's terms again: past 6 months keep only the name, until refreshFilms() has asked for the rest afresh.
    return t.at && age(t) > 180 ? { ...t, m: 0, g: [], line: '', p: '' } : t;
  };
  const cleanIds = (ids, extra) => Array.isArray(ids) ? [...new Set(ids)].filter(id => typeof id === 'string' && (catalogue.has(id) || Object.hasOwn(extra, id))).slice(0, 300) : [];
  const cleanExtra = raw => {
    const out = {};
    for (const [id, o] of Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(0, 300)) { const t = cleanTitle(id, o); if (t) out[id] = t; }
    return out;
  };
  const cleanState = raw => {
    const s = blank();
    if (!raw || typeof raw !== 'object') return s;
    if (/^[a-z0-9]{1,12}$/.test(raw.me)) s.me = raw.me;
    s.name = String(raw.name || '').slice(0, 30);
    s.extra = cleanExtra(raw.extra);
    s.want = cleanIds(raw.want, s.extra);
    s.no = cleanIds(raw.no, s.extra);
    for (const id of cleanIds(Object.keys(raw.seen || {}), s.extra)) { const r = raw.seen[id] || {}; s.seen[id] = { d: /^\d{4}-\d\d-\d\d$/.test(r.d) ? r.d : null, r: r.r === 1 || r.r === -1 ? r.r : 0 }; }
    for (const f of Array.isArray(raw.friends) ? raw.friends.slice(0, 50) : []) { const c = cleanFriend(f); if (c) s.friends.push(c); }
    return s;
  };
  const cleanFriend = f => {
    if (!f || typeof f !== 'object' || !/^[a-z0-9]{1,12}$/.test(f.id)) return null;
    const extra = cleanExtra(f.extra);
    return { id: f.id, name: String(f.name || '').trim().slice(0, 30) || 'A friend', want: cleanIds(f.want, extra), loved: cleanIds(f.loved, extra), extra };
  };

  let canSave = true;
  const load = () => { try { return cleanState(JSON.parse(localStorage.getItem(KEY))); } catch { return blank(); } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { canSave = false; } };
  let state = load();
  save();

  const title = id => catalogue.get(id) || (Object.hasOwn(state.extra, id) ? state.extra[id] : null) || found.get(id) || state.friends.map(f => f.extra[id]).find(Boolean) || (incoming && incoming.extra[id]) || null;
  const found = new Map();      // the latest search results
  let incoming = null;          // a friend's list being looked at but not saved yet
  const status = id => Object.hasOwn(state.seen, id) ? 'seen' : state.want.includes(id) ? 'want' : state.no.includes(id) ? 'no' : '';

  // Every change goes through here, so every change can be undone.
  const change = (message, fn) => {
    const before = JSON.stringify(state);
    fn();
    save(); render();
    if (message) toast(canSave ? message : `${message} (This browser won’t let WhatFlix save, so it’ll be gone when you close the page.)`, 'Undo', () => { state = cleanState(JSON.parse(before)); save(); render(); });
  };
  const place = (id, where, extra = {}) => {
    const t = title(id);
    if (!catalogue.has(id) && t) state.extra[id] = t;
    state.want = state.want.filter(x => x !== id);
    state.no = state.no.filter(x => x !== id);
    if (where !== 'seen') delete state.seen[id];
    if (where === 'want') state.want.unshift(id);
    if (where === 'no') state.no.push(id);
    if (where === 'seen') state.seen[id] = { d: null, r: 0, ...state.seen[id], ...extra };
  };
  const ACTIONS = {
    want: id => change(`${title(id).t} is on your watchlist.`, () => place(id, 'want')),
    no: id => change(`Fewer like ${title(id).t}.`, () => place(id, 'no')),
    seen: id => change(`${title(id).t} marked as seen.`, () => place(id, 'seen')),
    tonight: id => change(`Enjoy ${title(id).t}. That’s tonight on your streak.`, () => place(id, 'seen', { d: night() })),
    drop: id => change(`${title(id).t} removed.`, () => place(id, '')),
  };

  /* ---------- taste: what your swipes say about you ---------- */
  const tags = t => [...t.v.map(v => 'v:' + v), ...t.g.map(g => 'g:' + g), ...(t.slow ? ['slow'] : [])];
  const taste = () => {
    const w = {};
    const add = (id, n) => { const t = title(id); if (t) for (const tag of tags(t)) w[tag] = (w[tag] || 0) + n; };
    state.want.forEach(id => add(id, 1));
    state.no.forEach(id => add(id, -1));
    for (const [id, s] of Object.entries(state.seen)) add(id, s.r === 1 ? 1.5 : s.r === -1 ? -1.5 : 0.4);
    return w;
  };
  const score = (t, w) => { const ts = tags(t); return ts.reduce((n, tag) => n + (w[tag] || 0), 0) / Math.sqrt(ts.length) - TITLES.indexOf(t) * 0.03; };
  const ranked = () => { const w = taste(); return TITLES.filter(t => !status(t.id)).sort((a, b) => score(b, w) - score(a, w)); };
  const liked = () => [...state.want, ...Object.keys(state.seen).filter(id => state.seen[id].r === 1)];
  const because = t => {
    const mine = tags(t);
    let best = null, most = 1;
    for (const id of liked()) { const o = title(id), n = tags(o).filter(x => mine.includes(x)).length; if (n > most) { most = n; best = o; } }
    return best ? `Because you picked ${best.t}` : t.v.map(v => VIBES[v])[0];
  };

  /* ---------- posters ---------- */
  // Real posters come straight from TMDB. Its terms don't allow data older than 6 months, so past that we use our own artwork.
  const fresh = kind => typeof TMDB === 'object' && Date.now() - Date.parse(TMDB[kind]?.fetched) < 180 * 864e5 ? TMDB[kind].posters : {};
  const real = { film: fresh('film'), tv: fresh('tv') };
  const net = navigator.connection, thrifty = Boolean(net && (net.saveData || /2g|3g/.test(net.effectiveType)));   // go easy on slow or metered connections
  const photo = (t, size) => {
    const path = t.p || (Object.hasOwn(real[t.k] || {}, t.id) && real[t.k][t.id]);
    if (!path) return '';
    const at = w => `https://image.tmdb.org/t/p/w${w}${esc(path)}`, big = size === 'big';
    return `<img src="${at(big ? 342 : 185)}" srcset="${(thrifty ? (big ? [342] : [92, 185]) : big ? [342, 500] : [92, 185, 342]).map(w => `${at(w)} ${w}w`).join(', ')}" sizes="${big ? '(max-width: 700px) 66vw, 400px' : size === 'small' ? '60px' : '(max-width: 700px) 32vw, 190px'}" alt="" crossorigin="anonymous"${big ? '' : ' loading="lazy"'}>`;
  };
  const PLAIN = ['#5b1f2a', '#1f3d4d', '#2c4636', '#6b4524', '#3a3450', '#3d4247'];
  const posterInner = (t, size) => {
    const caption = `<span class="cap"><b>${esc(t.t)}</b>${t.by ? `<small>${esc(t.by)}</small>` : ''}</span>`, drawn = POSTERS[t.id], real = photo(t, size);
    if (drawn) return { cls: real && 'photo', style: `--bg:${drawn.bg};--fg:${drawn.fg}`, glow: drawn.glow || drawn.bg, html: `<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${drawn.a}</svg>${caption}${real}` };
    const bg = PLAIN[[...t.id].reduce((n, c) => n + c.charCodeAt(0), 0) % PLAIN.length];
    return { cls: 'plain', style: `--bg:${bg};--fg:#f4efe6`, glow: bg, html: `<em aria-hidden="true">${esc([...t.t][0].toUpperCase())}</em>${caption}${t.img ? `<img src="${esc(t.img)}" alt="" loading="lazy">` : real}` };
  };
  const poster = (t, tag = 'button', size = '') => { const p = posterInner(t, size); return `<${tag} class="poster ${p.cls}" style="${p.style}" ${tag === 'button' ? `data-act="open" data-id="${esc(t.id)}" aria-label="${esc(t.t)}: details"` : 'aria-hidden="true"'}>${p.html}</${tag}>`; };
  const meta = t => [t.y, t.k === 'tv' ? (t.m ? `series, about ${t.m} min an episode` : 'series') : length(t.m) || 'film'].filter(Boolean).join(', ');

  /* ---------- the swipe deck ---------- */
  const deck = $('#deck');
  let queue = [], nowShown = '';
  const STAMP = { yes: 'Want to watch', no: 'Not for me', seen: 'Seen it' };
  const drawDeck = () => {
    queue = queue.filter(id => !status(id));
    for (const t of ranked()) { if (queue.length >= 3) break; if (!queue.includes(t.id)) queue.push(t.id); }
    // Keep cards that are already on the table, so the next one slides up instead of blinking.
    const cards = new Map([...deck.querySelectorAll('.poster:not(.gone)')].map(el => [el.dataset.card, el]));
    deck.querySelector('.empty')?.remove();
    for (const [id, el] of cards) if (!queue.includes(id)) el.remove();
    for (const id of [...queue].reverse()) {
      let el = cards.get(id);
      if (!el) { const box = document.createElement('div'); box.innerHTML = poster(title(id), 'div', 'big'); el = box.firstChild; el.dataset.card = id; }
      el.style.transform = '';
      if (deck.lastElementChild !== el) deck.append(el);
    }
    for (const el of deck.querySelectorAll('.gone')) deck.append(el);
    const t = title(queue[0]);
    for (const b of document.querySelectorAll('.calls button')) b.disabled = !t;
    if (!t) deck.insertAdjacentHTML('beforeend', '<div class="empty"><p>You’ve been through every title.</p><a class="btn" href="#tonight" data-act="goto-tonight">Pick tonight’s</a></div>');
    const now = t ? `<h2${t.t.length > 20 ? ' class="long"' : ''}>${esc(t.t)}</h2><p class="meta">${esc(meta(t))}</p><p class="line">${esc(t.line)}</p>` : '<h2>Nothing left to swipe</h2><p class="line">Search for more in Browse, or add a film of your own.</p>';
    if (nowShown !== now) $('#now').innerHTML = nowShown = now;
    // The room takes its light from the poster on show.
    $('#swipe').style.setProperty('--glow', t ? light.get(t.id) || posterInner(t).glow : '#3d4247');
  };
  // The average colour of a real poster, leaning towards its stronger colours.
  const light = new Map();
  deck.addEventListener('load', e => {
    const id = e.target.closest?.('.poster')?.dataset.card;
    if (!id || light.has(id)) return;
    try {
      const w = 16, h = 24, ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
      ctx.drawImage(e.target, 0, 0, w, h);
      const px = ctx.getImageData(0, 0, w, h).data, sum = [0, 0, 0];
      let all = 0;
      for (let i = 0; i < px.length; i += 4) { const c = [px[i], px[i + 1], px[i + 2]], k = 8 + Math.max(...c) - Math.min(...c); all += k; c.forEach((v, n) => { sum[n] += v * k; }); }
      light.set(id, `rgb(${sum.map(v => Math.round(v / all)).join(' ')})`);
      if (id === queue[0]) $('#swipe').style.setProperty('--glow', light.get(id));
    } catch { /* keep the colour of our own artwork */ }
  }, true);
  const stamp = (el, how, strength) => {
    let s = el.querySelector('.stamp');
    if (!s) { s = document.createElement('span'); s.className = 'stamp'; el.append(s); }
    s.textContent = STAMP[how]; s.style.opacity = strength;
  };
  const swipe = how => {
    const id = queue[0], el = deck.querySelector(`[data-card="${id}"]`);
    if (!id || !el) return;
    el.classList.remove('drag');
    el.classList.add('gone');
    stamp(el, how, 1);
    if (calm.matches) el.remove();
    else {
      el.getBoundingClientRect();
      el.style.transform = how === 'seen' ? 'translateY(-130%) rotate(4deg)' : `translate(${how === 'yes' ? 170 : -170}%, -12%) rotate(${how === 'yes' ? 24 : -24}deg)`;
      el.style.opacity = 0;
      setTimeout(() => el.remove(), 300);
    }
    ACTIONS[how === 'yes' ? 'want' : how](id);
  };
  let drag = null;
  const verdict = (x, y) => Math.abs(x) > 70 && Math.abs(x) > Math.abs(y) * 0.8 ? (x > 0 ? 'yes' : 'no') : y < -90 ? 'seen' : '';
  deck.addEventListener('pointerdown', e => {
    const el = e.target.closest('.poster');
    if (!el || el.dataset.card !== queue[0] || e.button) return;
    drag = { el, id: e.pointerId, x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
    el.classList.add('drag');
  });
  deck.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const x = e.clientX - drag.x, y = Math.min(20, e.clientY - drag.y), how = verdict(x * 2, y * 2);
    drag.el.style.transform = `translate(${x}px, ${y}px) rotate(${x / 14}deg)`;
    if (how) stamp(drag.el, how, Math.min(1, Math.max(Math.abs(x), -y) / 90)); else if (drag.el.querySelector('.stamp')) drag.el.querySelector('.stamp').style.opacity = 0;
  });
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { el, x, y } = drag, dx = e.clientX - x, dy = e.clientY - y, how = e.type === 'pointerup' ? verdict(dx, dy) : '', id = el.dataset.card;
    drag = null;
    el.classList.remove('drag');
    if (how) return swipe(how);
    el.style.transform = '';
    el.querySelector('.stamp')?.remove();
    if (e.type === 'pointerup' && Math.hypot(dx, dy) < 6) openTitle(id);
  };
  deck.addEventListener('pointerup', drop);
  deck.addEventListener('pointercancel', drop);
  deck.addEventListener('keydown', e => {
    const how = { ArrowLeft: 'no', ArrowRight: 'yes', ArrowUp: 'seen' }[e.key];
    if (how && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); swipe(how); }
    if (e.key === 'Enter' && e.target === deck && queue[0]) openTitle(queue[0]);
  });

  /* ---------- feed ---------- */
  const drawFeed = () => {
    const picks = ranked().filter(t => t.id !== queue[0]).slice(0, 6), known = liked().length;
    $('#feed-sub').textContent = !picks.length ? 'You’ve sorted every title we have. Search below for more.' : known ? `Based on ${known === 1 ? 'the one title' : `the ${known} titles`} you’ve picked so far. It gets better the more you swipe.` : 'A few favourites to begin with. Swipe a little and these become yours.';
    $('#feed-list').innerHTML = picks.map(t => `<div class="pick">${poster(t)}<p>${esc(t.t)}</p><p>${esc(because(t))}</p></div>`).join('');
  };

  /* ---------- browse and search ---------- */
  let vibe = '', showAll = false;
  const FIRST = 21;             // how many posters to show before "Show all"
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f’'·:.…]/g, '').toLowerCase();
  const FLAG = { want: 'On your list', seen: 'Seen' };
  const drawBrowse = () => {
    $('#vibes').innerHTML = Object.entries({ '': 'Any vibe', ...VIBES }).map(([k, v]) => `<button data-act="vibe" data-id="${k}" aria-pressed="${vibe === k}">${esc(v)}</button>`).join('');
    const q = plain($('#q').value.trim()), kind = $('#f-kind').value, time = Number($('#f-time').value) || Infinity, quick = $('#f-slow').checked;
    const hits = TITLES.filter(t => (!vibe || t.v.includes(vibe)) && (!kind || t.k === kind) && t.m <= time && !(quick && t.slow) && (!q || plain([t.t, t.by, ...t.g].join(' ')).includes(q)));
    $('#browse-count').textContent = hits.length ? plural(hits.length, 'title') : q ? 'Not in our collection. Try the results below, or add it yourself.' : 'Nothing fits all of that. Loosen a filter.';
    const whole = showAll || vibe || q || kind || quick || time < Infinity || hits.length <= FIRST;
    $('#browse-all').hidden = whole;
    $('#browse-all button').textContent = `Show all ${hits.length}`;
    $('#browse-list').innerHTML = (whole ? hits : hits.slice(0, FIRST)).map(t => `<div class="cell">${poster(t)}${FLAG[status(t.id)] ? `<span class="flag">${FLAG[status(t.id)]}</span>` : ''}</div>`).join('');
    drawMore();
  };
  const NONE = { state: '', ids: [] };
  let films = NONE, tv = NONE, timer = 0, request = null;
  const drawMore = () => {
    const raw = $('#q').value.trim(), box = $('#more'), kind = $('#f-kind').value;
    box.hidden = raw.length < 2;
    if (box.hidden) return;
    const group = (what, from, { state, ids }) => {
      const rows = ids.map(title).filter(Boolean).map(t => `<li>${poster(t, 'button', 'small')}<div><h3>${esc(t.t)}</h3><p>${esc(meta(t))}</p></div><div class="acts">${FLAG[status(t.id)] ? `<p>${FLAG[status(t.id)]}</p>` : `<button class="mini" data-act="want" data-id="${esc(t.id)}" aria-label="Add ${esc(t.t)} to your watchlist">Add</button>`}</div></li>`).join('');
      const note = { wait: 'Looking…', fail: `Couldn’t reach ${from}. Check your connection and try the search again.`, none: `No other ${what} called “${esc(raw)}”.` }[state] || '';
      return `<section><h3>More ${what} for “${esc(raw)}”, from ${from}</h3>${note ? `<p class="sub">${note}</p>` : ''}<ul class="rows">${rows}</ul></section>`;
    };
    box.innerHTML = (RELAY && kind !== 'tv' ? group('films', 'TMDB', films) : '') + (kind !== 'film' || !RELAY ? group('TV shows', 'TVmaze', tv) : '') + `<button class="btn alt" data-act="add-own">Add “${esc(raw.slice(0, 60))}” as a film</button>`;
  };
  const shorten = text => text.length > 260 ? text.slice(0, 260).replace(/\s+\S*$/, '').replace(/[,;:.–—-]+$/, '') + '…' : text;
  // TVmaze descriptions are HTML and can run long: keep the words, up to about 260 characters.
  const strip = html => {
    const text = new DOMParser().parseFromString((html || '').replace(/<(\/p|br)[^>]*>/gi, ' '), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
    return shorten(text);
  };
  const getJson = async (url, signal) => {
    const res = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };
  const inCollection = (kind, name, year, give) => TITLES.some(t => t.k === kind && plain(t.t) === plain(name) && Math.abs(Number(t.y.slice(0, 4)) - Number(year)) <= give);
  const findTv = async (q, signal) => (await getJson(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, signal)).map(r => r.show)
    .filter(s => s && s.name && !inCollection('tv', s.name, (s.premiered || '').slice(0, 4), 0)).slice(0, 8).map(s => {
      const from = (s.premiered || '').slice(0, 4), to = (s.ended || '').slice(0, 4);
      return cleanTitle('tv-' + s.id, { t: s.name, y: from ? (to === from ? from : `${from}–${to}`) : '', k: 'tv', m: s.averageRuntime || s.runtime, g: (s.genres || []).map(g => g.toLowerCase().replace('science-fiction', 'sci-fi')), line: strip(s.summary), img: s.image?.medium });
    });
  const asFilm = f => cleanTitle('m-' + f.id, { ...f, k: 'film', g: (f.g || []).map(g => g.toLowerCase().replace('science fiction', 'sci-fi')).filter(g => g !== 'tv movie'), line: shorten(f.line || ''), at: Date.now() });
  // TMDB sometimes goes by another country's release, so its year can be one out from ours.
  const findFilms = async (q, signal) => (await getJson(`${RELAY}/?q=${encodeURIComponent(q.toLowerCase())}`, signal)).films.filter(f => !inCollection('film', f.t, f.y, 1)).map(asFilm);
  const search = q => {
    request = new AbortController();
    const { signal } = request;
    const run = async (find, put) => {
      try {
        const ids = (await find(q, signal)).filter(Boolean).map(t => { found.set(t.id, t); return t.id; });
        if (!signal.aborted) put({ state: ids.length ? '' : 'none', ids });
      } catch { if (!signal.aborted) put({ state: 'fail', ids: [] }); }
      if (!signal.aborted) drawMore();
    };
    run(findTv, r => { tv = r; });
    if (RELAY) run(findFilms, r => { films = r; });
  };
  $('#q').addEventListener('input', () => {
    const q = $('#q').value.trim();
    clearTimeout(timer);
    request?.abort();
    films = tv = { state: 'wait', ids: [] };
    if (q.length > 1) timer = setTimeout(search, 400, q);
    drawBrowse();
  });
  if (RELAY) $('#q').placeholder = 'Any film or TV show';
  for (const id of ['#f-kind', '#f-time', '#f-slow']) $(id).addEventListener('change', drawBrowse);

  /* ---------- watchlist ---------- */
  const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const endsText = m => m ? `Start now, finish by ${clock(m)}` : '';
  const drawWant = () => {
    const list = state.want.map(title).filter(Boolean), film = list.filter(t => t.k === 'film').reduce((n, t) => n + t.m, 0);
    $('#nav-count').hidden = !list.length;
    $('#nav-count').textContent = list.length;
    $('#want-sub').textContent = list.length ? `${plural(list.length, 'title')}${film ? `, with ${length(film)} of film between them` : ''}.` : 'Nothing here yet. Swipe right on something, or add it from Browse.';
    $('#want-list').innerHTML = list.map(t => `<li>${poster(t, 'button', 'small')}<div><h3>${esc(t.t)}</h3><p>${esc(meta(t))}</p><p data-mins="${t.m}">${endsText(t.m)}</p></div><div class="acts"><button class="mini" data-act="tonight" data-id="${esc(t.id)}" aria-label="Watched ${esc(t.t)}">Watched</button><button class="icon" data-act="drop" data-id="${esc(t.id)}" aria-label="Remove ${esc(t.t)}">${CROSS}</button></div></li>`).join('');
  };

  /* ---------- tonight's ticket ---------- */
  let pick = null, vetoed = new Set(), rolling = 0;
  const both = f => f.want.filter(id => state.want.includes(id));
  const pool = () => {
    const from = $('#p-from').value, time = Number($('#p-time').value) || Infinity, f = state.friends.find(x => 'f:' + x.id === from);
    const ids = from === 'any' ? ranked().slice(0, 15).map(t => t.id) : f ? both(f) : state.want;
    return ids.map(title).filter(t => t && t.m <= time);
  };
  const drawFrom = () => {
    const sel = $('#p-from'), was = sel.value;
    sel.innerHTML = `<option value="mine">My watchlist (${state.want.length})</option>` + state.friends.map(f => `<option value="f:${f.id}">${esc(f.name)} and me (${both(f).length})</option>`).join('') + '<option value="any">Surprise me</option>';
    if ([...sel.options].some(o => o.value === was)) sel.value = was;
    if (!was && !state.want.length) sel.value = 'any';
  };
  const drawTicket = () => {
    const el = $('#ticket'), t = pick && title(pick);
    if (rolling) return;
    if (!t) {
      const n = pool().length;
      el.className = 'ticket blank';
      el.innerHTML = n ? `<div><h3>${n === 1 ? 'One title fits' : `${n} to choose from`}</h3><button class="btn" data-act="pick">Pick for us</button></div>` : `<div><h3>Nothing fits that</h3><p>${$('#p-from').value.startsWith('f:') ? 'You don’t have a match in that time yet.' : 'Add a few titles, or give yourself longer.'}</p><button class="btn" data-act="surprise">Surprise me instead</button></div>`;
      return;
    }
    el.className = 'ticket';
    el.innerHTML = `${poster(t)}<div class="stub"><h3>${esc(t.t)}</h3><dl><div><dt>Press play</dt><dd data-clock="0">${clock()}</dd></div>${t.m ? `<div><dt>${t.k === 'tv' ? 'One episode later' : 'Credits roll'}</dt><dd data-clock="${t.m}">${clock(t.m)}</dd></div>` : ''}</dl><div class="acts"><button class="btn" data-act="tonight" data-id="${esc(t.id)}">We’re watching it</button><button class="btn alt" data-act="veto">Not that one</button></div></div>`;
  };
  const choose = () => {
    let options = pool().filter(t => !vetoed.has(t.id));
    if (!options.length) { vetoed.clear(); options = pool().filter(t => t.id !== pick || pool().length === 1); }
    clearInterval(rolling); rolling = 0;
    if (!options.length) { pick = null; return drawTicket(); }
    const winner = options[Math.floor(Math.random() * options.length)].id;
    if (calm.matches || options.length === 1) { pick = winner; drawTicket(); return refocus('[data-act="veto"]'); }
    let n = 0;
    const spin = () => { const t = options[n % options.length]; $('#ticket').className = 'ticket roll'; $('#ticket').innerHTML = `${poster(t, 'div')}<div class="stub" aria-hidden="true"><h3>${esc(t.t)}</h3></div>`; };
    spin();
    rolling = setInterval(() => { if (++n < 11) return spin(); clearInterval(rolling); rolling = 0; pick = winner; drawTicket(); refocus('[data-act="veto"]'); }, 90);
  };
  const refocus = sel => { if (!document.activeElement || document.activeElement === document.body) $('#ticket').querySelector(sel)?.focus({ preventScroll: true }); };
  for (const id of ['#p-from', '#p-time']) $(id).addEventListener('change', () => { clearInterval(rolling); rolling = 0; pick = null; vetoed.clear(); drawTicket(); });

  // Fills in films that arrived in a friend's link, and asks again for details that are getting old.
  const refreshFilms = async () => {
    if (!RELAY) return;
    const homes = () => [state.extra, ...state.friends.map(f => f.extra), ...(incoming ? [incoming.extra] : [])];
    const old = [...new Set(homes().flatMap(x => Object.values(x)).filter(t => FILM_ID.test(t.id) && age(t) > 150).map(t => t.id.slice(2)))];
    for (let i = 0; i < old.length; i += 8) {
      try {
        for (const t of (await getJson(`${RELAY}/?ids=${old.slice(i, i + 8)}`)).films.map(asFilm)) if (t) for (const x of homes()) if (Object.hasOwn(x, t.id)) x[t.id] = t;
      } catch { break; }   // it will be asked again next time
    }
    if (!old.length) return;
    save(); render();
    if (incoming && $('#their-list')) $('#their-list').innerHTML = strips(incoming, 12);
  };

  /* ---------- friends: a list travels inside the link itself, after the #. Only the TMDB numbers of its films are looked up ---------- */
  const encode = obj => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const decode = text => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
  const myLoved = () => Object.keys(state.seen).filter(id => state.seen[id].r === 1);
  const shareLink = () => {
    const w = state.want.slice(0, 80), l = myLoved().slice(0, 40), x = {};
    for (const id of [...w, ...l]) if (!catalogue.has(id)) { const t = title(id); if (t) x[id] = { t: t.t, y: t.y, k: t.k, m: t.m }; }
    return `${location.origin}${location.pathname}#list=${encode({ i: state.me, n: state.name.trim(), w, l, x })}`;
  };
  const readLink = text => {
    const m = /#list=([\w-]{4,20000})/.exec(text);
    if (!m) return null;
    try { const o = decode(m[1]); return cleanFriend({ id: o.i, name: o.n, want: o.w, loved: o.l, extra: o.x }); } catch { return null; }
  };
  const strips = (f, limit = 99) => {
    const shared = both(f), theirs = [...new Set([...f.loved, ...f.want])].filter(id => !status(id));
    const row = ids => `<div class="strip">${ids.slice(0, limit).map(id => poster(title(id))).join('')}</div>`;
    return (shared.length ? `<h4>You both want ${shared.length === 1 ? 'this' : 'these'}</h4>${row(shared)}` : '<h4>No matches yet</h4><p>Add something from their list below and you’ll have one.</p>') + (theirs.length ? `<h4>On ${esc(f.name)}’s list, new to you</h4>${row(theirs)}` : '');
  };
  const drawFriends = () => {
    const l = myLoved().length;
    $('#share-sum').textContent = state.want.length || l ? `They’ll see the ${plural(state.want.length, 'title')} on your watchlist${l ? ` and the ${l} you loved` : ''}.` : 'Your list is empty. Swipe right on a few titles first.';
    document.querySelector('[data-act="share"]').disabled = !state.want.length && !l;
    if (document.activeElement !== $('#name')) $('#name').value = state.name;
    $('#friend-list').innerHTML = state.friends.map(f => `<article class="mate"><header><h3>${esc(f.name)}</h3><span><button class="link" data-act="pick-with" data-id="${f.id}">Pick one for both of us</button> &nbsp; <button class="link" data-act="unfriend" data-id="${f.id}">Remove</button></span></header>${strips(f)}</article>`).join('');
  };
  $('#name').addEventListener('input', () => { state.name = $('#name').value.slice(0, 30); save(); });
  $('#paste').addEventListener('keydown', e => { if (e.key === 'Enter') openLink($('#paste').value); });
  const openLink = text => {
    const f = readLink(text);
    $('#paste-msg').textContent = f ? 'Or just open their link on this device.' : 'That doesn’t look like a complete WhatFlix link. Ask them to share it again.';
    if (!f) return false;
    if (f.id === state.me) { $('#paste-msg').textContent = 'That’s your own list. Send it to a friend.'; toast('That’s your own link. Send it to a friend.'); return true; }
    $('#paste').value = '';
    incoming = f;
    const old = state.friends.some(x => x.id === f.id);
    showSheet(`<div class="sheet wide"><h2 id="sheet-title">${esc(f.name)} sent you their list</h2><p class="facts">${plural(f.want.length, 'title')} they want to watch${f.loved.length ? `, ${f.loved.length} they loved` : ''}.</p><div id="their-list">${strips(f, 12)}</div><div class="acts"><button class="btn" data-act="befriend">${old ? `Update ${esc(f.name)}’s list` : `Save ${esc(f.name)}`}</button><button class="btn alt" data-act="close">Not now</button></div></div>`);
    refreshFilms();
    return true;
  };
  const share = async () => {
    const url = shareLink();
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'WhatFlix', text: 'Here’s my WhatFlix list. What do we both want to watch?', url }); return; } catch (err) { if (err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toast('Link copied. Send it to a friend.'); }
    catch { showSheet(`<div class="sheet wide"><h2 id="sheet-title">Copy this link</h2><label class="field" style="margin-top:16px"><span>Your list</span><input id="link-out" readonly value="${esc(url)}"></label></div>`); $('#link-out').select(); }
  };

  /* ---------- profile ---------- */
  const drawProfile = () => {
    const seen = Object.entries(state.seen).filter(([id]) => title(id)), days = new Set(seen.map(([, s]) => s.d).filter(Boolean));
    let streak = 0;
    for (let i = days.has(night()) ? 0 : 1; days.has(night(i)); i++) streak++;
    const hours = Math.round(seen.reduce((n, [id]) => n + (title(id).k === 'film' ? title(id).m : 0), 0) / 60);
    $('#stats').innerHTML = [[streak, streak === 1 ? 'night on your watch streak' : 'nights in a row'], [seen.length, seen.length === 1 ? 'title seen' : 'titles seen'], [hours, hours === 1 ? 'hour of film' : 'hours of film'], [state.friends.length, state.friends.length === 1 ? 'friend’s list saved' : 'friends’ lists saved']].map(([n, l]) => `<div><strong>${n}</strong><span>${l}</span></div>`).join('');
    const w = Object.entries(taste()).map(([k, n]) => [k === 'slow' ? 'Slow burners' : k.startsWith('v:') ? VIBES[k.slice(2)] : k[2].toUpperCase() + k.slice(3), n]);
    const up = w.filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6), down = w.filter(x => x[1] < 0).sort((a, b) => a[1] - b[1]).slice(0, 6);
    const top = Math.max(1, ...up.concat(down).map(x => Math.abs(x[1])));
    const bars = list => `<ul>${list.map(([l, n]) => `<li><span>${esc(l)}</span><i style="width:${Math.max(4, Math.abs(n) / top * 100).toFixed(0)}%"></i></li>`).join('')}</ul>`;
    $('#taste').innerHTML = up.length + down.length ? `<div><h3>More of this</h3>${up.length ? bars(up) : '<p>Nothing yet.</p>'}</div><div class="down"><h3>Less of this</h3>${down.length ? bars(down) : '<p>Nothing yet.</p>'}</div>` : '<p>Swipe a few titles and your taste shows up here.</p>';
    seen.sort((a, b) => (b[1].d || '').localeCompare(a[1].d || ''));
    $('#seen-box').innerHTML = seen.length ? `<h3>What you’ve seen</h3><ul class="rows">${seen.map(([id, s]) => { const t = title(id); return `<li>${poster(t, 'button', 'small')}<div><h3>${esc(t.t)}</h3><p>${s.d ? 'Watched ' + new Date(s.d + 'T12:00').toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) : esc(meta(t))}</p></div><div class="acts"><button class="mini" data-act="rate" data-r="1" data-id="${esc(id)}" aria-pressed="${s.r === 1}" aria-label="Loved ${esc(t.t)}">Loved it</button><button class="mini" data-act="rate" data-r="-1" data-id="${esc(id)}" aria-pressed="${s.r === -1}" aria-label="Did not like ${esc(t.t)}">Not for me</button></div></li>`; }).join('')}</ul>` : '';
  };

  /* ---------- the sheet and the toast ---------- */
  const sheet = $('#sheet');
  let opener = null;
  const showSheet = html => { if (!sheet.open) opener = document.activeElement; sheet.innerHTML = `<button class="icon close" data-act="close" aria-label="Close">${CROSS}</button>${html}`; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; };
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener('close', () => { incoming = null; if (opener?.isConnected) opener.focus({ preventScroll: true }); });
  const openTitle = id => {
    const t = title(id), s = status(id);
    if (!t) return;
    const where = `https://www.google.com/search?q=${encodeURIComponent(`where to watch ${t.t} ${t.y.slice(0, 4)}`)}`;
    showSheet(`<div class="sheet">${poster(t, 'div', 'big')}<div><h2 id="sheet-title">${esc(t.t)}</h2><p class="meta">${esc(meta(t))}</p>${t.line ? `<p class="line">${esc(t.line)}</p>` : ''}<p class="facts">${[t.by && `By ${esc(t.by)}.`, t.g.length && esc(t.g.join(', ').replace(/^./, c => c.toUpperCase())) + '.', t.v.length && esc(t.v.map((v, i) => i ? VIBES[v][0].toLowerCase() + VIBES[v].slice(1) : VIBES[v]).join(', ')) + '.', t.slow && 'A slow burner.', t.m && endsText(t.m) + '.'].filter(Boolean).join('<br>')}</p><div class="acts">${s === 'want' ? `<button class="btn" data-act="tonight" data-id="${esc(id)}">Watched it</button><button class="btn alt" data-act="drop" data-id="${esc(id)}">Take off my list</button>` : `<button class="btn" data-act="want" data-id="${esc(id)}">${s === 'seen' ? 'Watch it again' : 'Add to my list'}</button>${s === 'seen' ? '' : `<button class="btn alt" data-act="seen" data-id="${esc(id)}">Seen it</button>`}`}<a class="btn alt" href="${esc(where)}" target="_blank" rel="noopener noreferrer">Where to watch</a></div></div></div>`);
  };
  let toastTimer = 0, onUndo = null;
  const toast = (text, action, fn) => {
    const el = $('#toast');
    onUndo = fn || null;
    el.innerHTML = `<span>${esc(text)}</span>${action ? `<button data-act="undo">${esc(action)}</button>` : '<span></span>'}`;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 7000);
  };

  /* ---------- clicks ---------- */
  const goTo = id => { const el = $(id); el.scrollIntoView({ block: 'start' }); };
  const DO = {
    yes: () => swipe('yes'),
    open: id => openTitle(id),
    vibe: id => { vibe = id; drawBrowse(); $(`#vibes [data-id="${id}"]`).focus({ preventScroll: true }); },
    all: () => { showAll = true; drawBrowse(); $('#browse-list').children[FIRST].firstChild.focus({ preventScroll: true }); },
    pick: choose, veto: () => { if (pick) vetoed.add(pick); choose(); },
    surprise: () => { $('#p-from').value = 'any'; $('#p-time').value = ''; choose(); },
    'goto-tonight': () => goTo('#h-tonight'),
    'pick-with': id => { $('#p-from').value = 'f:' + id; pick = null; vetoed.clear(); drawTicket(); goTo('#h-tonight'); },
    share, paste: () => openLink($('#paste').value),
    close: () => sheet.close(),
    undo: () => { $('#toast').hidden = true; onUndo?.(); onUndo = null; },
    befriend: () => { const f = incoming; sheet.close(); change(`${f.name}’s list is saved.`, () => { state.friends = [f, ...state.friends.filter(x => x.id !== f.id)]; }); goTo('#friend-list'); },
    unfriend: id => change('List removed.', () => { state.friends = state.friends.filter(f => f.id !== id); }),
    'add-own': () => { const name = $('#q').value.trim().slice(0, 90); if (!name) return; const id = 'x-' + randomId(); found.set(id, cleanTitle(id, { t: name, k: 'film' })); ACTIONS.want(id); },
    reset: () => { if (confirm('Clear your watchlist, seen titles, taste and saved friends from this browser?')) change('All clear.', () => { state = { ...blank(), me: state.me }; queue = []; pick = null; }); },
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const { act, id } = b.dataset;
    if (b.closest('.calls')) return swipe(act);
    if (act === 'goto-tonight') e.preventDefault();
    if (act === 'rate') { const r = Number(b.dataset.r); return change('', () => { state.seen[id].r = state.seen[id].r === r ? 0 : r; }); }
    if (ACTIONS[act]) { if (sheet.open) sheet.close(); if (id === pick) pick = null; return ACTIONS[act](id); }
    DO[act]?.(id);
  });

  // A picture that won't load gives way to WhatFlix's own poster underneath it.
  document.addEventListener('error', e => { const img = e.target; if (img.matches?.('.poster img')) { img.parentElement.classList.remove('photo'); img.remove(); } }, true);

  /* ---------- drawing ---------- */
  function render() {
    // Redrawing replaces the button that was just pressed, so put the keyboard back where it was.
    const a = document.activeElement, home = a?.closest?.('section[id]'), key = a?.dataset?.act && !a.closest('.calls') ? `[data-act="${a.dataset.act}"][data-id="${CSS.escape(a.dataset.id || '')}"]${a.dataset.r ? `[data-r="${a.dataset.r}"]` : ''}` : '';
    if (pick && status(pick) === 'seen') pick = null;
    drawDeck(); drawFeed(); drawBrowse(); drawWant(); drawFrom(); drawTicket(); drawFriends(); drawProfile();
    if (key && home && !a.isConnected) (home.querySelector(key) || home.querySelector('button, select, input'))?.focus({ preventScroll: true });
  }
  render();
  setInterval(() => {
    for (const el of document.querySelectorAll('[data-mins]')) el.textContent = endsText(Number(el.dataset.mins));
    for (const el of document.querySelectorAll('[data-clock]')) el.textContent = clock(Number(el.dataset.clock));
  }, 20000);
  const bar = $('.bar'), topBar = () => bar.classList.toggle('solid', scrollY > 40);
  addEventListener('scroll', topBar, { passive: true });
  topBar();
  addEventListener('storage', e => { if (e.key === KEY) { state = load(); render(); } });
  const fromHash = () => { if (!location.hash.startsWith('#list=')) return; const link = location.hash; history.replaceState(null, '', location.pathname + location.search); if (!openLink(link)) toast('That link looks incomplete. Ask your friend to share it again.'); };
  addEventListener('hashchange', fromHash);
  fromHash();
  if (!incoming) refreshFilms();
}
