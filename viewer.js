'use strict';
// ---------- flip-book viewer ----------
// One spread per ledger page: plain-English entries on the left, the scan on the right.
// A cover or loose sheet scanned as one object is shown whole, with its two halves side by side.
const VIEWER_BOOKS = {
  emmd01: { endL: 'emmd01_002-L', endR: 'emmd01_002-R', endLabel: 'Front endpapers', backL: 'emmd01_283-L', backR: 'emmd01_283-R', backLabel: 'Back endpapers' },
  emmd02: { endL: 'emmd02_002-L', endR: 'emmd02_002-R', endLabel: 'Inside front cover and flyleaf' }
};
const viewerBooks = {};
function viewerBook(book) {
  if (viewerBooks[book]) return viewerBooks[book];
  const cfg = VIEWER_BOOKS[book] || {};
  const all = pages.filter(p => p.book === book);
  const ends = [cfg.endL, cfg.endR].filter(k => all.some(p => p.key === k));
  // Pages scanned before the endpapers (the outside of the front cover) come first, then the endpaper spread.
  const endAt = ends.length ? Math.min(...ends.map(k => all.findIndex(p => p.key === k))) : 0;
  const before = all.slice(0, endAt), after = all.slice(endAt).filter(p => !ends.includes(p.key));
  const raw = [...before, { endpaper: true, keys: ends, label: ends.length ? (cfg.endLabel || 'Inside front cover') : 'Inside front cover' }, ...after];
  const list = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    if (!p.endpaper && isWholeImage(p.image) && p.side === 'L' && raw[i + 1] && raw[i + 1].image === p.image && raw[i + 1].side === 'R') {
      const right = raw[i + 1];
      list.push({ ...p, whole: true, keys: [p.key, right.key], right, list: p.list.concat(right.list), flags: [].concat(p.flags || [], right.flags || []) });
      i++;
      continue;
    }
    list.push(p);
  }
  const back = [cfg.backL, cfg.backR].filter(k => all.some(p => p.key === k));
  if (back.length === 2) {
    const at = list.findIndex(p => p.key === back[0]);
    if (at >= 0 && list[at + 1] && list[at + 1].key === back[1]) {
      list.splice(at, 2, { endpaper: true, keys: back, label: cfg.backLabel || 'Back endpapers', key: back[0] });
    }
  }
  const months = [];
  list.forEach((p, i) => {
    if (p.endpaper) return;
    const label = monthName(p.month) || 'Undated pages';
    if (!months.length || months[months.length - 1].label !== label) months.push({ label, start: i });
  });
  const last = pages.filter(p => p.book === book).reduce((n, p) => Math.max(n, folioOf(p) || 0), 0);
  return viewerBooks[book] = { book, list, months, ends, lastFolio: last };
}
function spreadMark(item) {
  if (!item) return '';
  if (item.endpaper) return item.label;
  const folio = folioOf(item);
  if (folio == null) return pageLabel(item);
  return item.key === 'emmd01_027-L' ? '46 (?)' : String(folio);
}
const scanSrc = key => 'img/' + key + '.jpg';
const coverSrc = book => 'img/' + book + '_cover_small.jpg';

let V = null;
const viewerActive = () => !!V && V.root.isConnected;

function viewerShell(book) {
  return '<div class="viewer closed" id="viewer">' +
'<h1 class="viewer-title">' + esc(BOOKS[book].name) + '</h1>' +
'<div class="stage"><div id="book" class="book closed">' +
' <div class="spread" id="spread"></div>' +
' <button class="edge prev" id="edgePrev" aria-label="Previous page">‹</button>' +
' <button class="edge next" id="edgeNext" aria-label="Next page">›</button>' +
' <button type="button" class="zoom" id="zoomButton" aria-label="Zoom" aria-haspopup="dialog" title="Zoom" hidden><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg></button>' +
' <div id="sharedScroll" class="shared-scroll" role="scrollbar" aria-label="Scroll text and scan together" aria-controls="spread" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0" hidden><div class="shared-thumb"></div></div>' +
' <button class="cover" id="cover" aria-label="Open the book">' +
'  <span class="face"><img src="' + coverSrc(book) + '" alt="Front cover of ' + esc(BOOKS[book].name) + '"><span class="hint">Click to open</span></span>' +
'  <span class="face back" id="coverBack"></span>' +
' </button>' +
'</div></div>' +
'<div class="vfoot"><nav class="controls" aria-label="Book controls">' +
'<button data-need id="first" class="arrow" title="First page" aria-label="Skip to front of book">«</button>' +
'<button data-need id="prev" class="arrow" title="Previous page" aria-label="Previous page">‹</button>' +
'<input data-need id="scrub" type="range" min="0" value="0" aria-label="Go to page">' +
'<button data-need id="next" class="arrow" title="Next page" aria-label="Next page">›</button>' +
'<button data-need id="last" class="arrow" title="Last page" aria-label="Skip to back of book">»</button>' +
'<form data-need id="goto" class="page-picker" style="white-space:nowrap"><label for="pageInput">Page</label> <input id="pageInput" type="text" value="" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="pageList" aria-label="Page number or label" autocomplete="off" spellcheck="false"> <span id="total"></span><div id="pageList" class="page-list" role="listbox" aria-label="Pages" hidden></div></form>' +
'<details class="jump" data-need id="contents"><summary>Contents ▴</summary><div class="menu" id="menu"></div></details>' +
'<button id="closeBook" hidden>Close book</button>' +
'</nav>' +
'<p class="help">Use the page edges, arrow keys, Home and End, or swipe to turn pages. Select an entry on either side to highlight it.</p>' +
'</div></div>' +
'<div id="zoomOverlay" class="zoom-overlay" role="dialog" aria-modal="true" aria-label="Enlarged ledger scan" title="Click beside the scan or press Esc to return" hidden>' +
' <div id="zoomPanel" class="zoom-panel" tabindex="0"></div>' +
'</div>';
}

function fitViewer() {
  if (!V || !V.bookEl) return;
  const root = V.root, book = V.bookEl;
  if (!matchMedia('(min-width: 701px)').matches) {
    book.style.removeProperty('--h');
    return;
  }
  const before = book.getBoundingClientRect().height;
  const viewerEnd = root.getBoundingClientRect().bottom + window.scrollY;
  const available = window.innerHeight - (viewerEnd - before) - 12;
  book.style.setProperty('--h', Math.floor(Math.min(720, Math.max(320, available))) + 'px');
}

