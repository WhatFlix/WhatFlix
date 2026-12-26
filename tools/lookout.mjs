// Checks that the public sites still work, once a day (.github/workflows/keep-going.yml).
// If something is wrong it opens one issue here, which GitHub emails to @WhatFlix, and closes it again once everything is fine.
//   node tools/lookout.mjs    just look and print, no issue (LOOKOUT_REPORT=1 turns the issue on)
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const HOME = 'https://whatflix.github.io', SITE = HOME + '/WhatFlix/';
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const relay = read('script.js').match(/RELAY = '(https:[^']+)'/)?.[1];
const pause = Number(process.env.LOOKOUT_PAUSE ?? 45) * 1000;   // between tries, so a short hiccup isn't reported
const { env } = process;

const open = async (url, headers) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res;
};
const page = async (url, words) => { if (!(await (await open(url)).text()).includes(words)) throw new Error('opened, but isn’t the right page'); };

const CHECKS = [
  ['WhatFlix', 'Look at the Actions and Settings → Pages tabs of the WhatFlix repository.', async () => {
    const html = await (await open(SITE)).text(), files = [...html.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css|svg|png|woff2|webmanifest)(?:\?v=[\w-]+)?)"/g)].map(m => m[1]);
    if (files.length < 6) throw new Error('opened, but isn’t the right page');
    for (const f of new Set(files)) await open(SITE + f).catch(err => { throw new Error(`${f} ${err.message}`); });
  }],
  ['WhatFlix posters', 'Open Actions → Keep going → Run workflow to try again. After 180 days without a refresh the site shows its own artwork.', async () => {
    const live = runInNewContext(await (await open(`${SITE}tmdb.js?t=${Date.now()}`)).text() + ';TMDB');
    if (!live.film) throw new Error('are an old copy that can’t refresh itself');
    const days = Math.floor((Date.now() - Date.parse(live.film.fetched)) / 864e5);
    if (!(days < 45)) throw new Error(`were last refreshed ${days} days ago`);
    const [first] = Object.values(live.film.posters);
    await open('https://image.tmdb.org/t/p/w92' + first);
  }],
  ['WhatFlix film search', `Open ${relay} in a browser: it says what is wrong. It runs on Cloudflare.`, async () => {
    const { films } = await (await open(`${relay}/?q=paddington+2`, { Origin: HOME })).json();
    if (!films?.some(f => f.id === 346648)) throw new Error('didn’t find a film it should know');
  }],
  ['WhatFlix TV search', 'It uses TVmaze, a free outside service, so it usually comes back by itself.', async () => {
    if (!(await (await open('https://api.tvmaze.com/search/shows?q=fleabag')).json()).some(r => r.show.name === 'Fleabag')) throw new Error('didn’t find a show it should know');
  }],
  ['The Golden Apple', 'Look at Settings → Pages in The-Golden-Apple repository.', () => page(HOME + '/The-Golden-Apple/', 'Golden Apple')],
  ['Groat Pocket', 'Look at Settings → Pages in the hum repository.', () => page(HOME + '/hum/', 'Groat')],
];

const wrong = (await Promise.all(CHECKS.map(async ([name, help, look]) => {
  for (let go = 1; ; go++) {
    try { await look(); console.log(`fine   ${name}`); return; }
    catch (err) {
      const why = err.name === 'TimeoutError' ? 'took too long to answer' : err.cause ? 'couldn’t be reached' : err.message;
      if (go === 3) { console.log(`WRONG  ${name}: ${why}`); return `- **${name}** ${why}. ${help}`; }
      await new Promise(r => setTimeout(r, pause));
    }
  }
}))).filter(Boolean);

if (!env.LOOKOUT_REPORT) process.exit(wrong.length ? 1 : 0);

const LABEL = 'lookout', api = async (path, method = 'GET', body) => {
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/${path}`, {
    method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} to ${method} ${path}`);
  return res.json();
};
const [issue] = await api(`issues?labels=${LABEL}&state=open&per_page=1`);
if (wrong.length && !issue) {
  await api('issues', 'POST', { title: 'Something needs a look', labels: [LABEL], body: `@WhatFlix, today’s check found:\n\n${wrong.join('\n')}\n\nIt looks again every day, and closes this by itself once everything works.` });
  console.log('Opened an issue.');
} else if (!wrong.length && issue) {
  await api(`issues/${issue.number}/comments`, 'POST', { body: 'Everything works again.' });
  await api(`issues/${issue.number}`, 'PATCH', { state: 'closed' });
  console.log('Closed the issue: everything works again.');
}
