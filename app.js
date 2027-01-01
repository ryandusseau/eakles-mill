'use strict';
const L = window.LEDGER, $ = id => document.getElementById(id), main = $('main');
const BOOKS = { emmd01: { name: 'The day book, 1856 to 1859', images: 284 }, emmd02: { name: 'The mill sale book, 1877 to 1882', images: 250 } };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const doubt = s => String(s ?? '').replace(/\[\?\]/g, '(?)');
const clean = s => String(s ?? '').replace(/\[\?\]/g, '').replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim();
const slug = s => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- numbers and dates ----------
const FR = { 0.125: '⅛', 0.25: '¼', 0.375: '⅜', 0.5: '½', 0.625: '⅝', 0.75: '¾', 0.875: '⅞' };
function frac(n) {
  if (Math.abs(n - Math.round(n)) < 1e-6) n = Math.round(n);
  const w = Math.floor(n + 1e-9), r = n - w;
  if (r < 1e-6) return w.toLocaleString('en-US');
  const f = FR[Math.round(r * 1000) / 1000];
  return f ? (w ? w.toLocaleString('en-US') : '') + f : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
function money(c) {
  if (Math.abs(c - Math.round(c)) < 1e-6) c = Math.round(c);
  if (c < 100) return frac(c) + '¢';
  const d = Math.floor(c / 100), r = c - d * 100, w = Math.floor(r + 1e-9);
  const f = FR[Math.round((r - w) * 1000) / 1000];
  if (r - w > 1e-6 && !f) return '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return '$' + d.toLocaleString('en-US') + '.' + String(w).padStart(2, '0') + (f || '');
}
const monthName = m => m ? MONTHS[+m.slice(5) - 1] + ' ' + m.slice(0, 4) : '';
function hasWrittenDay(e, page) {
  const base = e.month || page.month;
  if (!base || e.day === '' || e.day == null) return false;
  return /\d/.test(String(e.day));
}
function entryDate(e, page) {
  const base = e.month || page.month;
  if (!base || e.day === '' || e.day == null) return null;
  let y = +base.slice(0, 4), m = +base.slice(5), d;
  const named = /^([A-Z][a-z]{2})[a-z]* (\d+)/.exec(e.day);
  if (named) { // a December page can run on into January of the next year
    const from = m; m = MONTHS.findIndex(x => x.startsWith(named[1])) + 1; d = +named[2];
    if (from === 12 && m === 1) y++; else if (from === 1 && m === 12) y--;
  }
  else { const n = /\d+/.exec(e.day); if (!n) return null; d = +n[0]; }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}
const longDate = d => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;

// ---------- build the index ----------
const pages = [], entries = [], byId = {}, people = {};
const alias = {};
L.people.forEach(p => [p.name, ...p.names].forEach(n => alias[p.book + '|' + clean(n)] = p));
L.images.forEach(im => im.pages.forEach(pg => {
  const page = { ...pg, key: `${im.image}-${pg.side}`, image: im.image, book: im.book, list: [] };
  pages.push(page);
  im.entries.filter(e => e.id[0] === pg.side).forEach(e => {
    const x = { ...e, key: `${im.image}-${e.id}`, page, date: entryDate(e, pg), items: [].concat(e.items || []), lines: [].concat(e.lines || []), flags: [].concat(e.flags || []) };
    x.checks = check(x); x.amount = amountOf(x);
    x.badDate = !x.date && hasWrittenDay(e, pg);
    page.list.push(x); entries.push(x); byId[x.key] = x;
    const raw = clean(e.person);
    if (!raw || raw.endsWith('Con—')) return;
    const info = alias[im.book + '|' + raw], name = info ? info.name : raw, id = (im.book === 'emmd01' ? '1-' : '2-') + slug(name);
    const p = people[id] ||= { id, name, info, book: im.book, list: [], spell: new Set(), acct: new Set() };
    p.list.push(x); x.pid = id;
    if (!/^\[.*\]$/.test(e.person)) p.spell.add(doubt(e.person));
    if (clean(e.acct)) p.acct.add(clean(e.acct));
  });
}));
const findsFor = key => L.finds.filter(f => f.entries.includes(key));
for (const p of Object.values(people)) {
  const counts = new Map();
  for (const e of p.list) {
    const s = doubt(e.person);
    if (!s || /[?]/.test(s) || /^\[.*\]$/.test(String(e.person || ''))) continue;
    counts.set(s, (counts.get(s) || 0) + 1);
  }
  if (/[?]/.test(p.name) && counts.size) {
    p.name = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  }
}

function check(e) {
  const out = [], add = (label, calc, wrote) => {
    const gap = Math.abs(calc - wrote);
    out.push({ kind: gap < 0.01 ? 'ok' : gap < 1 ? 'round' : 'off', text: gap < 0.01 ? `${label} comes to ${money(calc)}, just as he wrote.` : gap < 1 ? `${label} comes to ${money(calc)}. He wrote ${money(wrote)}, less than a cent away.` : `${label} comes to ${money(calc)}. The book says ${money(wrote)}.` });
  };
  e.items.forEach(i => {
    if (i.qty != null && i.price != null && i.amount != null) {
      const per = i.unit === 'each' || i.unit === 'piece' || i.unit === 'ft' ? null : i.price;
      add(per == null ? `${frac(i.qty)} at the written rate` : `${frac(i.qty)} at ${money(i.price)}`, i.qty * i.price, i.amount);
    }
  });
  if (e.total != null && e.items.some(i => i.amount != null)) add('Adding the lines up', e.items.reduce((s, i) => s + (i.amount || 0), 0), e.total);
  const t = e.wheat_total;
  if (t) {
    const grains = [...new Set(e.items.filter(i => i.bu != null || i.lb != null).map(i => String(i.goods || '').replace(/,.*$/, '')))];
    const grainName = grains.length === 1 ? grains[0] : 'grain';
    const grainKnown = grains.length > 0 && grains.every(g => /^(wheat|rye|corn|grain, not named|rye wheat)$/.test(g) || /wheat/.test(g));
    const lb = e.items.reduce((s, i) => s + (i.bu || 0) * 60 + (i.lb || 0), 0), wrote = t.bu * 60 + t.lb;
    if (grainKnown && e.items.length > 1) out.push(lb === wrote ? { kind: 'ok', text: `The loads add up to ${t.bu} bushels ${t.lb} pounds, just as he wrote.` } : { kind: 'off', text: `The loads add up to ${Math.floor(lb / 60)} bushels ${lb % 60} pounds. The book says ${t.bu} bushels ${t.lb} pounds.` });
    if (t.price && grainKnown) add(`That ${grainName} at ${money(t.price)} a bushel`, lb / 60 * t.price, t.amount);
  }
  return out;
}
function amountOf(e) {
  if (e.total != null) return e.total;
  if (e.wheat_total && e.wheat_total.amount) return e.wheat_total.amount;
  const a = e.items.filter(i => i.amount != null);
  return a.length ? a.reduce((s, i) => s + i.amount, 0) : null;
}

// ---------- shared bits ----------
// Extend the glossary without changing the original ledger data.
const addedGlossary = window.GLOSSARY_NOTES || { terms: [], aliases: {}, notes: [] };
L.glossary = L.glossary.map(g => ({ ...g, match: [...new Set([...g.match, ...(addedGlossary.aliases[g.word] || [])])], type: g.type || (addedGlossary.types && addedGlossary.types[g.word]) || 'Other' }));
L.glossary.push(...addedGlossary.terms.map(g => ({ ...g, match: [...g.match], type: g.type || 'Other' })));
const DEFINITION_TYPES = ['Goods and crops', 'Measures and money', 'Tools and equipment', 'Work and trades', 'Places', 'Other'];
const glossaryByWord = new Map(L.glossary.map(g => [g.word, g]));
const movedNotes = new Map();
for (const n of addedGlossary.notes) {
  const g = glossaryByWord.get(n.word);
  if (!g) continue;
  movedNotes.set(n.note, n);
  (g.notes ||= []).push(n.note);
}
const wordList = L.glossary.filter(g => g.meaning && String(g.meaning).trim()).flatMap(g => g.match.filter(Boolean).map(m => [m, g])).sort((a, b) => b[0].length - a[0].length);
const wordIndex = new Map();
for (const w of wordList) if (!wordIndex.has(w[0].toLowerCase())) wordIndex.set(w[0].toLowerCase(), w[1]);
const regexText = s => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
const wordRe = new RegExp('(' + [...wordIndex.keys()].map(m =>
  (/^\w/.test(m) ? '\\b' : '') + regexText(m) + (/\w$/.test(m) ? '\\b' : '')
).join('|') + ')', 'gi');
function wordAt(m) { return wordIndex.get(m.toLowerCase()); }
function glossaryNotes(g) {
  const notes = (g.notes || []).filter(n => n !== g.meaning);
  return notes.length ? '<details class="glossary-notes"><summary>Notes from the ledger</summary>' + notes.map(n => '<p>' + esc(doubt(n)) + '</p>').join('') + '</details>' : '';
}
function entryNotes(e) {
  if (!e._notes) {
    const linked = new Set();
    for (const m of doubt(e.plain).matchAll(wordRe)) {
      const g = wordAt(m[0]);
      if (g) linked.add(g.word);
    }
    const personMatch = clean(e.person) ? findEntryName(e, doubt(e.plain)) : null;
    if (personMatch) {
      linked.clear();
      const text = doubt(e.plain);
      for (const part of [text.slice(0, personMatch.start), text.slice(personMatch.end)]) {
        for (const m of part.matchAll(wordRe)) {
          const g = wordAt(m[0]);
          if (g) linked.add(g.word);
        }
      }
    }
    e._notes = e.flags.flatMap(f => {
      const n = movedNotes.get(f);
      // Keep the original note if this entry has no inline term that can open its definition.
      if (!n || !linked.has(n.word)) return [f];
      return n.rest ? [n.rest] : [];
    });
  }
  return e._notes;
}
function withWords(text, seen) {
  let out = '', at = 0;
  text.replace(wordRe, (m, _g, i) => {
    const g = wordAt(m);
    if (!g) return m;
    if (seen.has(g.word)) return m;
    seen.add(g.word);
    out += esc(text.slice(at, i)) + `<button class="w" data-word="${esc(g.word)}">${esc(m)}</button>`;
    at = i + m.length; return m;
  });
  return out + esc(text.slice(at));
}
function showName(e) {
  const p = e.person || '';
  if (/^\[.*\]$/.test(p)) return esc(clean(p)) + ' <span class="soft">(same account)</span>';
  return esc(doubt(p)) || '<span class="soft">Note</span>';
}
// These scans are one cover or one loose sheet, split into left and right halves.
const WHOLE_IMAGES = new Set(['emmd01_001', 'emmd01_280', 'emmd01_281', 'emmd01_282', 'emmd01_284', 'emmd02_001', 'emmd02_252']);
const isWholeImage = image => WHOLE_IMAGES.has(image);
const PAGE_LABELS = {
  'emmd01_001-L': 'Cover', 'emmd01_001-R': 'Cover',
  'emmd01_002-L': 'Endpaper', 'emmd01_002-R': 'Endpaper',
  'emmd01_003-L': 'Inside notes', 'emmd01_003-R': 'Inside notes',
  'emmd01_004-L': 'Unnumbered',
  'emmd01_027-L': 'Page 46 (?)',
  'emmd01_277-L': 'Unnumbered', 'emmd01_277-R': 'Blank',
  'emmd01_278-L': 'Blank', 'emmd01_278-R': 'Blank',
  'emmd01_279-L': 'Blank', 'emmd01_279-R': 'Unnumbered',
  'emmd01_280-L': 'Loose sheet', 'emmd01_280-R': 'Loose sheet',
  'emmd01_281-L': 'Loose note', 'emmd01_281-R': 'Loose note',
  'emmd01_282-L': 'Loose note', 'emmd01_282-R': 'Loose note',
  'emmd01_283-L': 'Endpaper', 'emmd01_283-R': 'Endpaper',
  'emmd01_284-L': 'Back cover', 'emmd01_284-R': 'Back cover',
  'emmd02_001-L': 'Cover', 'emmd02_001-R': 'Cover',
  'emmd02_002-L': 'Inside cover', 'emmd02_002-R': 'Flyleaf',
  'emmd02_003-L': 'Flyleaf', 'emmd02_003-R': 'Blank leaf',
  'emmd02_004-L': 'Unnumbered', 'emmd02_004-R': 'Unnumbered', 'emmd02_005-L': 'Unnumbered',
  'emmd02_251-L': 'Back leaf', 'emmd02_251-R': 'Inside cover',
  'emmd02_252-L': 'Back cover', 'emmd02_252-R': 'Back cover'
};
function folioOf(p) {
  if (!p) return null;
  if (p.key === 'emmd01_027-L') return 46;
  const m = /^(\d+)/.exec(String(p.written_page || ''));
  return m ? +m[1] : null;
}
function pageLabel(p) {
  if (!p) return '';
  if (p.written_page) return 'Page ' + p.written_page.replace(/\s*\(printed\)/, '').replace('[?]', '(?)');
  return PAGE_LABELS[p.key] || 'Unnumbered';
}
function bookLeaves(book) {
  const ps = pages.filter(p => p.book === book);
  const out = [];
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], next = ps[i + 1];
    if (isWholeImage(p.image) && p.side === 'L' && next && next.image === p.image && next.side === 'R') {
      out.push({ ...p, whole: true, keys: [p.key, next.key] });
      i++;
    } else out.push(p);
  }
  return out;
}
function lastFolio(book) {
  return pages.filter(p => p.book === book).reduce((n, p) => Math.max(n, folioOf(p) || 0), 0);
}
const where = e => `<a href="#/page/${e.page.key}/${e.id}">${esc(e.date ? longDate(e.date) : pageLabel(e.page))}</a>`;
const crop = e => {
  const [w, h] = L.dims[e.page.image], y = e.box[1], b = Math.min(e.box[3], h - y);
  return `<div class="crop" style="aspect-ratio:${w}/${b}"><img src="img/${e.page.key}.jpg" alt="Handwritten ledger entry" style="transform:translateY(-${(y / h * 100).toFixed(3)}%)"></div>`;
};
const sourceLinks = g => [g.source, g.source2].filter(Boolean).map((s, i) => ` <a href="${esc(s)}">Source${g.source2 ? ' ' + (i + 1) : ''}</a>`).join('');
// Dr and Cr at the end of an original line can be tapped. Before a name, Dr means doctor, so only the end of a line counts.
const ownLine = l => esc(doubt(l)).replace(/\b(Dr|Cr)$/, '<button class="w" data-word="$1">$1</button>');
function openCard(html) { $('cardBody').innerHTML = html; $('card').showModal(); }
$('cardClose').onclick = () => $('card').close();
$('card').onclick = ev => { if (ev.target === $('card')) $('card').close(); };
document.addEventListener('click', ev => {
  const w = ev.target.closest('[data-word]'), p = ev.target.closest('[data-person]');
  if (w) { const g = L.glossary.find(x => x.word === w.dataset.word); openCard(`<h2 id="cardTitle" style="margin-top:0">${esc(g.word)}</h2><p>${esc(g.meaning)}</p>`); }
  if (p) openCard(personCard(people[p.dataset.person], true));
  if (ev.target.closest('#card a[href^="#"]')) $('card').close();
});

