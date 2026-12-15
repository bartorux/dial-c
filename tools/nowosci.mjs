// Pobiera z kanalu RSS Fuji X Weekly tytuly, daty i linki do wpisow z recepturami.
// Celowo nie zapisuje ustawien ani zdjec: naleza do autora strony.
import { readFile, writeFile } from 'node:fs/promises';
const OUT = new URL('../dane/nowosci.js', import.meta.url);
const src = process.argv[2];
let xml;
if (src) xml = await readFile(src, 'utf8');
else {
  const r = await fetch('https://fujixweekly.com/feed/', { headers: { 'user-agent': 'dial-c-news (tytuly i linki, raz dziennie)' } });
  if (!r.ok) throw new Error('RSS: HTTP ' + r.status);
  xml = await r.text();
}
const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const text = (s) => s.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ent[n]).trim();
const tag = (item, t) => { const m = item.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? text(m[1]) : ''; };
const wpisy = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, i]) => ({ tytul: tag(i, 'title'), link: tag(i, 'link'), data: new Date(tag(i, 'pubDate')) }))
  .filter((x) => /recipe/i.test(x.tytul) && x.link.startsWith('https://fujixweekly.com/') && !isNaN(x.data))
  .map((x) => ({ tytul: x.tytul.replace(/\s+[–—-]\s+(an?\s+)?/i, ', ').replace(/\s*film simulation recipe\s*$/i, '').slice(0, 120), link: x.link, data: x.data.toISOString().slice(0, 10) }));
if (!wpisy.length) { console.log('Brak nowych receptur w kanale, zostawiam poprzednia liste.'); process.exit(0); }
await writeFile(OUT, 'window.NOWOSCI = ' + JSON.stringify({ pobrano: new Date().toISOString().slice(0, 10), wpisy }) + ';\n');
console.log('Zapisano wpisow: ' + wpisy.length);
