// Counts the code in your repos with the GitHub API and draws assets/languages.svg.
// Without LANG_TOKEN it sees public repos only. With it, private repos count too.
// Repo names are never printed, because Action logs in a public repo are public.
import { mkdir, writeFile } from 'node:fs/promises';

const user = process.env.GITHUB_REPOSITORY_OWNER;
const token = process.env.LANG_TOKEN || process.env.GITHUB_TOKEN;
const seesPrivate = Boolean(process.env.LANG_TOKEN);
const MAX_ROWS = 7;
const CELLS = 36;

async function api(path) {
  const res = await fetch('https://api.github.com' + path, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'languages-card',
      ...(token && { authorization: `Bearer ${token}` }),
    },
  });
  if (!res.ok) throw new Error(`GitHub API answered ${res.status}. Is LANG_TOKEN expired?`);
  return res.json();
}

async function listRepos() {
  const base = seesPrivate ? '/user/repos?affiliation=owner' : `/users/${user}/repos?type=owner`;
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await api(`${base}&per_page=100&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  // Skip forks (not your code) and the profile repo (it only holds this card).
  return repos.filter((r) => !r.fork && r.name.toLowerCase() !== user.toLowerCase());
}

const bytes = {};
let counted = 0;
for (const repo of await listRepos()) {
  const langs = Object.entries(await api(`/repos/${repo.full_name}/languages`));
  if (langs.length) counted++;
  for (const [name, n] of langs) bytes[name] = (bytes[name] || 0) + n;
}

const total = Object.values(bytes).reduce((a, b) => a + b, 0);
let rows = Object.entries(bytes).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
if (rows.length > MAX_ROWS) {
  const rest = rows.slice(MAX_ROWS - 1).reduce((a, r) => a + r[1], 0);
  rows = [...rows.slice(0, MAX_ROWS - 1), ['Other', rest]];
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const text = (x, y, s, fill, size, extra = '') =>
  `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" ${extra}>${esc(s)}</text>`;
const percent = (n) => {
  const p = (n / total) * 100;
  return p < 0.1 ? '<0.1%' : `${p.toFixed(1)}%`;
};

const top = 122;
const step = 38;
const height = top + Math.max(rows.length, 1) * step + 34;
let body = '';
rows.forEach(([name, n], i) => {
  const y = top + i * step;
  const lit = Math.max(1, Math.round((n / total) * CELLS));
  const first = i === 0;
  body += text(172, y + 15, name, first ? '#d9ffe6' : '#7fae90', 19, `text-anchor="end"${first ? ' font-weight="700"' : ''}`);
  for (let c = 0; c < CELLS; c++) {
    const cell = `x="${190 + c * 16}" y="${y}" width="13" height="18" rx="2.5"`;
    body += `<rect ${cell} fill="#0b1f13"/>`;
    if (c < lit) {
      const delay = (0.5 + i * 0.15 + c * 0.03).toFixed(2);
      body += `<rect ${cell} class="c" style="animation-delay:${delay}s" fill="${first ? '#00ff66' : '#0a9a47'}"/>`;
    }
  }
  body += text(868, y + 15, percent(n), first ? '#d9ffe6' : '#7fae90', 19, `text-anchor="end"${first ? ' font-weight="700"' : ''}`);
});
if (!rows.length) body = text(450, top + 15, 'No code found yet', '#7fae90', 19, 'text-anchor="middle"');

const label = rows.map(([name, n]) => `${name} ${percent(n)}`).join(', ');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}" role="img"><title>Most used languages: ${esc(label)}</title><style>text{font-family:Consolas,'Cascadia Code','SF Mono',Menlo,'DejaVu Sans Mono',monospace;white-space:pre}.c{animation:c .3s both}@keyframes c{from{opacity:0;fill:#d9ffe6}}.p{animation:p 2s ease-in-out infinite}@keyframes p{50%{opacity:.25}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style><rect x="1" y="1" width="898" height="${height - 2}" rx="10" fill="#020603" stroke="#0b4d25" stroke-width="2"/><path d="M1 42h898" stroke="#0b4d25"/>${text(450, 28, user, '#00b34a', 15, 'text-anchor="middle"')}<circle class="p" cx="812" cy="23" r="5" fill="#00ff66"/>${text(826, 28, 'AUTO', '#00b34a', 15)}${text(32, 86, `root@${user}:~# `, '#00b34a', 20)}${text(32 + (9 + user.length) * 11.2, 86, './most-used-languages', '#d9ffe6', 20)}${body}${text(868, height - 16, `by code size, ${counted} ${counted === 1 ? 'repo' : 'repos'}`, '#7fae90', 14, 'text-anchor="end"')}</svg>\n`;

await mkdir('assets', { recursive: true });
await writeFile('assets/languages.svg', svg);
console.log(`Drew ${rows.length} languages.`);