function viewViewer(book, index, eid, open) {
  document.querySelector('.wrap').classList.add('viewer-mode');
  main.innerHTML = viewerShell(book);
  const vb = viewerBook(book);
  V = { book, vb, root: $('viewer'), current: 0, opened: false, active: null, timer: null, openTimer: null, selected: null, want: eid || null, turn: 0 };
  V.bookEl = $('book');
  setupViewer();
  buildMenu();
  fitViewer();
  if (open) openAt(index, false); else showClosed(vb.list.findIndex(p => p.endpaper));
  fitViewer();
  document.title = BOOKS[book].name + ' | Eakle\'s Mill';
}
function leaveViewer() {
  if (!V) return;
  closeZoom(true);
  if ($('zoomOverlay')) $('zoomOverlay').remove();
  clearTimeout(V.timer); clearTimeout(V.openTimer);
  V.turn++;
  nearbyScans.clear();
  V = null;
  document.querySelector('.wrap').classList.remove('viewer-mode');
  document.body.classList.remove('zoom-open');
}

function routeBook(book) {
  if (!BOOKS[book]) return viewMissing();
  viewViewer(book, 0, null, false);
}
function routePage(key, eid) {
  const p = pages.find(x => x.key === key);
  if (!p) return viewMissing();
  const vb = viewerBook(p.book);
  const index = vb.list.findIndex(item => item.key === key || (item.keys && item.keys.includes(key)));
  let id = null;
  if (eid) {
    const e = p.list.find(x => x.id === eid);
    if (e) id = e.id;
  }
  if (viewerActive() && V.book === p.book && V.opened) {
    V.want = id;
    if (index === V.current) { applyWanted(); updateUrl(); return; }
    go(index, true);
    return;
  }
  viewViewer(p.book, index, id, true);
}

function spreadUrl() {
  if (!V.opened) return '#/book/' + V.book;
  const p = V.vb.list[V.current];
  const key = p.endpaper ? (p.keys[0] || V.vb.list[1].key) : p.key;
  return '#/page/' + key + (V.selected && !p.endpaper ? '/' + V.selected : '');
}
function updateUrl() {
  const u = spreadUrl();
  if (location.hash !== u) history.replaceState(null, '', u);
}