// ---------- people ----------
function goodsSummary(list, test) {
  const m = new Map();
  list.filter(test).forEach(e => e.items.forEach(i => { const g = doubt(i.goods); m.set(g, (m.get(g) || 0) + 1); }));
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([g, n]) => esc(g) + (n > 1 ? ` (${n} times)` : '')).join(', ');
}
function personCard(p, short) {
  const i = p.info, d = p.list.filter(e => e.date).map(e => e.date).sort((a, b) => a - b);
  const other = people[(p.book === 'emmd01' ? '2-' : '1-') + p.id.slice(2)];
  const charged = goodsSummary(p.list, e => e.side.startsWith('Dr')), credited = goodsSummary(p.list, e => e.side.startsWith('Cr'));
  return `<h${short ? 2 : 1} id="cardTitle" style="margin-top:0">${esc(p.name)}</h${short ? 2 : 1}>
${i ? `<p>${esc(i.role)}.</p><p class="soft">${esc(i.sure)}. ${esc(i.why)}${i.source ? ` <a href="${esc(i.source)}">Source</a>` : ''}</p>` : '<p class="soft">Nothing more is known yet than the entries show.</p>'}
<p>${p.list.length} ${p.list.length === 1 ? 'entry' : 'entries'}${d.length ? `, ${d[0] - d[d.length - 1] ? longDate(d[0]) + ' to ' + longDate(d[d.length - 1]) : longDate(d[0])}` : ''}.${p.acct.size ? ` Account ${[...p.acct].map(esc).join(', ')}.` : ''}</p>
${p.spell.size > 1 || (p.spell.size && ![...p.spell].includes(p.name)) ? `<p>Written as ${[...p.spell].map(esc).join('; ')}.</p>` : ''}
${charged ? `<p>Charged for: ${charged}.</p>` : ''}${credited ? `<p>Credited for: ${credited}.</p>` : ''}
${other ? `<p>The <a href="#/person/${other.id}">same name</a> is in the other book, about 20 years apart. It may be the same person or a relative.</p>` : ''}
${short ? `<p><a href="#/person/${p.id}">See every entry</a></p>` : ''}`;
}
function viewPeople() {
  const row = p => `<li data-n="${esc((p.name + ' ' + [...p.spell].join(' ')).toLowerCase())}"><a href="#/person/${p.id}">${esc(p.name)}</a> <span class="soft">${p.list.length}</span></li>`;
  const sort = b => Object.values(people).filter(p => p.book === b).sort((a, c) => a.name.split(' ').pop().localeCompare(c.name.split(' ').pop()) || a.name.localeCompare(c.name));
  main.innerHTML = `<div class="people-page"><h1>People</h1><p class="people-intro">Everyone named at the head of an entry, by surname, with the number of entries. Different people sometimes shared a name, so entries grouped under one name may belong to more than one person.</p>
<div class="people-search"><label for="q">Find a name</label><input type="search" id="q" placeholder="Search people by name" autocomplete="off"></div>
${Object.keys(BOOKS).map(b => `<h2>${BOOKS[b].name}</h2><ul class="names">${sort(b).map(row).join('')}</ul>`).join('')}</div>`;
  $('q').oninput = ev => main.querySelectorAll('.names li').forEach(li => li.hidden = !li.dataset.n.includes(ev.target.value.toLowerCase().trim()));
}
function viewPerson(id) {
  const p = people[id]; if (!p) return viewMissing();
  main.innerHTML = `${personCard(p)}<h2>Entries</h2>${p.list.map(e => `<div class="find">${where(e)} <span class="soft">${e.amount != null ? money(e.amount) : ''}</span><p>${esc(e.plain)}</p></div>`).join('')}`;
}

// ---------- reading view ----------
function more(e) {
  const f = findsFor(e.key);
  return `<p class="own">${e.lines.map(ownLine).join('\n')}</p>
${e.checks.map(c => `<p>${esc(c.text)}</p>`).join('')}
${entryNotes(e).length ? `<ul class="soft">${entryNotes(e).map(x => `<li>${esc(doubt(x))}</li>`).join('')}</ul>` : ''}
${f.map(x => `<p>Curious find: <a href="#/finds/${L.finds.indexOf(x) + 1}">${esc(x.title)}</a></p>`).join('')}`;
}

