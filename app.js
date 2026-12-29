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
  const w = Math.floor(n + 1e-9), r = n - w;
  if (r < 1e-6) return w.toLocaleString('en-US');
  const f = FR[Math.round(r * 1000) / 1000];
  return f ? (w ? w.toLocaleString('en-US') : '') + f : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
function money(c) {
  if (c < 100) return frac(c) + '¢';
  const d = Math.floor(c / 100), r = c - d * 100, w = Math.floor(r + 1e-9);
  const f = FR[Math.round((r - w) * 1000) / 1000];
  if (r - w > 1e-6 && !f) return '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return '$' + d.toLocaleString('en-US') + '.' + String(w).padStart(2, '0') + (f || '');
}
const monthName = m => m ? MONTHS[+m.slice(5) - 1] + ' ' + m.slice(0, 4) : '';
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
  return new Date(Date.UTC(y, m - 1, d));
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
  if (e.total != null) add('Adding the lines up', e.items.reduce((s, i) => s + (i.amount || 0), 0), e.total);
  const t = e.wheat_total;
  if (t) {
    const lb = e.items.reduce((s, i) => s + (i.bu || 0) * 60 + (i.lb || 0), 0), wrote = t.bu * 60 + t.lb;
    if (e.items.length > 1) out.push(lb === wrote ? { kind: 'ok', text: `The loads add up to ${t.bu} bushels ${t.lb} pounds, just as he wrote.` } : { kind: 'off', text: `The loads add up to ${Math.floor(lb / 60)} bushels ${lb % 60} pounds. The book says ${t.bu} bushels ${t.lb} pounds.` });
    if (t.price) add(`That wheat at ${money(t.price)} a bushel`, lb / 60 * t.price, t.amount);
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
const wordList = L.glossary.flatMap(g => g.match.map(m => [m, g])).sort((a, b) => b[0].length - a[0].length);
const wordRe = new RegExp('\\b(' + wordList.map(w => w[0].replace(/[-]/g, '\\-')).join('|') + ')\\b', 'gi');
function withWords(text, seen) {
  let out = '', at = 0;
  text.replace(wordRe, (m, _g, i) => {
    const g = wordList.find(w => w[0] === m.toLowerCase())[1];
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
const pageLabel = p => p.written_page ? 'Page ' + p.written_page.replace(/\s*\(printed\)/, '').replace('[?]', '(?)') : (p.side === 'L' ? 'Left' : 'Right') + ' page, unnumbered';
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
  if (w) { const g = L.glossary.find(x => x.word === w.dataset.word); openCard(`<h2 id="cardTitle" style="margin-top:0">${esc(g.word)}</h2><p>${esc(g.meaning)}</p><p class="soft">${esc(g.status)}.${sourceLinks(g)}</p>`); }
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
  main.innerHTML = `<h1>People</h1><p>Everyone named at the head of an entry, by surname, with the number of entries. The same name can hide two people, so treat these as leads.</p>
<label>Find a name <input type="search" id="q"></label>
${Object.keys(BOOKS).map(b => `<h2>${BOOKS[b].name}</h2><ul class="names">${sort(b).map(row).join('')}</ul>`).join('')}`;
  $('q').oninput = ev => main.querySelectorAll('.names li').forEach(li => li.hidden = !li.dataset.n.includes(ev.target.value.toLowerCase().trim()));
}
function viewPerson(id) {
  const p = people[id]; if (!p) return viewMissing();
  main.innerHTML = `${personCard(p)}<h2>Entries</h2>${p.list.map(e => `<div class="find">${where(e)} <span class="soft">${e.amount != null ? money(e.amount) : ''}</span><p>${esc(e.plain)}</p></div>`).join('')}`;
}

// ---------- reading view ----------
let view = null;
function viewPage(key, eid) {
  const n = pages.findIndex(p => p.key === key), p = pages[n]; if (!p) return viewMissing();
  const [, H] = L.dims[p.image], seen = new Set(), prev = pages[n - 1], next = pages[n + 1];
  const world = L.history.filter(h => !h.timelineOnly && p.month && h.from <= p.month && p.month <= h.to);
  main.innerHTML = `<div class="bar"><span>${prev ? `<a href="#/page/${prev.key}">Previous</a>` : ''}</span>
<div class="seg" role="group" aria-label="View"><button data-v="read">Reading</button><button data-v="scan">Original</button><button data-v="both">Side by side</button></div>
<span>${next ? `<a href="#/page/${next.key}">Next</a>` : ''}</span></div>
<div class="reader" data-view="read"><section class="read" aria-label="Reading">
<h1 class="head">${[].concat(p.heading).map(h => esc(doubt(h))).join('<br>') || esc(pageLabel(p))}</h1>
<p class="soft" style="text-align:center;max-width:none">${esc([pageLabel(p), monthName(p.month)].filter(Boolean).join(', '))}. Scan ${p.image}.</p>
<div id="list">${p.list.map(e => `<article class="e" data-id="${e.id}"><button class="top" aria-expanded="false"><span class="d">${esc(doubt(e.day))}</span><b>${showName(e)}</b><span class="m">${e.amount != null ? money(e.amount) : ''}</span></button>
<p class="say">${withWords(e.plain, seen)}</p><div class="more" hidden>${more(e)}</div></article>`).join('')}</div>
${[].concat(p.flags || []).length ? `<div class="note soft">${[].concat(p.flags).map(f => `<p>${esc(doubt(f))}</p>`).join('')}</div>` : ''}
${world.map(h => `<aside class="note"><h3>Meanwhile: ${esc(h.title)}</h3><p>${esc(h.ledger)}</p><p>${esc(h.history)}</p><p class="soft">${esc(h.link)} <a href="${esc(h.sources[0])}">Source</a></p></aside>`).join('')}
</section><section class="scan" aria-label="Original page"><div class="img"><img src="img/${p.key}.jpg" width="1000" height="${Math.round(1000 * H / L.dims[p.image][0])}" alt="The original handwritten page"><div class="hl" hidden></div></div></section></div>`;
  const reader = main.querySelector('.reader'), hl = main.querySelector('.hl'), scan = main.querySelector('.scan');
  let now; const setView = v => { now = v; reader.dataset.view = v; main.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); };
  main.querySelectorAll('.seg button').forEach(b => b.onclick = () => { view = b.dataset.v; setView(view); }); setView(view || (innerWidth < 760 ? 'read' : 'both'));
  const pick = (id, open, move) => {
    main.querySelectorAll('.e').forEach(a => { const on = open && a.dataset.id === id; a.classList.toggle('on', on); a.querySelector('.top').setAttribute('aria-expanded', on); a.querySelector('.more').hidden = !on; });
    const e = p.list.find(x => x.id === id); hl.hidden = !open; if (!open || !e) return;
    hl.style.top = e.box[1] / H * 100 + '%'; hl.style.height = Math.min(e.box[3], H - e.box[1]) / H * 100 + '%';
    if (now === 'both') scan.scrollTop = Math.max(0, hl.offsetTop - 60);
    if (move) main.querySelector(`.e[data-id="${id}"]`).scrollIntoView({ block: 'center' });
  };
  main.querySelectorAll('.e .top').forEach(b => b.onclick = () => pick(b.parentNode.dataset.id, b.getAttribute('aria-expanded') !== 'true'));
  main.querySelector('.scan img').onclick = ev => {
    const y = ev.offsetY / ev.target.clientHeight * H, hits = p.list.filter(e => y >= e.box[1] && y <= e.box[1] + e.box[3]);
    if (hits.length) pick(hits[hits.length - 1].id, true, now === 'both');
  };
  if (eid) pick(eid, true, true);
}
function more(e) {
  const f = findsFor(e.key);
  return `<p class="own">${e.lines.map(ownLine).join('\n')}</p>
${e.checks.map(c => `<p>${esc(c.text)}</p>`).join('')}
${e.flags.length ? `<ul class="soft">${e.flags.map(x => `<li>${esc(doubt(x))}</li>`).join('')}</ul>` : ''}
${f.map(x => `<p>Curious find: <a href="#/finds">${esc(x.title)}</a></p>`).join('')}
${e.pid ? `<button class="w" data-person="${e.pid}">Who is this?</button>` : ''}`;
}

// ---------- lists ----------
function viewPages() {
  main.innerHTML = `<h1>The books</h1><p>${L.images.length} of ${L.totalImages} scans have been read so far. Most scans show two pages.</p>` + Object.keys(BOOKS).map(b => {
    const ps = pages.filter(p => p.book === b);
    return `<h2>${BOOKS[b].name}</h2><p class="soft">${new Set(ps.map(p => p.image)).size} of ${BOOKS[b].images} scans read.</p><ul class="pages">${ps.map(p => `<li><a href="#/page/${p.key}"><span class="thumb" style="background-image:url(img/${p.key}.jpg)"></span><span>${esc(pageLabel(p))}</span><span class="soft">${esc(monthName(p.month)) || 'Undated notes'}</span></a></li>`).join('')}</ul>`;
  }).join('');
}
const findHtml = f => `<div class="find"><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p>${f.guess ? `<p class="soft">${esc(f.guess)}</p>` : ''}<p class="refs">${f.entries.filter(k => byId[k]).map(k => `<a href="#/page/${byId[k].page.key}/${byId[k].id}">${esc((clean(byId[k].person) || 'Note') + (byId[k].date ? ', ' + longDate(byId[k].date) : ''))}</a>`).join('')}</p></div>`;
function viewFinds() {
  const groups = [...new Set(L.finds.map(f => f.group))];
  main.innerHTML = `<h1>Curious finds</h1><p>Things that made us stop and look twice. A sum that seems wrong could be a slip, a discount, or our own misreading, so each one links to the page.</p>${groups.map(g => `<h2>${esc(g)}</h2>${L.finds.filter(f => f.group === g).map(findHtml).join('')}`).join('')}`;
}
function viewWords() {
  const ex = byId['emmd01_017-R11'];
  main.innerHTML = `<h1>Words</h1>${ex ? `<h2>How to read an entry</h2><p>Nearly every entry has Dr or Cr after the name. <b>Dr means debtor, not doctor:</b> the person owes the mill, and the next line starts with "To". <b>Cr means creditor:</b> the mill owes them, or they paid something off, and the next line starts with "By".</p>
<p>This entry seems to use Dr both ways. It reads "Dr Robert Kenedy Dr". The first probably means doctor, the second debtor.</p>${crop(ex)}<p class="refs"><a href="#/page/${ex.page.key}/${ex.id}">See it on the page</a></p><h2>Word list</h2>` : ''}<p>These are drafts. The line under each one says how sure we are.</p>${L.glossary.map(g => `<div class="find"><h3>${esc(g.word)}</h3><p>${esc(g.meaning)}</p><p class="soft">${esc(g.status)}.${sourceLinks(g)}</p></div>`).join('')}`;
}
function viewWorld() {
  main.innerHTML = `<h1>Meanwhile</h1><p>What was happening beyond the mill. The ledger shows what was bought and sold, not why, so each note says how strong the link is.</p>${L.history.map(h => `<div class="find"><span class="when">${monthName(h.from)}${h.to !== h.from ? ' to ' + monthName(h.to) : ''}</span><h3>${esc(h.title)}</h3><p>In the ledger: ${esc(h.ledger)}</p><p>In the world: ${esc(h.history)}</p><p class="soft">${esc(h.link)} ${h.sources.map((s, i) => `<a href="${esc(s)}">Source${h.sources.length > 1 ? ' ' + (i + 1) : ''}</a>`).join(' ')}</p></div>`).join('')}`;
}

// ---------- totals ----------
const CASH = /^(cash|chopping|grinding|account settled|house rent|fencing|hewing|levy list|labor at|piling|account of|poles, entered|offals, overdrawn|(?:cow|colt) pasture|cartage|one-day|three-day|four-month|net proceeds|discount|flour delivered|corn delivered|flour, sold|digging|horse and cart|work|note|sixty|ninety|thirty|fifteen|ten-day|twenty-day|five-day|livery list|sight|draft|check|order|verbal|interest|rent|One Year rent|amount|balance|proceeds|subscription|merchandise|insurance|Baltimore|whitewashing|packing|making|hauling|half day|son|sawing|mowing|work at|James|John's work|corn meal, lent|fixing|cutting|cleaving|bag|sack|barrels returned|flour barrel returned|flour, net|lost time|quarrying|coopering|plowing|addition in price|bill at|six-month|collection fee|due bill|building|laying|painting|shoemaking|shoeing|rye, charge|flour, charge|flour, half barrels, charge|judgment|freight|overcharge|commission|wheat, returned|wheat, sold to the mill|medicine|wheat delivered in barrels|flour, exchanged|rye, sold|guano, charge|plaster, charge|butchering|estate share|leaving off|error in|overdraw|overpaid|deduction|loading|credited on|carrying|mason work|surveying|writing deed|deed ack|recording deeds|cleaning race|Sam's work|day's work|blacksmith|land$|rye, lent|oats, lent|flour, lent|flour made|corn, second credit|corn, charged back|corn, ground into|offals, sold|offals, charge|offals, moved|flour, already charged|flour, priced|rye, moved|offals, credit moved|offals, due|flour, due|flour returned|bills payable|store account|credit moved|flour drawn|Samuel's work|trimming|putting in cogs|allowance|flour on hand|flour reported|flour, credit moved|rye flour, delivered)/;
const isDr = e => e.side.startsWith('Dr') || (!e.side && clean(e.person) !== 'Benjamin Reeder' && e.lines.some(l => /^\s*(To|do)\b/.test(l)));
let tot = { book: 'emmd01', by: 'month' };
function bucket(d) {
  if (tot.by === 'all') return ['0', 'All dated pages read so far'];
  if (tot.by === 'month') { const m = d.toISOString().slice(0, 7); return [m, monthName(m)]; }
  const s = new Date(d - ((d.getUTCDay() + 6) % 7) * 864e5); return [s.toISOString().slice(0, 10), 'Week of ' + longDate(s)];
}
function tally(list, test) {
  const m = new Map();
  list.forEach(e => e.items.forEach(i => {
    if (!test(e, i)) return;
    const heavy = i.bu != null || (i.goods === 'wheat' && i.unit === 'bu'), unit = heavy ? 'bushels and pounds' : i.unit || '', k = doubt(i.goods) + '|' + unit;
    const r = m.get(k) || m.set(k, { goods: doubt(i.goods), unit, heavy, q: 0, bu: 0, lb: 0, n: 0, noq: 0, priced: 0, c: 0 }).get(k);
    r.n++; if (heavy) { r.bu += i.bu ?? i.qty; r.lb += i.lb || 0; } else if (i.qty != null) r.q += i.qty; else r.noq++;
    if (i.amount != null) { r.priced++; r.c += i.amount; }
  }));
  return [...m.values()].sort((a, b) => b.n - a.n || a.goods.localeCompare(b.goods));
}
const count = (n, w) => n > 1 ? w : { feet: 'foot', entries: 'entry' }[w] || w.replace(/s$/, '');
const UNITS = { lb: 'pounds', bu: 'bushels', barrel: 'barrels', ton: 'tons', peck: 'pecks', day: 'days', piece: 'pieces', pole: 'poles', each: 'pieces', month: 'months', ft: 'feet', bag: 'bags', 'sled load': 'sled loads' };
function qty(r) {
  if (r.heavy) { const per = /wheat/.test(r.goods) ? 60 : 0, bu = per ? r.bu + Math.floor(r.lb / per) : r.bu; return `${bu.toLocaleString('en-US')} bushels ${per ? r.lb % per : r.lb} pounds`; }
  return r.noq === r.n ? '' : `${frac(r.q)} ${count(r.q, UNITS[r.unit] || r.unit)}`;
}
const table = (title, rows, note) => rows.length ? `<h3>${title}</h3>${note ? `<p class="soft">${note}</p>` : ''}<div class="tbl"><table><thead><tr><th>What</th><th class="n">Amount</th><th class="n">Entries</th><th class="n">Money written</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.goods)}</td><td class="n">${qty(r)}</td><td class="n">${r.n}</td><td class="n">${r.priced ? money(r.c) + (r.priced < r.n ? ` <span class="soft">in ${r.priced} of ${r.n}</span>` : '') : '<span class="soft">none</span>'}</td></tr>`).join('')}</tbody></table></div>` : '';
function viewTotals() {
  const list = entries.filter(e => e.page.book === tot.book && e.date), groups = new Map();
  list.forEach(e => { const [k, label] = bucket(e.date); (groups.get(k) || groups.set(k, { label, list: [] }).get(k)).list.push(e); });
  const nPages = new Set(list.map(e => e.page.key)).size;
  main.innerHTML = `<h1>Totals</h1><p>What this book records on the ${nPages} dated pages read so far. These are not the mill's total sales: most pages are still unread, and cash sales may never have been written here. Many flour entries have no price, so go by the quantities.</p>