function imgTag(key, alt) {
  const src = scanSrc(key);
  return '<img draggable="false" src="' + src + '" data-src="' + src + '" alt="' + esc(alt) + '">';
}
function regions(p, half) {
  const H = L.dims[p.image][1];
  const side = half ? ' half-' + half.toLowerCase() : '';
  return p.list.map(e => {
    const top = e.box[1] / H * 100, h = Math.min(e.box[3], H - e.box[1]) / H * 100;
    return '<div class="region' + side + '" data-entry="' + esc(e.id) + '" style="top:' + top.toFixed(3) + '%;height:' + h.toFixed(3) + '%"></div>';
  }).join('');
}
function scanHTML(p, side) {
  if (p.whole) {
    const halves = p.keys.map(k => {
      const half = k.endsWith('-R') ? 'R' : 'L';
      const list = p.list.filter(e => e.page && e.page.key === k);
      return '<div class="scan-half">' + imgTag(k, 'Original scan of ' + k) + '</div>' + regions({ image: p.image, list }, half);
    }).join('');
    return '<div class="page ' + side + ' scan-page"><div class="scan-scroll"><div class="scan-wrap joined">' + halves + '</div></div></div>';
  }
  return '<div class="page ' + side + ' scan-page"><div class="scan-scroll"><div class="scan-wrap">' + imgTag(p.key, 'Original scan of ' + p.key) + regions(p) + '</div></div></div>';
}
function endScan(key, side) {
  if (!key) return '<div class="page ' + side + ' scan-page endpaper"><div class="scan-scroll"><div class="scan-wrap" style="height:100%;background:#e3dac3"></div></div></div>';
  return '<div class="page ' + side + ' scan-page endpaper"><div class="scan-scroll"><div class="scan-wrap">' + imgTag(key, 'Endpaper, ' + side + ' side') + '</div></div></div>';
}
// Locate the entry's own person in the plain-language sentence.
const NAME_TITLES = new Set(['dr','doctor','doc','mr','mrs','miss','ms','widow','wid','rev','capt','col','sir','the','old','young']);
const NAME_JOIN = new Set(['and','&']);
function normalizeNameToken(value) {
  const t=value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
  if(t==='&')return 'and';
  if(t==='company')return 'co';
  if(t==='brothers')return 'bros';
  return t;
}
function nameGapBlocked(gap, allowComma=false) {
  const g=gap.replace(/\[?\(\?\)\]?|\[\?\]/g,'');
  return (allowComma ? /[;:!?\n]/ : /[,;:!?\n]/).test(g);
}
function nameTokens(text) {
  const out = [];
  const re = /[\p{L}\p{M}]+|\d+|&/gu;
  let m;
  while ((m = re.exec(text))) {
    let value = m[0];
    
    out.push({ raw: value, t: normalizeNameToken(value), start:m.index, end:m.index+value.length });
  }
  for (let i=out.length-1;i>0;i--) {
    const a=out[i-1], b=out[i];
    if (b.t==='s' && /^['’]$/.test(text.slice(a.end,b.start))) out.splice(i,1);
  }
  return out;
}
function nameDistance(a,b,max) {
  if (Math.abs(a.length-b.length)>max) return max+1;
  let prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const cur=[i];
    for(let j=1;j<=b.length;j++)cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
    prev=cur;
  }
  return prev[b.length];
}
function nameSimilar(a,b) {
  if(a===b)return true;
  if(a.length<4 || b.length<4)return false;
  if(a+'s'===b || b+'s'===a)return true;
  const max=Math.min(a.length,b.length)>=7?2:1;
  return nameDistance(a,b,max)<=max;
}
const NAME_NICKS = [
 ['sarah','sary','sal','sally'],['nathaniel','nase','nace'],['michael','mekel'],
 ['benjamin','ben'],['william','wm','will','bill'],['nicholas','nick','nick','nicodemus','nic'],
 ['nicodemus','nic'],['charles','charley','charlie'],['edward','ed'],['thomas','tom','thos'],
 ['washington','wash'],['john','jno','jack'],['james','jas','jim'],['jeremiah','jerry'],['michael','michal','michel'],['samuel','sam'],
 ['joseph','joe','jos'],['jacob','jake'],['elizabeth','betsy','lizzy'],['mary','polly'],
 ['george','geog'],['henry','harry'],['robert','rob','bob'],['frederick','fred'],
 ['daniel','dan'],['abraham','abe'],['catherine','cathy'],['zarah'],['zachariah','zack']
];
function givenSimilar(a,b) {
  if(nameSimilar(a,b))return true;
  if(a.length===1 || b.length===1)return a[0]===b[0] && (true);
  if(NAME_NICKS.some(g=>g.includes(a)&&g.includes(b)))return true;
  return (a.length>=3 && b.length>=3 && (a.startsWith(b)||b.startsWith(a)));
}
function coreName(tokens) {
  let t=tokens.filter(x=>!NAME_JOIN.has(x));
  while(t.length>1 && NAME_TITLES.has(t[0]))t=t.slice(1);
  return t;
}
function findEntryName(e,text) {
  const tokens=nameTokens(text);
  const p=e.pid ? people[e.pid] : null;
  const raw=clean(e.person);
  const names=[raw];
  if(p)names.push(p.name,...(p.info ? [p.info.name,...(p.info.names||[])] : []),...p.spell);
  const candidates=[];
  const seen=new Set();
  function add(n,derived=false){
    const t=nameTokens(clean(n)).map(x=>x.t);
    if(!t.length)return;
    const key=(derived?'d:':'e:')+t.join(' ');
    if(!seen.has(key)){seen.add(key);candidates.push({t,derived});}
  }
  for(const n of names)add(n);
  for(const n of names){
    const c=clean(n);
    const before=c.split(',')[0].replace(/\s+(?:of|son of)\s+.*$/i,'');
    add(before,true);
  }

  const chosen=(start,end,kind)=>({start:tokens[start].start,end:tokens[end].end,kind});
  // First use names recorded for this person, ignoring case and punctuation.
  let best=null;
  for(const c of candidates){
    const ct=c.t;
    // Derived single words are too likely to identify a different person.
    if(c.derived && ct.length<2)continue;
    for(let i=0;i+ct.length<=tokens.length;i++){
      let ok=true;
      for(let j=0;j<ct.length;j++){
        if(tokens[i+j].t!==ct[j]){ok=false;break;}
        if(j && nameGapBlocked(text.slice(tokens[i+j-1].end,tokens[i+j].start),
          clean(e.person).includes(',') || ct.includes('and') || ct.includes('co'))){ok=false;break;}
        // A one-word name should not turn an ordinary lowercase word into a person link.
        if(ct.length===1 && !/^\p{Lu}/u.test(tokens[i+j].raw)){ok=false;break;}
      }
      if(!ok)continue;
      const start=tokens[i].start,end=tokens[i+ct.length-1].end;
      if(!best || start<best.start || (start===best.start && end>best.end))best={start,end,kind:'exact'};
    }
  }
  const exact=best;
  if(best && best.start===0)return best;
  best=null;

  // Then allow differences in initials, middle names, titles and spelling.
  const variants=candidates.map(c=>coreName(c.t)).filter(t=>t.length>=2);
  let scoreBest=0;
  for(const v of variants){
    const first=v[0],last=v[v.length-1];
    for(let i=0;i<tokens.length;i++){
      for(let len=2;len<=Math.min(v.length+3,7) && i+len<=tokens.length;len++){
        const j=i+len-1;
        if(len>2 && tokens.slice(i,j).some((x,k)=>nameGapBlocked(text.slice(x.end,tokens[i+k+1].start))))continue;
        if(nameGapBlocked(text.slice(tokens[j-1].end,tokens[j].start)))continue;
        const a=tokens[i],b=tokens[j];
        if(!/^\p{Lu}/u.test(a.raw)||!/^\p{Lu}/u.test(b.raw))continue;
        const middle=tokens.slice(i+1,j);
        if(middle.some(x=>!/^\p{Lu}/u.test(x.raw)&&x.t!=='and'))continue;
        const lastExact=b.t===last;
        const lastOk=lastExact || nameSimilar(last,b.t) || (last.length>=4 && b.t===last.replace(/s$/,'') ) || b.t===last+'s';
        if(!lastOk)continue;
        const firstExact=a.t===first;
        if(!firstExact && !givenSimilar(first,a.t))continue;
        // Reject added full middle names only when they conflict with recorded middle names.
        const vmiddle=v.slice(1,-1);
        const tmiddle=middle.map(x=>x.t).filter(x=>!NAME_JOIN.has(x));
        if(vmiddle.length && tmiddle.length && vmiddle[0][0]!==tmiddle[0][0] && !nameSimilar(vmiddle[0],tmiddle[0]))continue;
        let score=10+(lastExact?3:0)+(firstExact?3:0);
        // Prefer the subject at the beginning of the sentence.
        if(i===0 || (i<=2 && tokens.slice(0,i).every(x=>NAME_TITLES.has(x.t)||['on','the','same','account'].includes(x.t))))score+=4;
        score-=Math.abs(len-v.length)*0.1;
        if(score>scoreBest || (score===scoreBest && best && tokens[i].start===best.start && tokens[j].end>best.end)){
          scoreBest=score;best=chosen(i,j,'variant');
        }
      }
    }
  }
  if(exact){
    if(best && best.start<exact.start && best.end>best.start){
      const before=text.slice(0,best.start);
      if(!before.trim() || /^(?:on the same account,?\s*)$/i.test(before.trim()) || /^(?:dr\.?|mrs\.?|mr\.?|the)$/i.test(before.trim()))return best;
    }
    return exact;
  }
  if(best)return best;

  // A single surname or given name at the subject position is safe enough to use.
  for(const c of candidates){
    const v=coreName(c.t);
    if(!v.length)continue;
    let i=0;
    if(tokens.length>=3 && tokens[0].t==='on' && tokens[1].t==='the' && tokens[2].t==='same')i=4;
    while(i<tokens.length-1 && (NAME_TITLES.has(tokens[i].t)))i++;
    if(i>=tokens.length)continue;
    const x=tokens[i];
    if(!/^\p{Lu}/u.test(x.raw))continue;
    const last=v[v.length-1];
    if(last.length>=3 && (x.t===last || x.t===last+'s' || nameSimilar(last,x.t))){
      // Do not link only the surname when it belongs to a different full name.
      const prev=tokens[i-1];
      if(prev && !NAME_TITLES.has(prev.t) && /^\p{Lu}/u.test(prev.raw))continue;
      const next=tokens[i+1];
      if(next && /^\p{Lu}/u.test(next.raw) && /^\s+$/.test(text.slice(x.end,next.start)))continue;
      return chosen(i,i,'surname');
    }
  }
  return null;
}

function entrySentence(e) {
  const text=doubt(e.plain);
  const m=clean(e.person) ? findEntryName(e,text) : null;
  const seen=new Set();
  if(!m)return {found:false,html:withWords(text,seen)};
  const name=text.slice(m.start,m.end);
  let link;
  if(e.pid) {
    const inferred=/^\[.*\]$/.test(e.person||'');
    const title=inferred ? clean(e.person)+' (same account)' : '';
    link='<button class="w inline-person" data-person="'+esc(e.pid)+'"'+(title?' title="'+esc(title)+'"':'')+'>'+esc(name)+'</button>';
  } else {
    link='<span class="inline-person">'+esc(name)+'</span>';
  }
  const before=withWords(text.slice(0,m.start),seen);
  const after=withWords(text.slice(m.end),seen);
  return {found:true,html:before+link+after};
}

function entryHTML(e, seen) {
  const day = doubt(e.day) + (e.badDate && !e.date && !String(doubt(e.day)).includes('(?)') ? ' (?)' : '');
  const who = e.pid ? '<button class="w who" data-person="' + e.pid + '">' + showName(e) + '</button>' : '<span class="who">' + showName(e) + '</span>';
  const sentence = entrySentence(e);
  const fallback = sentence.found ? '' : who;
  const meta = day || fallback ? '<div class="meta"><span class="day">' + esc(day) + '</span>' + fallback + '</div>' : '';
  return '<div class="entry" data-entry="' + esc(e.id) + '" role="button" tabindex="0" aria-pressed="false">' +
    meta +
    '<p class="say">' + sentence.html + '</p>' +
    '<div class="more" hidden>' + more(e) + '</div></div>';
}
function pageNotes(p) {
  const flags = [].concat(p.flags || []);
  const world = L.history.filter(h => !h.timelineOnly && p.month && h.from <= p.month && p.month <= h.to);
  const head = [].concat(p.heading || []).map(h => doubt(h)).filter(Boolean);
  if (!flags.length && !world.length && !head.length) return '';
  return '<details class="page-note"><summary>Page notes' + (world.length ? ' and meanwhile' : '') + '</summary>' + (head.length ? '<p>Heading as written: ' + esc(head.join(' / ')) + '</p>' : '') + flags.map(f => '<p>' + esc(doubt(f)) + '</p>').join('') + world.map(h => '<p><b>Meanwhile: ' + esc(h.title) + '.</b> ' + esc(h.ledger) + ' ' + esc(h.history) + ' <span class="soft">' + esc(h.link) + '</span></p>').join('') + '</details>';
}
function pageHTML(i, side) {
  const p = V.vb.list[i];
  if (!p) return '<div class="page ' + side + '"></div>';
  if (p.endpaper) return side === 'left' ? endScan(p.keys[0], 'left') : endScan(p.keys[1], 'right');
  if (side === 'right') return scanHTML(p, 'right');
  const seen = new Set();
  const label = [monthName(p.month), pageLabel(p)].filter(Boolean).join(' · ');
  const folio = folioOf(p);
  return '<div class="page left"><div class="chapter">' + esc(label) + '</div><div class="text-scroll">' +
    (p.list.length ? p.list.map(e => entryHTML(e, seen)).join('') : '<p class="blank">No entries on this page.</p>') +
    pageNotes(p) + '</div><div class="num">' + esc(folio == null ? pageLabel(p) : (p.key === 'emmd01_027-L' ? '46 (?)' : String(folio))) + '</div></div>';
}

const nearbyScans = new Map();
function preloadScan(src) {
  let rec = nearbyScans.get(src);
  if (rec) return rec;
  const im = new Image();
  rec = { im };
  rec.ready = new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (im.decode) im.decode().then(() => resolve(im), () => resolve(im));
      else resolve(im);
    };
    im.addEventListener('load', finish, { once: true });
    im.addEventListener('error', () => { if (!settled) { settled = true; resolve(im); } }, { once: true });
    im.src = src;
    if (im.complete) finish();
  });
  nearbyScans.set(src, rec);
  return rec;
}
function revealScan(im) {
  if (!im || im.classList.contains('ready')) return;
  const src = im.getAttribute('src') || im.dataset.src;
  if (src && !im.getAttribute('src')) im.setAttribute('src', src);
  const show = () => { if (im.naturalWidth) im.classList.add('ready'); };
  if (src) preloadScan(src);
  // Already-complete scans, including cached ones, must stay visible.
  if (im.complete && im.naturalWidth > 0) { show(); return; }
  im.addEventListener('load', show, { once: true });
  queueMicrotask(() => { if (im.complete && im.naturalWidth > 0) show(); });
}
function loadNearby() {
  if (!V) return;
  const want = new Set();
  for (let i = V.current - 2; i <= V.current + 2; i++) {
    const p = V.vb.list[i]; if (!p) continue;
    if (p.endpaper || p.whole) p.keys.forEach(k => { if (k) want.add(scanSrc(k)); }); else want.add(scanSrc(p.key));
  }
  V.bookEl.querySelectorAll('.scan-page img').forEach(im => {
    const s = im.getAttribute('src') || im.dataset.src;
    if (s) want.add(s);
    revealScan(im);
  });
  want.forEach(preloadScan);
  [...nearbyScans.keys()].forEach(src => { if (!want.has(src)) nearbyScans.delete(src); });
}
function spreadScanSrcs(index) {
  const p = V.vb.list[index];
  if (!p) return [];
  if (p.endpaper || p.whole) return p.keys.filter(Boolean).map(scanSrc);
  return [scanSrc(p.key)];
}
function decodeScan(src) {
  return preloadScan(src).ready;
}