// ---------- lists ----------
function viewPages(book, page) {
  if (book) return viewBookPages(book, page);
  const emmd01Pages = lastFolio('emmd01');
  const emmd02Pages = lastFolio('emmd02');
  main.innerHTML = `<h1>Books</h1>
<div class="book-selector">
<a class="book-item" href="#/book/emmd01">
<img src="img/emmd01_cover_small.jpg" alt="Cover of ${BOOKS.emmd01.name}">
<div>
<h2>${BOOKS.emmd01.name}</h2>
<p class="book-page-count">${emmd01Pages} numbered pages</p>
<p>Click cover to view</p>
</div>
</a>
<a class="book-item" href="#/book/emmd02">
<img src="img/emmd02_cover_small.jpg" alt="Cover of ${BOOKS.emmd02.name}">
<div>
<h2>${BOOKS.emmd02.name}</h2>
<p class="book-page-count">${emmd02Pages} numbered pages</p>
<p>Click cover to view</p>
</div>
</a>
</div>
${readingGuide()}`;
}
function pageCrop(key, y, h, alt) {
  const image = key.replace(/-[LR]$/, '');
  const [w, full] = L.dims[image];
  const top = Math.max(0, Math.min(y, full - 1));
  const height = Math.min(h, full - top);
  return `<figure class="reading-figure"><div class="crop" style="aspect-ratio:${w}/${height}"><img src="img/${key}.jpg" alt="${esc(alt)}" style="transform:translateY(-${(top / full * 100).toFixed(3)}%)"></div><figcaption>${esc(alt)}</figcaption></figure>`;
}
function readingGuide() {
  const ex = byId['emmd01_017-R11'];
  return ex ? `<section class="reading-guide" id="how-to-read" aria-labelledby="how-to-read-title"><h2 id="how-to-read-title">How to read an entry</h2><p>Nearly every entry has Dr or Cr after the name. <b>Dr means debtor, not doctor:</b> the person owes the mill, and the next line starts with "To". <b>Cr means creditor:</b> the mill owes them, or they paid something off, and the next line starts with "By".</p>
<p>This entry seems to use Dr both ways. It reads "Dr Robert Kenedy Dr". The first probably means doctor, the second debtor.</p>${crop(ex)}<p class="refs"><a href="#/page/${ex.page.key}/${ex.id}">See it on the page</a></p>
<h3>How a page is laid out</h3>
<p>The two books are not laid out the same way.</p>
<h3>The day book, 1856 to 1859</h3>
<p>A page usually begins with <b>Ld</b>, then the place and the date, and a page number in the corner. Ld is probably short for Laus Deo, Latin for "praise God," an old heading in merchants' books.</p>
<p>On the left of most entries there is a double stroke, like two slanted lines. This most likely marks that the entry was posted: copied from this day book into the customer's account in the ledger.</p>
<p>Beside each entry are two numbers, one above the other. The upper number is the day of the month, matching the date at the top of the page. The lower number is most likely the ledger page, called a folio, where that person's account was kept. It is the number shown as an account on a person's page. The same person can have a new lower number later in the book, which fits a new ledger page.</p>
<p>The amount is written at the right. Dollars and cents sit side by side, as in 56 00 for $56.00. A ditto mark, like a small quotation mark, means the same as the line or the day above. A line drawn through an entry means it was crossed out.</p>
${pageCrop('emmd01_006-L', 80, 1500, 'Day book: Ld and the date at the top, double strokes and stacked numbers on the left, amounts on the right.')}
<p class="refs"><a href="#/page/emmd01_006-L">See a day-book page</a></p>
<h3>The mill sale book, 1877 to 1882</h3>
<p>This later book has printed page numbers. The day is usually written once, as a single number, and the entries under it often use ditto marks instead of writing the day again. There is usually no lower page number beside the entry.</p>
<p>The marks on the left look more like a hash or a cross than the double strokes in the day book. Amounts sit in ruled columns for dollars and cents. Some entries are crossed out, sometimes with the left-hand mark crossed as well.</p>
${pageCrop('emmd02_006-L', 40, 1450, 'Mill sale book: a printed page number, hash marks on the left, a single day number, and ruled money columns.')}
<p class="refs"><a href="#/page/emmd02_006-L">See a mill sale book page</a></p></section>` : '';
}
function viewBookPages(book, page) {
  if (!BOOKS[book]) return viewMissing();
  page = Math.max(1, parseInt(page, 10) || 1);
  const ps = bookLeaves(book);
  const scanned = new Set(pages.filter(p => p.book === book).map(p => p.image)).size;
  const totalEntries = pages.filter(p => p.book === book).reduce((s, p) => s + p.list.length, 0);
  const totalPages = ps.length;
  const pagesToShow = ps.slice((page - 1) * 50, page * 50);
  const start = (page - 1) * 50 + 1;
  const end = Math.min(page * 50, totalPages);
  main.innerHTML = `<h1>${BOOKS[book].name}</h1>
<p class="soft">${scanned} scans read. Total entries: ${totalEntries}.</p>
<div class="book-nav">
<button data-page="1" onclick="location.hash='#/pages'">Back to books</button>
<span>Pages ${start} to ${end} of ${totalPages}</span>
${page > 1 ? `<button data-page="${page - 1}" onclick="location.hash='#/pages/${book}/${page - 1}'">Previous</button>` : ''}
${end < totalPages ? `<button data-page="${page + 1}" onclick="location.hash='#/pages/${book}/${page + 1}'">Next</button>` : ''}
</div>
<ul class="pages">${pagesToShow.map(p => `<li><a href="#/page/${p.key}">${p.whole ? `<span class="thumb joined"><span style="background-image:url(img/${p.keys[0]}.jpg)"></span><span style="background-image:url(img/${p.keys[1]}.jpg)"></span></span>` : `<span class="thumb" style="background-image:url(img/${p.key}.jpg)"></span>`}<span>${esc(pageLabel(p))}</span><span class="soft">${esc(monthName(p.month)) || 'Undated notes'}</span></a></li>`).join('')}</ul>`;
}
const findHtml = f => `<div class="find"><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p>${f.guess ? `<p class="soft">${esc(f.guess)}</p>` : ''}<p class="refs">${f.entries.filter(k => byId[k]).map(k => `<a href="#/page/${byId[k].page.key}/${byId[k].id}">${esc((clean(byId[k].person) || 'Note') + (byId[k].date ? ', ' + longDate(byId[k].date) : ''))}</a>`).join('')}</p></div>`;
const findsIndex = L.finds.map((f, index) => {
  const entries = f.entries.filter(k => byId[k]).map(k => byId[k]);
  const books = [...new Set(entries.map(e => e.page.book))];
  return { f, index, id: String(index + 1), entries, books,
    search: [f.title, f.text, f.guess || '', f.group, ...books.map(b => BOOKS[b] ? BOOKS[b].name : b),
      ...entries.map(e => (e.person || '') + ' ' + (e.date ? longDate(e.date) : ''))].join(' ').toLowerCase() };
});
const findGroups = [...new Set(L.finds.map(f => f.group))];
const orderedFinds = findGroups.flatMap(g => findsIndex.filter(x => x.f.group === g));
let findsState = { query: '', book: 'all', group: 'all', page: 1 };
let returnToFind = null;

function filteredFinds() {
  const parts = findsState.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return orderedFinds.filter(x =>
    (findsState.book === 'all' || x.books.includes(findsState.book)) &&
    (findsState.group === 'all' || x.f.group === findsState.group) &&
    parts.every(p => x.search.includes(p)));
}
function findEntryLink(e, prefix = '') {
  return '<a href="#/page/' + esc(e.page.key) + '/' + esc(e.id) + '">' + esc(prefix + (clean(e.person) || 'Note') + (e.date ? ', ' + longDate(e.date) : '')) + '</a>';
}
function findMeta(x) {
  return '<div class="find-meta"><span class="find-theme">' + esc(x.f.group) + '</span><span>' + esc(x.books.map(b => BOOKS[b] ? BOOKS[b].name : b).join(' · ')) + '</span></div>';
}
function findExcerpt(text) {
  const s = String(text || '');
  if (s.length <= 190) return s;
  const cut = s.slice(0, 190), space = cut.lastIndexOf(' ');
  return cut.slice(0, space > 120 ? space : 190).replace(/[\s,;:]+$/, '') + '…';
}

function viewFinds(id) {
  if (id) return viewFind(id);
  main.innerHTML = '<div class="finds-page"><h1>Curious finds</h1>' +
    '<p class="finds-intro">Things that made us stop and look twice. A sum that seems wrong could be a slip, a discount, or our own misreading, so each one links to the page.</p>' +
    '<div class="finds-controls" role="group" aria-label="Filter curious finds">' +
    '<div class="finds-search"><label for="findsSearch">Search curious finds</label><input type="search" id="findsSearch" placeholder="Search finds, people, or themes" autocomplete="off" aria-controls="findsGrid"></div>' +
    '<div class="finds-filter-row"><div class="finds-field"><label for="findsBook">Book</label><select id="findsBook"><option value="all">All books</option>' +
    Object.keys(BOOKS).map(b => '<option value="' + esc(b) + '">' + esc(BOOKS[b].name) + '</option>').join('') +
    '</select></div><div class="finds-field"><label for="findsGroup">Theme</label><select id="findsGroup"><option value="all">All</option>' +
    findGroups.map((g, i) => '<option value="' + i + '">' + esc(g) + ' (' + L.finds.filter(f => f.group === g).length + ')</option>').join('') +
    '</select></div><button type="button" class="finds-button" id="findsReset">Reset filters</button></div></div>' +
    '<p class="finds-status" id="findsStatus" role="status" aria-live="polite"></p>' +
    '<div class="finds-grid" id="findsGrid"></div><div id="findsPagination"></div></div>';

  const size = 12;
  const search = $('findsSearch'), book = $('findsBook'), group = $('findsGroup');
  search.value = findsState.query;
  book.value = findsState.book;
  group.value = findsState.group === 'all' ? 'all' : String(findGroups.indexOf(findsState.group));

  function reset() {
    findsState = { query: '', book: 'all', group: 'all', page: 1 };
    search.value = ''; book.value = 'all'; group.value = 'all';
    render(); search.focus({ preventScroll: true });
  }
  function goPage(n) {
    findsState.page = n; render();
    const status = $('findsStatus'); status.tabIndex = -1; status.focus({ preventScroll: true });
    status.scrollIntoView({ block: 'start' });
  }
  function render() {
    const matches = filteredFinds();
    const total = Math.max(1, Math.ceil(matches.length / size));
    findsState.page = Math.min(Math.max(1, findsState.page), total);
    const start = (findsState.page - 1) * size, shown = matches.slice(start, start + size);
    $('findsStatus').textContent = matches.length
      ? 'Showing ' + (start + 1) + '–' + (start + shown.length) + ' of ' + matches.length + ' ' + (matches.length === 1 ? 'find' : 'finds')
      : 'No matching finds';
    $('findsReset').disabled = !findsState.query && findsState.book === 'all' && findsState.group === 'all';
    $('findsGrid').innerHTML = shown.length ? shown.map(x =>
      '<article class="find-card" id="find-' + x.id + '">' + findMeta(x) +
      '<h2><a href="#/finds/' + x.id + '">' + esc(x.f.title) + '</a></h2>' +
      '<p class="find-excerpt">' + esc(findExcerpt(x.f.text)) + '</p>' +
      '<div class="find-actions"><a class="find-read" href="#/finds/' + x.id + '" aria-label="Read find: ' + esc(x.f.title) + '">Read find</a>' +
      (x.entries.length ? findEntryLink(x.entries[0], 'View entry: ') : '') +
      '</div></article>').join('')
      : '<div class="finds-empty"><h2>No curious finds match your search</h2><p>Try another word or change the filters.</p><button type="button" class="finds-button" data-finds-reset>Reset filters</button></div>';
    $('findsPagination').innerHTML = total > 1
      ? '<nav class="finds-pagination" aria-label="Curious finds pages"><button type="button" class="finds-button" data-find-page="' + (findsState.page - 1) + '"' + (findsState.page === 1 ? ' disabled' : '') + '>Previous</button>' +
        '<label for="findsPage">Page <select id="findsPage">' + Array.from({ length: total }, (_, i) => '<option value="' + (i + 1) + '"' + (i + 1 === findsState.page ? ' selected' : '') + '>' + (i + 1) + '</option>').join('') + '</select> of ' + total + '</label>' +
        '<button type="button" class="finds-button" data-find-page="' + (findsState.page + 1) + '"' + (findsState.page === total ? ' disabled' : '') + '>Next</button></nav>'
      : '';
    if ($('findsPage')) $('findsPage').onchange = ev => goPage(+ev.target.value);
  }
  search.oninput = () => { findsState.query = search.value; findsState.page = 1; render(); };
  book.onchange = () => { findsState.book = book.value; findsState.page = 1; render(); };
  group.onchange = () => { findsState.group = group.value === 'all' ? 'all' : findGroups[+group.value]; findsState.page = 1; render(); };
  $('findsReset').onclick = reset;
  main.querySelector('.finds-page').onclick = ev => {
    const b = ev.target.closest('button');
    if (b && !b.disabled) {
      if (b.dataset.findPage) goPage(+b.dataset.findPage);
      else if (b.hasAttribute('data-finds-reset')) reset();
      return;
    }
    const a = ev.target.closest('.find-card a');
    if (a) returnToFind = a.closest('.find-card').id.slice(5);
  };
  render();
  if (returnToFind) {
    const card = $('find-' + returnToFind);
    returnToFind = null;
    if (card) requestAnimationFrame(() => { if (card.isConnected) card.scrollIntoView({ block: 'center' }); });
  }
}