<div class="pick"><label>Book <select id="tb">${Object.keys(BOOKS).map(b => `<option value="${b}"${b === tot.book ? ' selected' : ''}>${BOOKS[b].name}</option>`).join('')}</select></label>
<label>Group by <select id="ty">${[['week', 'week'], ['month', 'month'], ['all', 'everything read']].map(([v, t]) => `<option value="${v}"${v === tot.by ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
${[...groups].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([, g]) => {
    const w = /^wheat(, damaged)?$/;
    const moved = g.list.filter(e => e.items.some(i => w.test(i.goods)) && (isDr(e) || L.transfers.includes(e.key))).length;
    return `<section><h2>${esc(g.label)}</h2><p class="soft">Pages read: ${new Set(g.list.map(e => e.page.key)).size}. Entries: ${g.list.length}.</p>
${table('Goods charged to customers', tally(g.list, (e, i) => isDr(e) && !CASH.test(i.goods) && !w.test(i.goods)))}
${table('Brought in by customers', tally(g.list, (e, i) => e.side.startsWith('Cr') && !CASH.test(i.goods) && !(L.transfers.includes(e.key) && /^(wheat|rye)/.test(i.goods))))}
${table('Work and hauling', tally(g.list, (e, i) => /^(whitewashing|chopping|grinding|making|hauling|fencing|hewing|piling|(?:cow|colt) pasture|digging|horse and cart|half day|son|sawing|mowing|work|James|John's work|Samuel's work|fixing|cutting|cleaving|lost time|quarrying|coopering|plowing|building|laying|painting|shoemaking|shoeing|cleaning race|Sam's work|day's work|blacksmith|loading|carrying|trimming|putting in cogs|allowance)/.test(i.goods) && !(isDr(e) && L.transfers.includes(e.key))))}
${table('Cash, notes and orders', tally(g.list, (e, i) => /^(cash|account settled|house rent|levy list|account of|cartage|one-day|note|discount|sixty|ninety|thirty|three-day|four-month|fifteen|ten-day|twenty-day|five-day|livery list|sight|draft|check|order|verbal|interest|proceeds|net proceeds|addition in price|bill at|six-month|collection fee|due bill|judgment|freight|overcharge|commission|error in|overdraw|overpaid|credited on|estate share|bills payable|store account|credit moved|amount moved|flour drawn)/.test(i.goods)))}
${table('Barrel materials, Benjamin Reeder', tally(g.list, e => !e.side && clean(e.person) === 'Benjamin Reeder'))}
${moved ? `<p class="soft">Left out: ${moved} ${moved === 1 ? 'entry that charges, sells or passes on wheat' : 'entries that charge, sell or pass on wheat'}. Most settle or move grain that was already delivered, and counting them would count it twice.</p>` : ''}</section>`;
  }).join('')}`;
  $('tb').onchange = ev => { tot.book = ev.target.value; viewTotals(); $('tb').focus(); };
  $('ty').onchange = ev => { tot.by = ev.target.value; viewTotals(); $('ty').focus(); };
}

// ---------- games ----------
const any = a => a[Math.floor(Math.random() * a.length)];
function viewPlay() {
  main.innerHTML = `<h1>Try it</h1><h2>Read it yourself</h2><p>Here is a scrap of the ledger. What does it say?</p><div id="g1"></div><h2>Check the bookkeeper</h2><p>He did every sum by hand. Do one yourself, then see how he did.</p><div id="g2"></div>`;
  const reads = entries.filter(e => e.date && e.person && !/[\[—]/.test(e.person) && e.box[3] < 420 && e.lines.length < 5);
  const sums = entries.filter(e => e.items.some(i => i.qty != null && i.price != null && i.amount != null && UNITS[i.unit] && i.unit !== 'each' && i.unit !== 'ft'));
  const read = () => {
    const e = any(reads);
    $('g1').innerHTML = `${crop(e)}<div id="a1"><button class="plainbtn">Show what it says</button></div>`;
    $('a1').firstChild.onclick = () => {
      $('a1').innerHTML = `<p class="more own" style="padding:0 0 0 12px;white-space:pre-line">${e.lines.map(l => esc(doubt(l))).join('\n')}</p><p>${esc(e.plain)} ${where(e)}</p><button class="plainbtn">Another one</button>`;
      $('a1').lastChild.onclick = read;
    };
  };
  const sum = () => {
    const e = any(sums), i = any(e.items.filter(x => x.qty != null && x.price != null && x.amount != null && UNITS[x.unit])), right = i.qty * i.price;
    $('g2').innerHTML = `<form id="f2"><p>${frac(i.qty)} ${count(i.qty, UNITS[i.unit])}, ${esc(doubt(i.goods))}, at ${money(i.price)} each. What does it come to?</p><label>In dollars, such as 2.19 <input type="text" id="v2" inputmode="decimal" autocomplete="off" size="8"></label> <button class="plainbtn">Check</button></form><div id="a2" aria-live="polite"></div>`;
    $('f2').onsubmit = ev => {
      ev.preventDefault();
      const v = parseFloat($('v2').value.replace(/[$,\s]/g, '')) * 100;
      if (!isFinite(v)) { $('a2').innerHTML = '<p>Type an amount in dollars, such as 2.19.</p>'; return; }
      const gap = Math.abs(i.amount - right);
      $('a2').innerHTML = `<p>${Math.abs(v - right) <= 1 ? 'You have it.' : 'Not quite.'} The exact answer is ${money(right)}. ${gap < 0.01 ? 'The bookkeeper got it exactly.' : gap < 1 ? `The bookkeeper wrote ${money(i.amount)}, which is ordinary rounding.` : `The bookkeeper wrote ${money(i.amount)}. A slip, a favor, or our misreading?`}</p>${crop(e)}<p>${where(e)}</p><button class="plainbtn" id="n2">Another one</button>`;
      $('n2').onclick = sum;
    };
  };
  read(); sum();
}

// ---------- home and routing ----------
function viewHome() {
  const first = pages.find(p => p.image === 'emmd01_004' && p.side === 'R') || pages[0];
  main.innerHTML = `<h1>Two account books from a Maryland mill</h1>
<p>In 1856 the bookkeeper at Eakles Mill wrote down who took flour, who brought wheat, who made the barrels and who borrowed a bag. A second book picks up in 1877. Here you can read both in plain English, and see the original page beside every entry.</p>
<p><a href="#/page/${first.key}">Start on January 1, 1856</a></p>
<p class="soft">${L.images.length} of ${L.totalImages} scans read so far, ${entries.length} entries.</p>
<h2>A few curious finds</h2>${['The bag that came home', "William T. Buxton's private price", "Five months of a son's work"].map(t => L.finds.find(f => f.title === t)).filter(Boolean).map(findHtml).join('')}
<p style="margin-top:14px"><a href="#/finds">All the finds</a></p>`;
}
function viewMissing() { main.innerHTML = '<h1>That page is not here</h1><p>It may not have been read yet. <a href="#/pages">See the pages we have</a>.</p>'; }
const ROUTES = { '': viewHome, pages: viewPages, page: viewPage, people: viewPeople, person: viewPerson, totals: viewTotals, finds: viewFinds, world: viewWorld, words: viewWords, play: viewPlay };
let started = false;
function route() {
  const [name, a, b] = location.hash.replace(/^#\/?/, '').split('/');
  const tab = { page: 'pages', person: 'people' }[name] || name;
  document.querySelectorAll('nav[aria-label=Main] a').forEach(x => x.getAttribute('href') === '#/' + tab && tab ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  scrollTo(0, 0); (ROUTES[name] || viewMissing)(a, b);
  const h = main.querySelector('h1'); document.title = (name && h ? h.innerText.replace(/\s+/g, ' ') + ' | ' : '') + 'Eakles Mill';
  if (started && !b) main.focus({ preventScroll: true }); started = true;
}
addEventListener('hashchange', route); route();