let shared, sharedThumb, scrollBook = null;
const scrollMax = e => Math.max(0, e.scrollHeight - e.clientHeight);
function syncScroll() {
  const a = $('spread').querySelector('.text-scroll');
  const b = $('spread').querySelector('.scan-page:not(.endpaper) .scan-scroll');
  scrollBook = null;
  shared.hidden = !(a && b);
  if (!a || !b) return;
  a.scrollTop = 0; b.scrollTop = 0;
  const last = new Map([[a, 0], [b, 0]]);
  let ratio = 0;
  function paint() {
    const track = shared.clientHeight;
    const h = Math.min(track, Math.max(36, track * Math.min(1, b.clientHeight / (b.scrollHeight || 1))));
    sharedThumb.style.height = h + 'px';
    sharedThumb.style.transform = 'translateY(' + (ratio * (track - h)) + 'px)';
    shared.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  }
  function set(r) {
    ratio = Math.max(0, Math.min(1, r));
    a.scrollTop = ratio * scrollMax(a); b.scrollTop = ratio * scrollMax(b);
    last.set(a, a.scrollTop); last.set(b, b.scrollTop); paint();
  }
  function setBoth(aTop, bTop) {
    a.scrollTop = Math.max(0, Math.min(scrollMax(a), aTop));
    b.scrollTop = Math.max(0, Math.min(scrollMax(b), bTop));
    ratio = scrollMax(a) ? a.scrollTop / scrollMax(a) : scrollMax(b) ? b.scrollTop / scrollMax(b) : 0;
    last.set(a, a.scrollTop); last.set(b, b.scrollTop); paint();
  }
  function link(src, dst) {
    src.addEventListener('scroll', () => {
      if (!V || V.active || !src.isConnected) return;
      if (Math.abs(src.scrollTop - last.get(src)) < 0.5) return;
      last.set(src, src.scrollTop);
      if (scrollMax(src) > 0) {
        ratio = src.scrollTop / scrollMax(src);
        dst.scrollTop = ratio * scrollMax(dst);
      }
      last.set(dst, dst.scrollTop); paint();
    }, { passive: true });
  }
  link(a, b); link(b, a);
  const scanImgs = [...b.querySelectorAll('img')];
  const onScanLoad = () => {
    if (scrollBook && scrollBook.a === a && a.isConnected) {
      if (!V || !V.selected || !revealSelection()) set(ratio);
    }
    paint();
  };
  scanImgs.forEach(scanImg => {
    scanImg.addEventListener('load', onScanLoad);
    if (scanImg.complete && scanImg.naturalWidth) onScanLoad();
  });
  scrollBook = { a, b, set, setBoth, paint, get: () => ratio };
  paint();
}
let scrollDrag = null;
function setupShared() {
  shared = $('sharedScroll'); sharedThumb = shared.firstElementChild;
  shared.addEventListener('pointerdown', e => {
    e.stopPropagation();
    if (!scrollBook || V.active) return;
    e.preventDefault();
    const track = shared.getBoundingClientRect(), thumb = sharedThumb.getBoundingClientRect();
    const offset = e.target === sharedThumb ? e.clientY - thumb.top : thumb.height / 2;
    scrollDrag = { offset, track };
    shared.setPointerCapture(e.pointerId);
    shared.focus({ preventScroll: true });
    if (e.target !== sharedThumb) scrollBook.set((e.clientY - track.top - offset) / (track.height - thumb.height));
  });
  shared.addEventListener('pointermove', e => {
    if (!scrollDrag || !scrollBook) return;
    scrollBook.set((e.clientY - scrollDrag.track.top - scrollDrag.offset) / (scrollDrag.track.height - sharedThumb.getBoundingClientRect().height));
  });
  shared.addEventListener('pointerup', () => scrollDrag = null);
  shared.addEventListener('pointercancel', () => scrollDrag = null);
  shared.addEventListener('wheel', e => {
    if (!scrollBook || V.active) return;
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? scrollBook.b.clientHeight : 1);
    scrollBook.set(scrollBook.get() + delta / (scrollMax(scrollBook.b) || 1));
  }, { passive: false });
  shared.addEventListener('keydown', e => {
    if (!scrollBook || V.active) return;
    const r = scrollBook.get(), steps = { ArrowDown: r + .1, ArrowUp: r - .1, PageDown: r + .3, PageUp: r - .3, Home: 0, End: 1 };
    if (e.key in steps) { e.preventDefault(); e.stopPropagation(); scrollBook.set(steps[e.key]); }
  });
}