function viewFind(id) {
  let value = id;
  try { value = decodeURIComponent(id); } catch (_) {}
  value = value.replace(/^find-/, '');
  const x = /^\d+$/.test(value)
    ? findsIndex[Number(value) - 1]
    : findsIndex.find(item => slug(item.f.title) === slug(value));
  if (!x) return viewMissing();
  const filtered = filteredFinds();
  const sequence = filtered.includes(x) ? filtered : orderedFinds;
  const i = sequence.indexOf(x), prev = sequence[i - 1], next = sequence[i + 1];
  if (filtered.includes(x)) findsState.page = Math.floor(filtered.indexOf(x) / 12) + 1;
  returnToFind = x.id;
  main.innerHTML = '<div class="finds-page"><nav class="find-back" aria-label="Curious finds"><a href="#/finds">← Back to Curious finds</a></nav>' +
    '<article class="find-detail" id="find-' + x.id + '">' + findMeta(x) + '<h1>' + esc(x.f.title) + '</h1>' +
    '<p class="find-text">' + esc(x.f.text) + '</p>' +
    (x.f.guess ? '<p class="find-note">' + esc(x.f.guess) + '</p>' : '') +
    (x.entries.length ? '<section class="find-entries"><h2>' + (x.entries.length === 1 ? 'View the entry' : 'View the entries') + '</h2><ul>' +
      x.entries.map(e => '<li>' + findEntryLink(e) + (e.plain ? '<p>' + esc(e.plain) + '</p>' : '') + '</li>').join('') + '</ul></section>' : '') +
    '</article><nav class="find-neighbors" aria-label="More curious finds">' +
    (prev ? '<a href="#/finds/' + prev.id + '"><span>← Previous find</span>' + esc(prev.f.title) + '</a>' : '<span></span>') +
    (next ? '<a class="find-next" href="#/finds/' + next.id + '"><span>Next find →</span>' + esc(next.f.title) + '</a>' : '<span></span>') +
    '</nav></div>';
}

function definitionType(g) {
  return DEFINITION_TYPES.includes(g.type) ? g.type : 'Other';
}
function definitionSearchText(g) {
  return [g.word, g.meaning, g.type, ...(g.match || []), g.status, ...(g.notes || [])].join(' ').toLowerCase();
}
function definitionRow(g) {
  return `<tr role="row" class="definition-row" data-type="${esc(definitionType(g))}" data-search="${esc(definitionSearchText(g))}" hidden><th scope="row" role="rowheader">${esc(g.word)}</th><td role="cell">${esc(g.meaning)}</td><td role="cell" class="definition-details"><span class="definition-mobile-label">Notes and sources</span><span class="soft">${esc(g.status)}.${sourceLinks(g)}</span>${glossaryNotes(g)}</td></tr>`;
}
function definitionGroupId(type) {
  return 'definitions-group-' + slug(type);
}
const DEFINITION_TYPE_BY_SLUG = Object.fromEntries(DEFINITION_TYPES.map(type => [slug(type), type]));
let definitionsState = { query: '' };
function definitionTypeFromHash(part) {
  if (!part || part === 'all') return 'all';
  return DEFINITION_TYPE_BY_SLUG[part] || 'all';
}
function definitionTypeHash(type) {
  return type === 'all' ? '#/definitions' : '#/definitions/' + slug(type);
}
function viewDefinitions(part) {
  const selectedType = definitionTypeFromHash(part);
  const grouped = DEFINITION_TYPES.map(type => ({ type, items: L.glossary.filter(g => definitionType(g) === type) })).filter(g => g.items.length);
  const body = grouped.map(group => {
    const id = definitionGroupId(group.type);
    return `<tr role="row" class="definition-group" id="${id}" data-type="${esc(group.type)}"><th scope="rowgroup" role="rowheader" colspan="3"><button type="button" class="definition-group-toggle" aria-expanded="false" aria-controls="${id}"><span class="definition-chevron" aria-hidden="true"></span><span class="definition-group-title">${esc(group.type)}</span><span class="definition-group-count">${group.items.length}</span></button></th></tr>${group.items.map(definitionRow).join('')}`;
  }).join('');
  const chips = [`<button type="button" class="definitions-chip" data-type="all" aria-pressed="${selectedType === 'all'}">All <span>${L.glossary.length}</span></button>`, ...grouped.map(group => `<button type="button" class="definitions-chip" data-type="${esc(group.type)}" aria-pressed="${selectedType === group.type}">${esc(group.type)} <span>${group.items.length}</span></button>`)].join('');
  main.innerHTML = `<h1>Definitions</h1><section class="definitions-list" aria-label="Definitions">
<div class="definitions-search"><label for="definitionsSearch">Search definitions</label><div class="definitions-search-row"><input type="search" id="definitionsSearch" placeholder="Search terms or definitions" autocomplete="off" aria-controls="definitionsTable"><span id="definitionsCount" class="soft" role="status" aria-live="polite"></span></div></div>
<div class="definitions-types" role="group" aria-label="Definition types">${chips}</div>
<table class="definitions-table definitions-collapsed" id="definitionsTable" role="table">
<thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Term</th><th scope="col" role="columnheader">Definition</th><th scope="col" role="columnheader">Notes and sources</th></tr></thead>
<tbody role="rowgroup">${body}</tbody>
</table><p id="definitionsEmpty" class="definitions-empty" hidden>No definitions match your search or type. Try another word or type.</p></section>`;
  setupDefinitionsSearch(selectedType);
}
function setupDefinitionsSearch(selectedType) {
  const input = $('definitionsSearch');
  const chips = [...document.querySelectorAll('.definitions-chip')];
  const rows = [...document.querySelectorAll('#definitionsTable tbody tr.definition-row')];
  const groups = [...document.querySelectorAll('#definitionsTable tbody tr.definition-group')];
  const expanded = new Set();
  let type = selectedType || 'all';
  let searching = false;
  input.value = definitionsState.query;
  if (type !== 'all' && !definitionsState.query) expanded.add(type);
  function apply() {
    const query = input.value.trim().toLowerCase();
    const parts = query.split(/\s+/).filter(Boolean);
    let count = 0, shown = 0, anyExpanded = false;
    const matchesByType = new Map();
    rows.forEach(row => {
      const match = (type === 'all' || row.dataset.type === type) && parts.every(p => row.dataset.search.includes(p));
      row.dataset.match = match ? '1' : '0';
      if (match) {
        count++;
        matchesByType.set(row.dataset.type, (matchesByType.get(row.dataset.type) || 0) + 1);
      }
    });
    if (query) {
      searching = true;
      expanded.clear();
      matchesByType.forEach((_, matchedType) => expanded.add(matchedType));
    } else if (searching) {
      searching = false;
      expanded.clear();
    }
    chips.forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.type === type)));
    groups.forEach(group => {
      const matches = matchesByType.get(group.dataset.type) || 0;
      const open = matches > 0 && expanded.has(group.dataset.type);
      group.hidden = matches === 0;
      const toggle = group.querySelector('.definition-group-toggle');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.querySelector('.definition-group-count').textContent = query || type !== 'all' ? matches : rows.filter(r => r.dataset.type === group.dataset.type).length;
      if (open) anyExpanded = true;
    });
    rows.forEach(row => {
      const show = row.dataset.match === '1' && expanded.has(row.dataset.type);
      row.hidden = !show;
      if (show) { row.classList.toggle('alt', shown % 2 === 1); shown++; }
      else row.classList.remove('alt');
    });
    $('definitionsTable').classList.toggle('definitions-collapsed', !anyExpanded);
    $('definitionsEmpty').hidden = count !== 0;
    $('definitionsTable').hidden = count === 0;
    const filtered = query || type !== 'all';
    $('definitionsCount').textContent = filtered
      ? count + ' of ' + rows.length + (rows.length === 1 ? ' definition' : ' definitions')
      : rows.length + ' definitions';
  }
  groups.forEach(group => {
    group.querySelector('.definition-group-toggle').addEventListener('click', () => {
      const type = group.dataset.type;
      if (expanded.has(type)) expanded.delete(type);
      else expanded.add(type);
      apply();
    });
  });
  input.addEventListener('input', () => {
    definitionsState.query = input.value;
    apply();
  });
  chips.forEach(chip => chip.addEventListener('click', () => {
    definitionsState.query = input.value;
    const next = definitionTypeHash(chip.dataset.type);
    if (location.hash !== next) location.hash = next;
    else {
      type = chip.dataset.type;
      if (type === 'all') expanded.clear();
      else { expanded.clear(); expanded.add(type); }
      apply();
    }
  }));
  apply();
}
let worldState = { query: '', year: 'all', sort: 'oldest', page: 1 };
let returnToWorld = null;

function worldDate(h) {
  return monthName(h.from) + (h.to !== h.from ? ' to ' + monthName(h.to) : '');
}
function worldSources(h) {
  return (h.sources || []).map((s, i, all) => '<a href="' + esc(s) + '">Source' + (all.length > 1 ? ' ' + (i + 1) : '') + '</a>').join('');
}
function filteredWorld() {
  const parts = worldState.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = L.history.map((h, i) => ({ h, i })).filter(({ h }) => {
    if (worldState.year !== 'all') {
      const y = Number(worldState.year);
      if (y < Number(h.from.slice(0, 4)) || y > Number(h.to.slice(0, 4))) return false;
    }
    const text = [h.title, worldDate(h), h.from, h.to, h.ledger, h.history, h.link].join(' ').toLowerCase();
    return parts.every(p => text.includes(p));
  });
  list.sort((a, b) => {
    const c = a.h.from.localeCompare(b.h.from);
    return (worldState.sort === 'newest' ? -c : c) || a.i - b.i;
  });
  return list;
}

function viewWorld(id) {
  if (id) return viewWorldDetail(id);
  const years = [...new Set(L.history.flatMap(h => {
    const out = [];
    for (let y = Number(h.from.slice(0, 4)); y <= Number(h.to.slice(0, 4)); y++) out.push(String(y));
    return out;
  }))].sort();
  main.innerHTML = '<div class="finds-page world-page"><h1>Meanwhile</h1>' +
    '<p class="finds-intro">What was happening beyond the mill. The ledger shows what was bought and sold, not why, so each note says how strong the link is.</p>' +
    '<div class="finds-controls" role="group" aria-label="Filter Meanwhile">' +
    '<div class="finds-search"><label for="worldSearch">Search Meanwhile</label><input type="search" id="worldSearch" placeholder="Search events, dates, or ledger notes" autocomplete="off" aria-controls="worldGrid"></div>' +
    '<div class="finds-filter-row"><div class="finds-field"><label for="worldYear">Year</label><select id="worldYear"><option value="all">All</option>' +
    years.map(y => '<option value="' + y + '">' + y + '</option>').join('') +
    '</select></div><div class="finds-field"><label for="worldSort">Sort by</label><select id="worldSort"><option value="oldest">Oldest first</option><option value="newest">Newest first</option></select></div>' +
    '<button type="button" class="finds-button" id="worldReset">Reset filters</button></div></div>' +
    '<p class="finds-status" id="worldStatus" role="status" aria-live="polite"></p>' +
    '<div class="finds-grid" id="worldGrid"></div><div id="worldPagination"></div></div>';

  const size = 12;
  const search = $('worldSearch'), year = $('worldYear'), sort = $('worldSort');
  search.value = worldState.query; year.value = worldState.year; sort.value = worldState.sort;

  function goPage(n) {
    worldState.page = n; render();
    const status = $('worldStatus'); status.tabIndex = -1; status.focus({ preventScroll: true });
    status.scrollIntoView({ block: 'start' });
  }
  function reset() {
    worldState = { query: '', year: 'all', sort: 'oldest', page: 1 };
    search.value = ''; year.value = 'all'; sort.value = 'oldest';
    render(); search.focus({ preventScroll: true });
  }
  function render() {
    const list = filteredWorld(), total = Math.max(1, Math.ceil(list.length / size));
    worldState.page = Math.min(Math.max(1, worldState.page), total);
    const shown = list.slice((worldState.page - 1) * size, worldState.page * size);
    $('worldStatus').textContent = list.length + ' of ' + L.history.length + ' ' + (L.history.length === 1 ? 'event' : 'events');
    if (total > 1) {
      const start = (worldState.page - 1) * size;
      $('worldStatus').textContent = 'Showing ' + (start + 1) + '–' + (start + shown.length) + ' of ' + list.length + ' events';
    }
    $('worldReset').disabled = !worldState.query && worldState.year === 'all' && worldState.sort === 'oldest';
    $('worldGrid').innerHTML = shown.length ? shown.map(({ h, i }) =>
      '<article class="find-card" id="world-' + (i + 1) + '"><div class="find-meta"><span class="find-theme">' + esc(worldDate(h)) + '</span></div>' +
      '<h2><a href="#/world/' + (i + 1) + '">' + esc(h.title) + '</a></h2>' +
      '<p class="find-excerpt"><strong>In the world:</strong> ' + esc(findExcerpt(h.history)) + '</p>' +
      '<div class="find-actions"><a class="find-read" href="#/world/' + (i + 1) + '" aria-label="Read more: ' + esc(h.title) + '">Read more</a>' +
      '<div class="refs">' + worldSources(h) + '</div></div></article>').join('')
      : '<div class="finds-empty"><h2>No events match your search</h2><p>Try another word or change the filters.</p><button type="button" class="finds-button" data-world-reset>Reset filters</button></div>';
    $('worldPagination').innerHTML = total > 1
      ? '<nav class="finds-pagination" aria-label="Meanwhile pages"><button type="button" class="finds-button" data-world-page="' + (worldState.page - 1) + '"' + (worldState.page === 1 ? ' disabled' : '') + '>Previous</button><span>Page ' + worldState.page + ' of ' + total + '</span><button type="button" class="finds-button" data-world-page="' + (worldState.page + 1) + '"' + (worldState.page === total ? ' disabled' : '') + '>Next</button></nav>'
      : '';
  }
  search.oninput = () => { worldState.query = search.value; worldState.page = 1; render(); };
  year.onchange = () => { worldState.year = year.value; worldState.page = 1; render(); };
  sort.onchange = () => { worldState.sort = sort.value; worldState.page = 1; render(); };
  $('worldReset').onclick = reset;
  main.querySelector('.world-page').onclick = ev => {
    const b = ev.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.worldPage) goPage(+b.dataset.worldPage);
    else if (b.hasAttribute('data-world-reset')) reset();
  };
  render();
  if (returnToWorld) {
    const card = $('world-' + returnToWorld);
    returnToWorld = null;
    if (card) requestAnimationFrame(() => { if (card.isConnected) card.scrollIntoView({ block: 'center' }); });
  }
}

function viewWorldDetail(id) {
  let value = id;
  try { value = decodeURIComponent(id); } catch (_) {}
  value = value.replace(/^world-/, '');
  const i = /^\d+$/.test(value) ? Number(value) - 1 : L.history.findIndex(h => slug(h.title) === slug(value));
  const h = L.history[i];
  if (!h) return viewMissing();
  const filtered = filteredWorld();
  const inFilter = filtered.some(x => x.i === i);
  const sequence = inFilter ? filtered : L.history.map((item, n) => ({ h: item, i: n }));
  const pos = sequence.findIndex(x => x.i === i), prev = sequence[pos - 1], next = sequence[pos + 1];
  if (inFilter) worldState.page = Math.floor(pos / 12) + 1;
  returnToWorld = String(i + 1);
  const ledgerPage = !h.timelineOnly ? pages.find(p => p.month && p.month >= h.from && p.month <= h.to) : null;
  main.innerHTML = '<div class="finds-page world-page"><nav class="find-back" aria-label="Meanwhile"><a href="#/world">← Back to Meanwhile</a></nav>' +
    '<article class="find-detail" id="world-' + (i + 1) + '"><div class="find-meta"><span class="find-theme">' + esc(worldDate(h)) + '</span></div>' +
    '<h1>' + esc(h.title) + '</h1>' +
    '<p class="find-text"><strong>In the ledger:</strong> ' + esc(h.ledger) + '</p>' +
    '<p class="find-text"><strong>In the world:</strong> ' + esc(h.history) + '</p>' +
    '<p class="find-note">' + esc(h.link) + ' <span class="world-sources">' + worldSources(h) + '</span></p>' +
    (ledgerPage ? '<section class="find-entries"><a href="#/page/' + esc(ledgerPage.key) + '">View the ledger: ' + esc(BOOKS[ledgerPage.book].name) + ', ' + esc(monthName(ledgerPage.month)) + '</a></section>' : '') +
    '</article><nav class="find-neighbors" aria-label="More events">' +
    (prev ? '<a href="#/world/' + (prev.i + 1) + '"><span>← Previous event</span>' + esc(prev.h.title) + '</a>' : '<span></span>') +
    (next ? '<a class="find-next" href="#/world/' + (next.i + 1) + '"><span>Next event →</span>' + esc(next.h.title) + '</a>' : '<span></span>') +
    '</nav></div>';
}