function render() {
  $('spread').innerHTML = pageHTML(V.current, 'left') + pageHTML(V.current, 'right');
  loadNearby();
  syncScroll();
  $('zoomButton').hidden = !!V.vb.list[V.current].endpaper;
  if (!V.active) applyWanted();
}
function update() {
  const n = V.vb.list.length;
  V.root.querySelectorAll('[data-need]').forEach(e => e.style.visibility = V.opened ? 'visible' : 'hidden');
  $('closeBook').hidden = !V.opened;
  $('edgePrev').hidden = !V.opened || V.current === 0;
  $('edgeNext').hidden = !V.opened || V.current >= n - 1;
  $('first').disabled = $('prev').disabled = V.current === 0;
  $('last').disabled = $('next').disabled = V.current >= n - 1;
  const item = V.vb.list[V.current];
  $('scrub').value = V.current;
  if (!pickerOpen()) $('pageInput').value = item ? spreadMark(item) : '';
  $('total').textContent = 'of ' + V.vb.lastFolio;
  fitViewer();
  $('menu').querySelectorAll('button[data-i]').forEach(b => b.classList.toggle('current', V.opened && +b.dataset.i === V.current));
}
function finish() {
  if (!V) return;
  const flipping = !!V.active || !!V.timer;
  if (V.timer) { clearTimeout(V.timer); V.timer = null; }
  if (V.active) { V.active.remove(); V.active = null; }
  if (flipping) render();
}
function finishOpen() {
  if (!V || !V.opened) return;
  clearTimeout(V.openTimer); V.openTimer = null;
  V.bookEl.classList.remove('opening'); V.bookEl.classList.add('opened');
}
function showClosed(at) {
  V.opened = false; V.current = at ?? V.vb.list.findIndex(p => p.endpaper); V.selected = null;
  V.bookEl.classList.remove('opened', 'opening'); V.bookEl.classList.add('closed');
  V.root.classList.add('closed');
  render(); update(); updateUrl();
}
function openAt(target, animate) {
  V.opened = true; V.current = target; V.selected = null;
  V.root.classList.remove('closed');
  render();
  if (animate && animateOK()) {
    $('coverBack').innerHTML = pageHTML(target, 'left');
    loadNearby();
    V.bookEl.classList.add('opening');
    V.bookEl.classList.remove('closed');
    V.openTimer = setTimeout(finishOpen, 1100);
  } else {
    V.bookEl.classList.remove('closed', 'opening'); V.bookEl.classList.add('opened');
  }
  update(); updateUrl();
}
const animateOK = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
function closeBook() {
  if (!V) return;
  V.turn++;
  clearTimeout(V.openTimer); V.bookEl.classList.remove('opening');
  finish();
  showClosed();
  $('contents').removeAttribute('open');
  $('cover').focus({ preventScroll: true });
}
function go(i, keepWant) {
  if (!viewerActive() || !$('zoomOverlay').hidden) return;
  const book = V.bookEl;
  if (book.classList.contains('opening')) finishOpen();
  i = Math.max(0, Math.min(V.vb.list.length - 1, Math.floor(i)));
  if (!V.opened) { openAt(i, true); return; }
  if (V.active || V.timer) finish();
  if (!keepWant) V.want = null;
  V.selected = null;
  if (i === V.current) { update(); applyWanted(); updateUrl(); return; }
  const old = V.current, target = i;
  const token = ++V.turn;
  const startTurn = () => {
    if (!viewerActive() || !V.opened || V.turn !== token) return;
    V.current = target; update();
    if (!animateOK()) { render(); updateUrl(); return; }
    const forward = target > old;
    const leaf = document.createElement('div'); leaf.className = 'flip';
    if (forward) {
      leaf.innerHTML = '<div class="face">' + pageHTML(old, 'right') + '</div><div class="face back">' + pageHTML(target, 'left') + '</div>';
      $('spread').innerHTML = pageHTML(old, 'left') + pageHTML(target, 'right');
    } else {
      leaf.innerHTML = '<div class="face">' + pageHTML(target, 'right') + '</div><div class="face back">' + pageHTML(old, 'left') + '</div>';
      $('spread').innerHTML = pageHTML(target, 'left') + pageHTML(old, 'right');
    }
    shared.hidden = true; scrollBook = null; $('zoomButton').hidden = true;
    book.insertBefore(leaf, $('edgePrev')); V.active = leaf;
    loadNearby();
    leaf.animate([{ transform: forward ? 'rotateY(0deg)' : 'rotateY(-180deg)' }, { transform: forward ? 'rotateY(-180deg)' : 'rotateY(0deg)' }], { duration: 550, easing: 'ease-in-out', fill: 'forwards' });
    V.timer = setTimeout(() => { finish(); updateUrl(); }, 570);
    updateUrl();
  };
  const srcs = [...new Set([...spreadScanSrcs(old), ...spreadScanSrcs(target)])];
  Promise.all(srcs.map(decodeScan)).then(startTurn, startTurn);
}
const vnext = () => { if (!V) return; V.opened ? go(V.current + 1) : openAt(V.vb.list.findIndex(p => p.endpaper), true); };
const vprev = () => { if (V && V.opened) go(V.current - 1); };