// ---------- totals ----------
const CASH = /^(cash|chopping|grinding|account settled|house rent|fencing|hewing|levy list|labor at|piling|account of|poles, entered|offals, overdrawn|(?:cow|colt) pasture|cartage|one-day|three-day|four-month|net proceeds|discount|flour delivered|corn delivered|flour, sold|digging|horse and cart|work|note|sixty|ninety|thirty|fifteen|ten-day|twenty-day|five-day|livery list|sight|draft|check|order|verbal|interest|rent|One Year rent|amount|balance|proceeds|subscription|merchandise|insurance|Baltimore|whitewashing|packing|making|hauling|half day|son|sawing|mowing|work at|James|John's work|corn meal, lent|fixing|cutting|cleaving|bag|sack|barrels returned|flour barrel returned|flour, net|lost time|quarrying|coopering|plowing|addition in price|bill at|six-month|collection fee|due bill|building|laying|painting|shoemaking|shoeing|rye, charge|flour, charge|flour, half barrels, charge|judgment|freight|overcharge|commission|wheat, returned|wheat, sold to the mill|medicine|wheat delivered in barrels|flour, exchanged|rye, sold|guano, charge|plaster, charge|butchering|estate share|leaving off|error in|overdraw|overpaid|deduction|loading|credited on|carrying|mason work|surveying|writing deed|deed ack|recording deeds|cleaning race|Sam's work|day's work|blacksmith|land$|rye, lent|oats, lent|flour, lent|flour made|corn, second credit|corn, charged back|corn, ground into|offals, sold|offals, charge|offals, moved|flour, already charged|flour, priced|rye, moved|offals, credit moved|offals, due|flour, due|flour returned|bills payable|store account|credit moved|flour drawn|Samuel's work|trimming|putting in cogs|allowance|flour on hand|flour reported|flour, credit moved|rye flour, delivered)/;
const isDr = e => e.side.startsWith('Dr') || (!e.side && clean(e.person) !== 'Benjamin Reeder' && e.lines.some(l => /^\s*(To|do)\b/.test(l)));
let tot = { book: 'all', by: 'all' };
function bucket(d) {
  if (tot.by === 'all' || tot.by === 'category') return ['0', 'All dated entries'];
  if (tot.by === 'month') { const m = d.toISOString().slice(0, 7); return [m, monthName(m)]; }
  const s = new Date(d - ((d.getUTCDay() + 6) % 7) * 864e5); return [s.toISOString().slice(0, 10), 'Week of ' + longDate(s)];
}
function tally(list, test) {
  const m = new Map();
  list.forEach(e => e.items.forEach(i => {
    if (!test(e, i)) return;
    const heavy = i.bu != null || (i.goods === 'wheat' && i.unit === 'bu'), unit = heavy ? 'bushels and pounds' : i.unit || '', k = doubt(i.goods) + '|' + unit;
    const r = m.get(k) || m.set(k, { goods: doubt(i.goods), unit, heavy, q: 0, bu: 0, lb: 0, n: 0, noq: 0, items: 0, priced: 0, c: 0, seen: new Set(), pricedSeen: new Set() }).get(k);
    if (!r.seen.has(e.key)) { r.seen.add(e.key); r.n++; }
    r.items++; if (heavy) { r.bu += i.bu ?? i.qty; r.lb += i.lb || 0; } else if (i.qty != null) r.q += i.qty; else r.noq++;
    if (i.amount != null) { r.c += i.amount; if (!r.pricedSeen.has(e.key)) { r.pricedSeen.add(e.key); r.priced++; } }
  }));
  return [...m.values()].sort((a, b) => b.n - a.n || a.goods.localeCompare(b.goods));
}
const count = (n, w) => n > 1 ? w : { feet: 'foot', entries: 'entry' }[w] || w.replace(/s$/, '');
const UNITS = { lb: 'pounds', bu: 'bushels', barrel: 'barrels', ton: 'tons', peck: 'pecks', day: 'days', piece: 'pieces', pole: 'poles', each: 'pieces', month: 'months', ft: 'feet', bag: 'bags', 'sled load': 'sled loads' };
function qty(r) {
  if (r.heavy) { const per = /wheat/.test(r.goods) ? 60 : 0, bu = per ? r.bu + Math.floor(r.lb / per) : r.bu; return `${bu.toLocaleString('en-US')} bushels ${per ? r.lb % per : r.lb} pounds`; }
  return r.noq === r.items ? '' : `${frac(r.q)} ${count(r.q, UNITS[r.unit] || r.unit)}`;
}
let totalsView = { period: 'all', category: 'all', query: '', sort: 'entries', dir: 'desc' };
function viewTotals() {
  const bookEntries = [...new Map(entries.filter(e => tot.book === 'all' || e.page.book === tot.book).map(e => [e.page.book + '|' + e.key, e])).values()];
  const list = bookEntries.filter(e => e.date), groups = new Map();
  const undated = bookEntries.filter(e => !e.date);
  list.forEach(e => { const [k, label] = bucket(e.date); (groups.get(k) || groups.set(k, { label, list: [] }).get(k)).list.push(e); });
  const nPages = new Set(list.map(e => e.page.key)).size;
  const all = [...groups].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, g]) => ({ ...g, key: 'period-' + k }));
  if (undated.length) all.push({ key: 'undated', label: 'Undated entries', list: undated });

  const ungrouped = tot.by === 'all';
  const monthFilter = ungrouped || tot.by === 'category';
  if (monthFilter) {
    const months = new Map();
    list.forEach(e => {
      const m = e.date.toISOString().slice(0, 7);
      if (!months.has(m)) months.set(m, { key: 'month-' + m, label: monthName(m), list: [], pending: true });
      months.get(m).list.push(e);
    });
    const dated = all.filter(g => g.key === 'period-0');
    const rest = all.filter(g => g.key !== 'period-0');
    all.splice(0, all.length, ...dated, ...[...months].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([, g]) => g), ...rest);
  }
  if (totalsView.period !== 'all' && !all.some(g => g.key === totalsView.period)) totalsView.period = 'all';

  const fmt = n => n.toLocaleString('en-US');
  const plural = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : many);
  const titles = ['Goods sold', 'Received', 'Labor', 'Cash', 'Barrels'];
  const columns = [['goods', 'What'], ...(ungrouped ? [['category', 'Category']] : []), ['amount', 'Amount'], ['entries', 'Entries'], ['money', 'Money written']];
  const pageSize = 10, rowSize = ungrouped ? 20 : 10;
  if (!ungrouped && totalsView.sort === 'category') { totalsView.sort = 'entries'; totalsView.dir = 'desc'; }
  let groupLimit = pageSize, filtered = [], open = new Set(), rowLimits = new Map();

  function calculate(g) {
    const w = /^wheat(, damaged)?$/;
    g.moved = g.list.filter(e => e.items.some(i => w.test(i.goods)) && (isDr(e) || L.transfers.includes(e.key))).length;
    g.pages = new Set(g.list.map(e => e.page.key)).size;
    const table = (title, rows) => ({ title, rows });
    g.tables = [
    table('Goods sold', tally(g.list, (e, i) => isDr(e) && !CASH.test(i.goods) && !w.test(i.goods))),
    table('Received', tally(g.list, (e, i) => e.side.startsWith('Cr') && !CASH.test(i.goods) && !(L.transfers.includes(e.key) && /^(wheat|rye)/.test(i.goods)))),
    table('Labor', tally(g.list, (e, i) => /^(whitewashing|chopping|grinding|making|hauling|fencing|hewing|piling|(?:cow|colt) pasture|digging|horse and cart|half day|son|sawing|mowing|work|James|John's work|Samuel's work|fixing|cutting|cleaving|lost time|quarrying|coopering|plowing|building|laying|painting|shoemaking|shoeing|cleaning race|Sam's work|day's work|blacksmith|loading|carrying|trimming|putting in cogs|allowance)/.test(i.goods) && !(isDr(e) && L.transfers.includes(e.key)))),
    table('Cash', tally(g.list, (e, i) => /^(cash|account settled|house rent|levy list|account of|cartage|one-day|note|discount|sixty|ninety|thirty|three-day|four-month|fifteen|ten-day|twenty-day|five-day|livery list|sight|draft|check|order|verbal|interest|proceeds|net proceeds|addition in price|bill at|six-month|collection fee|due bill|judgment|freight|overcharge|commission|error in|overdraw|overpaid|credited on|estate share|bills payable|store account|credit moved|amount moved|flour drawn)/.test(i.goods))),
    table('Barrels', tally(g.list, e => !e.side && clean(e.person) === 'Benjamin Reeder'))
    ];
    g.tables.forEach(t => t.rows.forEach(r => {
      r.text = [r.goods, qty(r), t.title, (monthFilter && g.key === 'period-0' ? '' : g.label)].join(' ').toLowerCase();
    }));
    g.pending = false;
  }
  all.filter(g => !g.pending || g.key === totalsView.period).forEach(calculate);

  const periodOptions = all.filter(g => !monthFilter || g.key !== 'period-0').map(g => '<option value="' + esc(g.key) + '"' + (g.key === totalsView.period ? ' selected' : '') + '>' + esc(g.label) + '</option>').join('');
  main.innerHTML = '<div class="totals-page">' +
    '<h1>Totals</h1><p class="totals-intro">' + (tot.book === 'all' ? 'What both books record on the ' : 'What this book records on the ') + fmt(nPages) + ' dated pages. These are not the mill\'s total sales: cash sales may never have been written here. Many flour entries have no price, so go by the quantities.' +
    (undated.length ? ' ' + plural(undated.length, 'entry has', 'entries have') + ' no date' + (ungrouped ? '. Choose Undated entries under Period to see ' + (undated.length === 1 ? 'it.' : 'them.') : ' and ' + (undated.length === 1 ? 'is' : 'are') + ' listed separately.') : '') + '</p>' +
    '<div class="totals-controls" role="group" aria-label="Filter totals">' +
    '<div class="totals-control-grid">' +
    '<div class="totals-field"><label for="tb">Book</label><select id="tb"><option value="all"' + (tot.book === 'all' ? ' selected' : '') + '>All books</option>' + Object.keys(BOOKS).map(b => '<option value="' + b + '"' + (b === tot.book ? ' selected' : '') + '>' + esc(BOOKS[b].name) + '</option>').join('') + '</select></div>' +
    '<div class="totals-field"><label for="ty">Group by</label><select id="ty">' + [['all', 'None'], ['week', 'Week'], ['month', 'Month'], ['category', 'Category']].map(([v, t]) => '<option value="' + v + '"' + (v === tot.by ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></div>' +
    '<div class="totals-field"><label for="tp">Period</label><select id="tp"><option value="all">All</option>' + periodOptions + '</select></div>' +
    '<div class="totals-field"><label for="tc">Category</label><select id="tc"><option value="all">All</option>' + titles.map((t, i) => '<option value="' + i + '">' + esc(t) + '</option>').join('') + '</select></div>' +
    '</div><div class="totals-search-row">' +
    '<div class="totals-field totals-search"><label for="totalsSearch">Search totals</label><div class="totals-input-wrap"><input type="search" id="totalsSearch" placeholder="Search items, categories, or periods" autocomplete="off" aria-controls="totalsResults"><button type="button" id="totalsClear" aria-label="Clear search" hidden>Clear</button></div></div>' +
    '<div class="totals-field totals-sort"><label for="totalsSort">Sort by</label><select id="totalsSort">' + columns.flatMap(([k, t]) => (k === 'goods' || k === 'category' ? ['asc', 'desc'] : ['desc', 'asc']).map(d => '<option value="' + k + ':' + d + '">' + t + (k === 'goods' || k === 'category' ? (d === 'asc' ? ' (A to Z)' : ' (Z to A)') : (d === 'asc' ? ' (low to high)' : ' (high to low)')) + '</option>')).join('') + '</select></div>' +
    '<button type="button" class="totals-button" id="totalsReset">Reset filters</button></div></div>' +
    '<dl class="totals-summary" id="totalsSummary" aria-label="Summary of the selected period"></dl>' +
    '<p class="totals-summary-note" id="totalsSummaryNote"></p>' +
    '<div class="totals-results-bar"><p id="totalsStatus" role="status" aria-live="polite"></p><div class="totals-actions"' + (ungrouped ? ' hidden' : '') + '><button type="button" class="totals-button" id="totalsExpand">Expand shown</button><button type="button" class="totals-button" id="totalsCollapse">Collapse all</button></div></div>' +
    '<div id="totalsResults"></div></div>';

  $('tp').value = totalsView.period;
  $('tc').value = totalsView.category;
  $('totalsSearch').value = totalsView.query;
  const results = $('totalsResults');

  function unitOf(r) {
    if (r.heavy) return /wheat/.test(r.goods) ? 'wheat bushels and pounds' : 'bushels and pounds';
    return UNITS[r.unit] || r.unit;
  }
  function amountValue(r) {
    if (r.heavy) {
      if (/wheat/.test(r.goods)) return r.bu + r.lb / 60;
      return r.bu;
    }
    return r.q;
  }
  function sorted(rows) {
    const { sort, dir } = totalsView, sign = dir === 'asc' ? 1 : -1;
    const missing = r => sort === 'amount' ? !qty(r) : sort === 'money' ? !r.priced : false;
    return rows.map((r, i) => ({ r, i })).sort((a, b) => {
      const x = a.r, y = b.r;
      const mx = missing(x), my = missing(y);
      if (mx !== my) return mx ? 1 : -1;
      let c = 0;
      if (sort === 'goods') c = x.goods.localeCompare(y.goods) * sign;
      else if (sort === 'category') c = x.categoryTitle.localeCompare(y.categoryTitle) * sign;
      else if (sort === 'entries') c = (x.n - y.n) * sign;
      else if (sort === 'money') c = (x.c - y.c) * sign;
      else if (sort === 'amount') {
        c = unitOf(x).localeCompare(unitOf(y));
        if (!c) c = (amountValue(x) - amountValue(y)) * sign;
        if (!c && x.heavy && y.heavy) c = (x.lb - y.lb) * sign;
      }
      return c || x.goods.localeCompare(y.goods) || a.i - b.i;
    }).map(x => x.r);
  }
  // Keep the ledger's original ordering for the default view.
  function ordered(rows) {
    if (totalsView.sort === 'entries' && totalsView.dir === 'desc') {
      return ungrouped ? [...rows].sort((a, b) => b.n - a.n || a.goods.localeCompare(b.goods) || a.category - b.category) : rows;
    }
    return sorted(rows);
  }

  function summary() {
    const selected = totalsView.period === 'all' ? null : all.find(g => g.key === totalsView.period);
    const chosen = selected ? selected.list : list;
    const pagesRead = selected ? selected.pages : nPages;
    const dates = chosen.filter(e => e.date).map(e => +e.date);
    let range = 'No dates';
    if (dates.length) {
      let lo = Infinity, hi = -Infinity;
      dates.forEach(d => { if (d < lo) lo = d; if (d > hi) hi = d; });
      range = lo === hi ? longDate(new Date(lo)) : longDate(new Date(lo)) + ' – ' + longDate(new Date(hi));
    }
    const matching = filtered.reduce((n, f) => n + f.tables.reduce((m, t) => m + t.rows.length, 0), 0);
    const card = (label, value, cls = '') => '<div><dt>' + label + '</dt><dd class="' + cls + '">' + value + '</dd></div>';
    $('totalsSummary').innerHTML =
      card('Pages', fmt(pagesRead)) +
      card('Ledger entries', fmt(chosen.length)) +
      card('Dates covered', esc(range), 'totals-date') +
      card('Matching rows', fmt(matching));
    $('totalsSummaryNote').innerHTML = selected
      ? 'Summary for ' + esc(selected.label) + '.'
      : 'Pages, entries, and dates cover dated records only.' + (undated.length ? ' <button type="button" class="totals-link" id="totalsUndated">View ' + plural(undated.length, 'undated entry', 'undated entries') + '</button>' : '');
  }

  function categoryHTML(f, t) {
    const id = f.index + '-' + t.category;
    const rows = ordered(t.rows), limit = rowLimits.get(id) || rowSize;
    const visible = rows.slice(0, limit);
    return '<div class="totals-category" data-category-id="' + id + '">' +
      (ungrouped ? '' : '<div class="totals-category-head"><h3>' + esc(t.title) + '</h3><span>' + (visible.length < rows.length ? 'Showing ' + fmt(visible.length) + ' of ' + fmt(rows.length) : plural(rows.length, 'row', 'rows')) + '</span></div>') +
      '<table class="totals-table' + (ungrouped ? ' totals-combined' : '') + '" role="table"><caption class="totals-sr">' + esc(ungrouped ? f.g.label : f.g.label + ': ' + t.title) + '</caption>' +
      '<colgroup><col class="totals-col-what">' + (ungrouped ? '<col class="totals-col-category">' : '') + '<col class="totals-col-amount"><col class="totals-col-entries"><col class="totals-col-money"></colgroup>' +
      '<thead role="rowgroup"><tr role="row">' + columns.map(([k, label]) => {
        const active = totalsView.sort === k;
        return '<th scope="col" role="columnheader" class="totals-' + k + (k === 'goods' || k === 'category' ? '' : ' n') + '" aria-sort="' + (active ? (totalsView.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '"><button type="button" data-sort="' + k + '">' + label + '<span class="totals-sort-icon" aria-hidden="true">' + (active ? (totalsView.dir === 'asc' ? '↑' : '↓') : '↕') + '</span></button></th>';
      }).join('') + '</tr></thead><tbody role="rowgroup">' +
      visible.map((r, i) => '<tr role="row"' + (i === rowLimits.get(id + '-focus') ? ' tabindex="-1" data-focus-row' : '') + '><th scope="row" role="rowheader" class="totals-goods">' + esc(r.goods) + '</th>' +
        (ungrouped ? '<td role="cell" class="totals-category-cell">' + esc(r.categoryTitle) + '</td>' : '') +
        '<td role="cell" class="n totals-amount"><span class="totals-mobile-label">Amount</span>' + (esc(qty(r)) || '<span class="totals-none" title="No quantity recorded">—</span>') + '</td>' +
        '<td role="cell" class="n totals-entries"><span class="totals-mobile-label">Entries</span>' + fmt(r.n) + '</td>' +
        '<td role="cell" class="n totals-money"><span class="totals-mobile-label">Money written</span>' +
        (r.priced ? '<span class="totals-money-value">' + money(r.c) + '</span>' + (r.priced < r.n ? '<span class="totals-partial">in ' + fmt(r.priced) + ' of ' + fmt(r.n) + ' entries</span>' : '') : '<span class="totals-none">none</span>') +
        '</td></tr>').join('') + '</tbody></table>' +
      (rows.length > rowSize ? '<div class="totals-row-actions">' +
        (limit < rows.length ? '<button type="button" class="totals-button" data-more-rows="' + id + '">Show ' + fmt(Math.min(20, rows.length - limit)) + ' more</button><button type="button" class="totals-link" data-all-rows="' + id + '">Show all ' + fmt(rows.length) + '</button>' : '') +
        (limit > rowSize ? '<button type="button" class="totals-link" data-less-rows="' + id + '">Show fewer</button>' : '') +
        '</div>' : '') + '</div>';
  }

  function combinedTable(f) {
    if (!f.combined) {
      const rows = f.tables.flatMap(t => t.rows.map(r => ({ goods: r.goods, unit: r.unit, heavy: r.heavy, q: r.q, bu: r.bu, lb: r.lb, n: r.n, noq: r.noq, items: r.items, priced: r.priced, c: r.c, category: t.category, categoryTitle: t.title })));
      f.combined = { title: 'All categories', category: 99, rows };
    }
    return f.combined;
  }

  function groupContent(f) {
    const g = f.g;
    return (f.tables.length ? (ungrouped ? categoryHTML(f, combinedTable(f)) : f.tables.map(t => categoryHTML(f, t)).join('')) : '<p class="totals-none">No items to show for this period.</p>') +
      (g.moved ? '<p class="totals-exclusion">Left out: ' + fmt(g.moved) + ' ' + (g.moved === 1 ? 'entry that charges, sells or passes on wheat' : 'entries that charge, sell or pass on wheat') + '. Most settle or move grain that was already delivered, and counting them would count it twice.</p>' : '');
  }
  function groupHTML(f) {
    const g = f.g, expanded = open.has(g.key);
    const matches = f.tables.reduce((n, t) => n + t.rows.length, 0);
    return '<section class="totals-group" data-group="' + f.index + '"><h2><button type="button" class="totals-group-toggle" data-toggle="' + f.index + '" aria-expanded="' + expanded + '" aria-controls="totals-group-' + f.index + '">' +
      '<span class="totals-chevron" aria-hidden="true"></span><span class="totals-group-title">' + esc(g.label) + '</span>' +
      '<span class="totals-group-meta">Pages: ' + fmt(g.pages) + '<span aria-hidden="true"> · </span> Entries: ' + fmt(g.list.length) +
      (filteringRows() ? '<strong>' + plural(matches, 'matching row', 'matching rows') + '</strong>' : '') + '</span></button></h2>' +
      '<div class="totals-group-body" id="totals-group-' + f.index + '"' + (expanded ? '' : ' hidden') + '>' + (expanded ? groupContent(f) : '') + '</div></section>';
  }
  function filteringRows() {
    return !!totalsView.query.trim() || totalsView.category !== 'all';
  }

  function render(focusIndex = null) {
    const shown = filtered.slice(0, groupLimit);
    let html = ungrouped ? shown.map(f => '<section class="totals-flat" data-group="' + f.index + '">' + groupContent(f) + '</section>').join('') : shown.map(groupHTML).join('');
    if (!filtered.length) html = '<div class="totals-empty"><h2>No matching totals</h2><p>Try another search or change the filters.</p><button type="button" class="totals-button" data-reset>Reset filters</button></div>';
    if (filtered.length > pageSize) {
      html += '<div class="totals-period-actions"><span>Showing ' + fmt(shown.length) + ' of ' + fmt(filtered.length) + ' periods</span><div>' +
        (shown.length < filtered.length ? '<button type="button" class="totals-button totals-primary" data-more-groups>Show ' + fmt(Math.min(pageSize, filtered.length - shown.length)) + ' more periods</button> <button type="button" class="totals-link" data-all-groups>Show all periods</button> ' : '') +
        (groupLimit > pageSize ? '<button type="button" class="totals-link" data-less-groups>Show fewer periods</button>' : '') +
        '</div></div>';
    }
    if (totalsView.sort === 'amount' && filtered.length) html += '<p class="totals-summary-note">Amounts are sorted within each unit, so different kinds of quantities are not compared directly.</p>';
    results.innerHTML = html;
    const matching = filtered.reduce((n, f) => n + f.tables.reduce((m, t) => m + t.rows.length, 0), 0);
    const flatRows = ungrouped && filtered.length ? filtered[0].g : null;
    const flatShown = flatRows ? Math.min(matching, rowLimits.get(filtered[0].index + '-99') || rowSize) : 0;
    const status = ungrouped && flatShown < matching ? 'Showing ' + fmt(flatShown) + ' of ' + plural(matching, 'row', 'rows') : plural(matching, 'row', 'rows');
    $('totalsStatus').textContent = (ungrouped ? '' : plural(filtered.length, tot.by === 'category' ? 'group' : 'period', tot.by === 'category' ? 'groups' : 'periods') + ' · ') + status + (filteringRows() ? ' matching your filters' : '');
    $('totalsExpand').disabled = !filtered.length;
    $('totalsCollapse').disabled = !filtered.length;
    $('totalsClear').hidden = !totalsView.query;
    $('totalsSort').value = totalsView.sort + ':' + totalsView.dir;
    $('totalsReset').disabled = totalsView.period === 'all' && totalsView.category === 'all' && !totalsView.query && totalsView.sort === 'entries' && totalsView.dir === 'desc';
    summary();
    if (focusIndex !== null) {
      const b = results.querySelector('[data-toggle="' + focusIndex + '"]');
      if (b) b.focus();
    }
  }

  function applyFilters() {
    const parts = totalsView.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    filtered = [];
    all.forEach((g, index) => {
      if (totalsView.period !== 'all' && g.key !== totalsView.period) return;
      if (totalsView.period === 'all' && monthFilter && (g.key.startsWith('month-') || (ungrouped && g.key === 'undated'))) return;
      if (g.pending) calculate(g);
      const tables = [];
      g.tables.forEach((t, category) => {
        if (totalsView.category !== 'all' && String(category) !== totalsView.category) return;
        const rows = parts.length ? t.rows.filter(r => parts.every(p => r.text.includes(p))) : t.rows;
        if (rows.length) tables.push({ title: t.title, rows, category });
      });
      if (tables.length || !filteringRows()) filtered.push({ g, index, tables });
    });
    groupLimit = pageSize;
    rowLimits = new Map();
    open = new Set();
    render();
  }
  function reset() {
    totalsView = { period: 'all', category: 'all', query: '', sort: 'entries', dir: 'desc' };
    $('tp').value = 'all'; $('tc').value = 'all'; $('totalsSearch').value = '';
    applyFilters();
  }
  function setGroup(f, expanded) {
    const section = results.querySelector('[data-group="' + f.index + '"]');
    if (expanded) open.add(f.g.key); else open.delete(f.g.key);
    if (!section) return;
    section.querySelector('[data-toggle]').setAttribute('aria-expanded', String(expanded));
    const body = section.querySelector('.totals-group-body');
    body.hidden = !expanded;
    body.innerHTML = expanded ? groupContent(f) : '';
  }

  $('tb').onchange = ev => { tot.book = ev.target.value; totalsView.period = 'all'; viewTotals(); $('tb').focus(); };
  $('ty').onchange = ev => {
    const oldBy = tot.by, nextBy = ev.target.value, period = totalsView.period;
    const monthLike = by => by === 'all' || by === 'category' || by === 'month';
    let nextPeriod = 'all';
    if (period === 'undated') nextPeriod = period;
    else if (period !== 'all' && monthLike(oldBy) && monthLike(nextBy)) {
      const suffix = period.replace(/^(period-|month-)/, '');
      if (/^\d{4}-\d{2}$/.test(suffix)) nextPeriod = (nextBy === 'month' ? 'period-' : 'month-') + suffix;
    }
    tot.by = nextBy; totalsView.period = nextPeriod; viewTotals(); $('ty').focus();
  };
  $('tp').onchange = ev => { totalsView.period = ev.target.value; applyFilters(); };
  $('tc').onchange = ev => { totalsView.category = ev.target.value; applyFilters(); };
  $('totalsSearch').oninput = ev => { totalsView.query = ev.target.value; applyFilters(); };
  $('totalsClear').onclick = () => { totalsView.query = ''; $('totalsSearch').value = ''; applyFilters(); $('totalsSearch').focus(); };
  $('totalsSort').onchange = ev => {
    const [sort, dir] = ev.target.value.split(':');
    totalsView.sort = sort; totalsView.dir = dir; rowLimits = new Map(); render();
  };
  $('totalsReset').onclick = () => { reset(); $('totalsSearch').focus(); };
  $('totalsExpand').onclick = () => { filtered.slice(0, groupLimit).forEach(f => { if (!open.has(f.g.key)) setGroup(f, true); }); };
  $('totalsCollapse').onclick = () => { filtered.forEach(f => { if (open.has(f.g.key)) setGroup(f, false); }); };
  $('totalsSummaryNote').onclick = ev => {
    if (!ev.target.closest('#totalsUndated')) return;
    totalsView.period = 'undated'; $('tp').value = 'undated'; applyFilters(); $('tp').focus();
  };

  results.onclick = ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.toggle !== undefined) {
      const f = filtered.find(x => x.index === +d.toggle);
      setGroup(f, !open.has(f.g.key));
    } else if (d.sort) {
      if (totalsView.sort === d.sort) totalsView.dir = totalsView.dir === 'asc' ? 'desc' : 'asc';
      else { totalsView.sort = d.sort; totalsView.dir = d.sort === 'goods' || d.sort === 'category' ? 'asc' : 'desc'; }
      rowLimits = new Map();
      const cat = b.closest('[data-category-id]').dataset.categoryId;
      render();
      results.querySelector('[data-category-id="' + cat + '"] [data-sort="' + d.sort + '"]')?.focus({ preventScroll: true });
    } else if (d.moreRows || d.allRows || d.lessRows) {
      const id = d.moreRows || d.allRows || d.lessRows;
      const [gi, ci] = id.split('-').map(Number);
      const f = filtered.find(x => x.index === gi), t = ungrouped ? combinedTable(f) : f.tables.find(x => x.category === ci);
      const before = rowLimits.get(id) || rowSize;
      const next = d.lessRows ? rowSize : d.allRows ? t.rows.length : Math.min(t.rows.length, before + 20);
      rowLimits.set(id, next);
      if (!d.lessRows) rowLimits.set(id + '-focus', before);
      const container = b.closest('[data-category-id]');
      container.outerHTML = categoryHTML(f, t);
      rowLimits.delete(id + '-focus');
      if (ungrouped) {
        const matching = f.tables.reduce((n, t) => n + t.rows.length, 0);
        const shownRows = Math.min(matching, next);
        $('totalsStatus').textContent = (shownRows < matching ? 'Showing ' + fmt(shownRows) + ' of ' + plural(matching, 'row', 'rows') : plural(matching, 'row', 'rows')) + (filteringRows() ? ' matching your filters' : '');
      }
      const updated = results.querySelector('[data-category-id="' + id + '"]');
      if (d.lessRows) {
        const h = updated.querySelector('h3') || updated; h.tabIndex = -1; h.focus({ preventScroll: true }); updated.scrollIntoView({ block: 'start' });
      } else updated.querySelector('[data-focus-row]')?.focus({ preventScroll: true });
    } else if (d.moreGroups !== undefined || d.allGroups !== undefined) {
      const before = groupLimit;
      groupLimit = d.allGroups !== undefined ? filtered.length : groupLimit + pageSize;
      render(filtered[before].index);
    } else if (d.lessGroups !== undefined) {
      groupLimit = pageSize; render(filtered[0].index);
    } else if (d.reset !== undefined) {
      reset(); $('totalsSearch').focus();
    }
  };
  applyFilters();
}

// ---------- home and routing ----------
function viewHome() {
  main.innerHTML = `<div class="home-page"><h1>A digital archive of Eakle's Mill's historical ledgers</h1>
<div class="intro-image"><img src="img/eakles-mill-1910.jpg" alt="Eakles Mills, Maryland, August 1910. A historic view of the mill and surrounding buildings. Photograph published by E. C. Wyand."><p class="caption">Eakles Mills, Maryland, August 1910. Photograph published by E. C. Wyand.</p></div>
<p>Eakle's Mill was a flour mill on Little Antietam Creek in Washington County, Maryland, southwest of Hagerstown and near Sharpsburg, Keedysville, and Rohrersville. The mill was more than its gristmill. The store, post office, and railroad station provided everyday services and made the locality a point of contact between rural households and the wider region. Its account books recorded every transaction: customers buying flour, farmers bringing wheat, workers earning wages, and goods moving in and out.</p>
<p>Alongside his commercial activities, Martin Eakle served as a Washington County commissioner from 1853 to 1855 and in the Maryland House of Delegates from 1860 to 1861. His son Washington Eakle (1846-1904) was associated with the general store and served as postmaster and railroad station agent, continuing the family's role in local commerce and communication.</p>
<p>Washington's son Clayton Orestus Eakle Sr. (1877-1958) continued the family's commercial and railroad-related activities. Around 1917, he moved his family to Washington, D.C., where they operated a boarding house known as The Tourist at 229 First Street NE. Through these generations, the ledgers and photographs document a community whose economic life extended beyond milling and whose residents experienced both national upheaval and gradual local change.</p>
<p>The two original account books and accompanying family photographs have been preserved by descendants of Martin Eakle and are currently held by his descendant Daniel Dusseau.</p>
<p>This site brings those handwritten ledgers to life, with each entry in plain English beside the original scan, and lets you learn about the people who lived and worked around the mill.</p>
<h2>How to use this site</h2>
<p>Start on <a href="#/pages">Books</a> and click a book's cover, then click the cover again to open the book. Use the page edges, arrow keys, or swipe to turn pages. Select an entry to highlight it in the text and on the original scan. Click a linked name to learn about that person, or click an underlined word to see its definition.</p></div>`;
}
function viewMissing() { main.innerHTML = '<h1>That page is not here</h1><p>It may not have been read yet. <a href="#/pages">See the pages we have</a>.</p>'; }
const ROUTES = { '': viewHome, pages: viewPages, book: (a) => routeBook(a), page: (a, b) => routePage(a, b), people: viewPeople, person: viewPerson, totals: viewTotals, finds: viewFinds, world: viewWorld, definitions: viewDefinitions, words: viewDefinitions };
let started = false;
function route() {
  leaveViewer();
  const [name, a, b] = location.hash.replace(/^#\/?/, '').split('/');
  const tab = { page: 'pages', person: 'people', words: 'definitions' }[name] || name;
  document.querySelectorAll('nav[aria-label=Main] a').forEach(x => x.getAttribute('href') === '#/' + tab ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  scrollTo(0, 0); (ROUTES[name] || viewMissing)(a, b);
  const h = main.querySelector('h1'); document.title = (name && h ? h.innerText.replace(/\s+/g, ' ') + ' | ' : '') + 'Eakle\'s Mill';
  if (started && !b) main.focus({ preventScroll: true }); started = true;
}
addEventListener('hashchange', route); // the first route runs at the end of viewer.js