function pickerOpen() {
  const list = $('pageList');
  return !!(list && !list.hidden);
}
function pageChoices() {
  return V.vb.list.map((item, i) => {
    const mark = spreadMark(item);
    const note = item.endpaper ? '' : (monthName(item.month) || '');
    const label = item.endpaper ? (item.label || 'Endpaper') : pageLabel(item);
    return { i, mark, note, words: [mark, label, note, item.endpaper ? 'endpaper' : ''].join(' ').toLowerCase() };
  });
}
function filteredChoices(query) {
  const q = String(query || '').trim().toLowerCase();
  const all = pageChoices();
  if (!q) return all;
  return all.filter(c => c.words.includes(q) || c.mark.toLowerCase().startsWith(q));
}
function bestChoice(query, choices) {
  const q = String(query || '').trim().toLowerCase();
  if (!choices.length) return null;
  if (!q) return choices.find(c => c.i === V.current) || choices[0];
  return choices.find(c => c.mark.toLowerCase() === q)
    || choices.find(c => c.mark.toLowerCase().startsWith(q))
    || choices[0];
}
function placePicker() {
  const list = $('pageList'), input = $('pageInput');
  if (!list || list.hidden || !input) return;
  const box = input.getBoundingClientRect();
  const space = Math.max(120, box.top - 12);
  list.style.maxHeight = Math.min(360, space) + 'px';
  list.style.left = 'auto';
  list.style.right = '0';
  const rect = list.getBoundingClientRect();
  if (rect.left < 8) {
    list.style.left = '0';
    list.style.right = 'auto';
  }
  if (list.getBoundingClientRect().right > window.innerWidth - 8) {
    list.style.left = 'auto';
    list.style.right = '0';
  }
}
function renderPicker(scrollCurrent) {
  const list = $('pageList'), input = $('pageInput');
  if (!list || !input || !V) return;
  const query = V.pickerQuery;
  const choices = filteredChoices(query == null ? '' : query);
  V.pickerChoices = choices;
  if (V.pickerActive == null || V.pickerActive >= choices.length) {
    const at = choices.findIndex(c => c.i === V.current);
    V.pickerActive = at >= 0 ? at : 0;
  }
  if (!choices.length) {
    list.innerHTML = '<div class="page-list-empty">No matching pages</div>';
    input.removeAttribute('aria-activedescendant');
  } else {
    list.innerHTML = choices.map((c, n) => '<div class="page-option' + (c.i === V.current ? ' current' : '') + (n === V.pickerActive ? ' active' : '') + '" role="option" id="pageOpt' + c.i + '" data-i="' + c.i + '" aria-selected="' + (c.i === V.current ? 'true' : 'false') + '"><span>' + esc(c.mark) + '</span><span>' + esc(c.note) + '</span></div>').join('');
    input.setAttribute('aria-activedescendant', 'pageOpt' + choices[V.pickerActive].i);
  }
  placePicker();
  const focus = list.querySelector(scrollCurrent ? '.current' : '.active') || list.querySelector('.active');
  if (focus) focus.scrollIntoView({ block: 'nearest' });
}
function openPicker() {
  if (!V || !V.opened || !$('pageList')) return;
  V.pickerQuery = null;
  V.pickerActive = null;
  $('pageList').hidden = false;
  $('pageInput').setAttribute('aria-expanded', 'true');
  $('pageInput').value = spreadMark(V.vb.list[V.current]);
  renderPicker(true);
}
function closePicker(restore) {
  const list = $('pageList'), input = $('pageInput');
  if (list) list.hidden = true;
  if (input) {
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    if (restore && V && V.vb) input.value = spreadMark(V.vb.list[V.current]);
  }
  if (V) { V.pickerQuery = null; V.pickerActive = null; V.pickerChoices = null; }
}
function choosePage(i) {
  closePicker(false);
  if (!V) return;
  if (!V.opened) openAt(i, true);
  else go(i);
  if ($('pageInput')) $('pageInput').value = spreadMark(V.vb.list[V.current]);
}
function buildMenu() {
  const menu = $('menu');
  const add = (title, items) => {
    if (!items.length) return;
    const h = document.createElement('h2'); h.textContent = title; menu.append(h);
    items.forEach(it => {
      const b = document.createElement('button');
      b.dataset.i = it.i; if (it.eid) b.dataset.eid = it.eid;
      b.innerHTML = '<span>' + esc(it.label) + '</span><span>' + esc(it.note ?? it.i) + '</span>';
      b.onclick = () => {
        $('contents').removeAttribute('open');
        V.want = it.eid || null;
        if (!V.opened) openAt(it.i, true);
        else if (it.i === V.current) { applyWanted(); updateUrl(); }
        else go(it.i, true);
      };
      menu.append(b);
    });
  };
  add('Months', [{ label: spreadMark(V.vb.list[0]), i: 0, note: spreadMark(V.vb.list[0]) }, ...V.vb.months.map(m => ({ label: m.label, i: m.start, note: spreadMark(V.vb.list[m.start]) }))]);
  const finds = L.finds.filter(f => f.entries.some(k => byId[k] && byId[k].page.book === V.book));
  add('Curious finds', finds.map(f => {
    const k = f.entries.find(k => byId[k] && byId[k].page.book === V.book);
    const e = byId[k], p = e.page;
    const i = V.vb.list.findIndex(item => item.key === p.key || (item.keys && item.keys.includes(p.key)));
    return { label: f.title, i, eid: e.id, note: monthName(p.month) || pageLabel(p) };
  }).filter(x => x.i >= 0));
}

function clearSelection() {
  $('spread').querySelectorAll('.selected').forEach(e => { e.classList.remove('selected'); if (e.matches('.entry')) e.setAttribute('aria-pressed', 'false'); });
  $('spread').querySelectorAll('.more').forEach(m => m.hidden = true);
  V.selected = null;
}
function selectEntry(hit, force) {
  const spread = $('spread');
  const was = !force && hit && hit.closest('.selected');
  clearSelection();
  if (!hit || was) { updateUrl(); return; }
  const id = hit.dataset.entry;
  const entry = spread.querySelector('.entry[data-entry="' + CSS.escape(id) + '"]');
  const region = spread.querySelector('.region[data-entry="' + CSS.escape(id) + '"]');
  if (!entry || !region) return;
  entry.classList.add('selected'); region.classList.add('selected'); entry.setAttribute('aria-pressed', 'true');
  entry.querySelector('.more').hidden = false;
  V.selected = id;
  updateUrl();
  if (!scrollBook) return;
  revealSelection();
}
function revealSelection() {
  if (!V || !V.selected || !scrollBook) return false;
  const { a, b } = scrollBook;
  const entry = $('spread').querySelector('.entry[data-entry="' + CSS.escape(V.selected) + '"]');
  const region = $('spread').querySelector('.region[data-entry="' + CSS.escape(V.selected) + '"]');
  if (!entry || !region) return false;

  function interval(el, c) {
    const r = el.getBoundingClientRect(), cr = c.getBoundingClientRect();
    const max = scrollMax(c), height = c.clientHeight;
    const top = r.top - cr.top - c.clientTop + c.scrollTop;
    const bottom = top + r.height;
    const clamp = x => Math.max(0, Math.min(max, x));
    const pad = r.height + 16 <= height ? 8 : 0;
    if (r.height > height) {
      const start = clamp(top);
      return { lo: start, hi: start, top, bottom, height, max };
    }
    return { lo: clamp(bottom - height + pad), hi: clamp(top - pad), top, bottom, height, max };
  }
  function visible(x, c) {
    if (x.bottom - x.top > x.height + 1)
      return Math.abs(c.scrollTop - x.lo) <= 1;
    return x.top >= c.scrollTop - 1 && x.bottom <= c.scrollTop + x.height + 1;
  }
  const t = interval(entry, a), s = interval(region, b);
  if (visible(t, a) && visible(s, b)) return true;

  const cur = scrollBook.get();
  let lo = 0, hi = 1;
  for (const x of [t, s]) {
    if (x.max) {
      lo = Math.max(lo, x.lo / x.max);
      hi = Math.min(hi, x.hi / x.max);
    }
  }
  const comfortable = x => (x.lo + x.hi) / 2;
  if (lo <= hi) {
    const desired = [t, s].filter(x => x.max).map(x => comfortable(x) / x.max);
    const target = desired.length ? desired.reduce((n, x) => n + x, 0) / desired.length : cur;
    scrollBook.set(Math.max(lo, Math.min(hi, target)));
  } else {
    // Keep both selected areas visible when a shared scroll ratio cannot do so.
    scrollBook.setBoth(
      visible(t, a) ? a.scrollTop : comfortable(t),
      visible(s, b) ? b.scrollTop : comfortable(s)
    );
  }
  return true;
}
function applyWanted() {
  if (!V || !V.want) return;
  const entry = $('spread').querySelector('.entry[data-entry="' + CSS.escape(V.want) + '"]');
  if (!entry) return; // not on this spread yet (for example mid-flip)
  V.want = null;
  selectEntry(entry, true);
}

let zoomSaved = null;
function closeZoom(silent) {
  const overlay = $('zoomOverlay');
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  $('zoomPanel').innerHTML = '';
  if (zoomSaved && zoomSaved.placeholder && zoomSaved.placeholder.isConnected) zoomSaved.placeholder.replaceWith(overlay);
  else overlay.remove();
  document.body.classList.remove('zoom-open');
  if (zoomSaved) {
    zoomSaved.inert.forEach(el => el.inert = false);
    const { a, b, at, bt, button } = zoomSaved;
    if (a.isConnected) a.scrollTop = at;
    if (b.isConnected) b.scrollTop = bt;
    if (!silent && button.isConnected) button.focus({ preventScroll: true });
  }
  zoomSaved = null;
}

function setupViewer() {
  const book = V.bookEl;
  setupShared();
  $('cover').addEventListener('click', () => { if (V && !V.opened) openAt(V.vb.list.findIndex(p => p.endpaper), true); });
  $('cover').addEventListener('transitionend', e => {
    if (V && e.target === $('cover') && e.propertyName === 'transform' && book.classList.contains('opening')) finishOpen();
  });
  book.addEventListener('transitionend', e => {
    if (!V || V.bookEl !== book || e.target !== book || e.propertyName !== 'width') return;
    fitViewer();
    if (V.selected) revealSelection();
  });
  $('closeBook').addEventListener('click', closeBook);
  $('next').onclick = $('edgeNext').onclick = vnext;
  $('prev').onclick = $('edgePrev').onclick = vprev;
  $('first').onclick = () => go(0);
  $('last').onclick = () => go(V.vb.list.length - 1);
  $('scrub').min = 0;
  $('scrub').max = V.vb.list.length - 1;
  $('total').textContent = 'of ' + V.vb.lastFolio;
  $('scrub').addEventListener('change', e => go(+e.target.value));
  $('goto').addEventListener('submit', e => {
    e.preventDefault();
    const choices = V.pickerChoices || filteredChoices($('pageInput').value);
    const active = pickerOpen() && V.pickerActive != null ? choices[V.pickerActive] : null;
    const typed = V.pickerQuery == null ? '' : $('pageInput').value;
    const choice = (typed.trim() ? bestChoice(typed, filteredChoices(typed)) : null) || active;
    if (choice) choosePage(choice.i);
    else closePicker(true);
  });
  $('pageInput').addEventListener('focus', () => openPicker());
  $('pageInput').addEventListener('click', () => { if (!pickerOpen()) openPicker(); });
  $('pageInput').addEventListener('input', () => {
    if (!pickerOpen()) openPicker();
    V.pickerQuery = $('pageInput').value;
    V.pickerActive = 0;
    renderPicker(false);
  });
  $('pageInput').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!pickerOpen()) openPicker();
      const n = (V.pickerChoices || []).length;
      if (!n) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      V.pickerActive = Math.max(0, Math.min(n - 1, (V.pickerActive == null ? 0 : V.pickerActive) + step));
      renderPicker(false);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      $('goto').requestSubmit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePicker(true);
    }
  });
  $('pageList').addEventListener('mousedown', e => e.preventDefault());
  $('pageList').addEventListener('click', e => {
    const opt = e.target.closest('[data-i]');
    if (opt) choosePage(+opt.dataset.i);
  });

  let start = null, swiped = false;
  book.addEventListener('pointerdown', e => { start = { x: e.clientX, y: e.clientY }; swiped = false; });
  book.addEventListener('pointerup', e => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y; start = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) { swiped = true; dx < 0 ? vnext() : vprev(); }
  });
  book.addEventListener('pointercancel', () => start = null);
  book.addEventListener('click', e => { if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);

  $('spread').addEventListener('click', e => {
    if (!V || V.active || book.classList.contains('opening')) return;
    if (e.target.closest('[data-word],[data-person],.inline-person,summary,a')) return;
    if (e.target.closest('.more')) return;
    if (window.getSelection && String(window.getSelection())) return;
    const hit = e.target.closest('#spread .entry[data-entry],#spread .region[data-entry]');
    if (!hit && e.target.closest('#spread .page-note')) return;
    selectEntry(hit);
  });
  $('spread').addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.entry[data-entry]')) { e.preventDefault(); selectEntry(e.target); }
  });

  const zb = $('zoomButton');
  zb.addEventListener('pointerdown', e => e.stopPropagation());
  zb.addEventListener('pointerup', e => e.stopPropagation());
  zb.addEventListener('click', e => {
    e.stopPropagation();
    if (!V || V.active || !V.opened || book.classList.contains('opening')) return;
    const a = $('spread').querySelector('.text-scroll'), b = $('spread').querySelector('.scan-page:not(.endpaper) .scan-scroll');
    if (!b) return;
    const overlay = $('zoomOverlay'), panel = $('zoomPanel');
    // Move the overlay out of the site wrapper so making that wrapper inert does not disable the overlay.
    const placeholder = document.createComment('zoom overlay');
    overlay.replaceWith(placeholder);
    document.body.append(overlay);
    const inert = [...document.body.children].filter(el => el !== overlay && el.tagName !== 'SCRIPT' && !el.inert);
    zoomSaved = { a: a || b, b, at: a ? a.scrollTop : 0, bt: b.scrollTop, button: zb, inert, placeholder };
    const clone = b.firstElementChild.cloneNode(true);
    clone.querySelectorAll('img[data-src]').forEach(im => { if (!im.getAttribute('src')) im.setAttribute('src', im.dataset.src); revealScan(im); });
    let highlighted = null;
    clone.querySelectorAll('.region').forEach(r => {
      const selected = V.selected != null && r.dataset.entry === String(V.selected);
      r.classList.toggle('selected', selected);
      if (selected) highlighted = r;
    });
    panel.replaceChildren(clone);
    const ratio = scrollMax(b) ? b.scrollTop / scrollMax(b) : 0;
    overlay.hidden = false;
    document.body.classList.add('zoom-open');
    inert.forEach(el => el.inert = true);
    const positionZoom = () => {
      if (highlighted && highlighted.isConnected) {
        // Use layout offsets so the opening animation does not affect the position.
        const top = highlighted.offsetTop + clone.offsetTop;
        panel.scrollTop = Math.max(0, top - Math.max(0, (panel.clientHeight - highlighted.offsetHeight) / 2));
      } else {
        panel.scrollTop = ratio * scrollMax(panel);
      }
    };
    positionZoom();
    clone.querySelectorAll('img').forEach(zoomImage => {
      if (!zoomImage.complete || !zoomImage.naturalWidth) {
        zoomImage.addEventListener('load', () => {
          if (!overlay.hidden && clone.isConnected) positionZoom();
        }, { once: true });
      }
    });
    panel.focus({ preventScroll: true });
  });
  const overlay = $('zoomOverlay');
  let zoomDown = null;
  const close = document.createElement('button');
  close.type = 'button'; close.id = 'zoomClose'; close.className = 'zoom-close';
  close.setAttribute('aria-label', 'Close zoom'); close.title = 'Close zoom';
  close.textContent = '×';
  overlay.append(close);
  overlay.addEventListener('pointerdown', e => { zoomDown = {target:e.target, button:e.button}; e.stopPropagation(); });
  overlay.addEventListener('pointerup', e => e.stopPropagation());
  overlay.addEventListener('pointercancel', () => { zoomDown = null; });
  overlay.addEventListener('click', e => {
    e.stopPropagation();
    const down = zoomDown; zoomDown = null;
    if (e.target.closest('#zoomClose')) {
      if (!down || (down.button === 0 && down.target.closest && down.target.closest('#zoomClose'))) closeZoom();
    } else if (e.target === overlay && down && down.button === 0 && down.target === overlay) closeZoom();
  });
}

addEventListener('resize', () => {
  if (!V || !viewerActive()) return;
  fitViewer();
  if (scrollBook) {
    if (V.selected) revealSelection();
    else scrollBook.set(scrollBook.get());
    scrollBook.paint();
  }
});
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    if (!V || !viewerActive()) return;
    fitViewer();
    if (V.selected) revealSelection();
  });
}
document.addEventListener('keydown', e => {
  if (!viewerActive()) return;
  const overlay = $('zoomOverlay');
  if (!overlay.hidden) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeZoom(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      (document.activeElement === $('zoomClose') ? $('zoomPanel') : $('zoomClose')).focus({ preventScroll: true });
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'zoomClose') {
      e.preventDefault(); e.stopImmediatePropagation(); closeZoom(); return;
    }
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) {
      e.preventDefault();
      const panel = $('zoomPanel');
      const step = e.key.startsWith('Arrow') ? 60 : panel.clientHeight * .85;
      if (e.key === 'Home') panel.scrollTop = 0;
      else if (e.key === 'End') panel.scrollTop = scrollMax(panel);
      else panel.scrollTop += (['ArrowUp', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey)) ? -step : step;
    }
    e.stopPropagation();
    return;
  }
  if ($('card').open) return;
  if (e.target.matches('input,select,textarea')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); vnext(); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); vprev(); }
  if (e.key === 'Home' || e.key === 'End') {
    if (e.target.closest('#sharedScroll')) return;
    e.preventDefault();
    go(e.key === 'Home' ? 0 : V.vb.list.length - 1);
  }
  if (e.key === 'Escape') {
    if (pickerOpen()) { e.preventDefault(); closePicker(true); }
    $('contents').removeAttribute('open');
  }
}, true);
document.addEventListener('click', e => {
  if (!viewerActive()) return;
  const c = $('contents');
  if (c && !c.contains(e.target)) c.removeAttribute('open');
  const picker = $('goto');
  if (pickerOpen() && picker && !picker.contains(e.target)) closePicker(true);
});

route();
