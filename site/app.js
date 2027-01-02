{
'use strict';
const HOUR = 36e5, DAY = 24 * HOUR, TZ = 'Asia/Kolkata', STORES = ['Steam', 'Xbox', 'PlayStation', 'Epic'];
const $ = id => document.getElementById(id);
/** Makes an element. Text from stores always goes in as text, never as code. */
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== false && v !== '') k.startsWith('on') ? e.addEventListener(k.slice(2), v) : e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.flat().filter(x => x !== null && x !== undefined && x !== false && x !== ''));
  return e;
};
const icon = id => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.append(u); s.setAttribute('aria-hidden', 'true'); return s; };
const web = u => /^https:\/\//.test(u || '') ? u : '';
const img = (src, spare) => { if (!web(src)) return null; const i = el('img', { src, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' }); i.onerror = () => { if (spare && i.src !== spare) i.src = spare; else i.remove(); }; return i; };
const out = { target: '_blank', rel: 'noopener' };

const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const price = (n, cur) => cur === 'USD' ? '$' + n.toFixed(2) : inr(n);
const say = (t, o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(t);
const day = t => say(t, { day: 'numeric', month: 'short' });
const moment = t => day(t) + ', ' + say(t, { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase().replace(/^0/, '');
const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const left = (t, now = Date.now()) => { const h = Math.floor((t - now) / HOUR); return h < 1 ? 'under 1 hour' : h < 48 ? many(h, 'hour') : many(Math.floor(h / 24), 'day'); };
const short = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'K' : String(n);
const KIND = { keep: 'Yours to keep', dlc: 'Free add-on, needs the main game', plus: 'With PS Plus', play: 'Free to play for a few days' };
const tier = off => off >= 90 ? ['t4', 'Legendary'] : off >= 75 ? ['t3', 'Mythic'] : off >= 50 ? ['t2', 'Rare'] : ['t1', 'Common'];

try { localStorage.removeItem('lt-deals'); } catch { /* an older page kept points here */ }

/* ---------------------------------------------------------------- free games */

let home = { free: [], sales: [], videos: [], posts: [], news: [], at: 0 }, shop = { deals: [], top: [], cheap: [], at: 0, rate: 90 };
const live = f => f.start <= Date.now() && (f.end ? f.end > Date.now() : Date.now() - f.since < 3 * DAY);
/* The slideshow: what is free now, what comes next, and last the channel itself. It is drawn from data/home.json, so a new game comes in and an old one drops out by itself.
   The thin line under the small picture is the timer: when it is full, the next slide comes. */
const show = $('free'), slides = $('slides'), rail = $('rail'), arts = $('arts'), host = $('host');
let reel = [], cur = 0, made = '';
const several = f => f.type === 'plus' || f.type === 'play';               // one offer with more than one game in it
const nameOf = f => f.type === 'plus' ? f.event : f.type === 'play' ? 'Free Play Days' : f.title;
const DO = { keep: 'Claim it free', dlc: 'Get the add-on', plus: 'See the games', play: 'Play it free' };

function line() {
  const now = Date.now(), on = home.free.filter(live), has = on.some(f => f.type === 'keep');
  const place = f => live(f) ? { keep: 0, play: 1, plus: 2, dlc: 5 }[f.type] : f.type === 'keep' ? (has ? 3 : 0.5) : 4;
  return [...on, ...home.free.filter(f => f.start > now)].sort((a, b) => place(a) - place(b) || (live(a) ? (b.worth || 0) - (a.worth || 0) : a.start - b.start)).slice(0, 24);
}
function slide(f, i) {
  const on = live(f), to = on ? f.end : f.start, name = nameOf(f), art = (f.posters || []).filter(web);
  const kind = f.type === 'plus' ? (on ? 'Free with PS Plus' : 'Coming next with PS Plus') : on ? (f.type === 'dlc' ? `Free add-on on ${f.store}. Needs the main game.` : `Free on ${f.store}. ${KIND[f.type]}.`) : `Next free game on ${f.store}`;
  const after = f.type === 'plus' ? 'You need a PS Plus membership for these.' : on && f.store === 'Epic' && !home.free.some(x => x.store === 'Epic' && x.start > Date.now()) ? 'The next free game comes right after it.' : '';
  return el('div', { class: 'slide' + (on ? '' : ' soon') },
    el('div', { class: 'now' },
      el('p', { class: 'kind' }, kind),
      el(i ? 'h2' : 'h1', { id: !i && 'heroTitle', class: 'big' + (name.length > 22 ? ' long' : '') }, name),
      several(f) ? el('p', { class: 'games' }, f.title) : f.worth ? el('p', { class: 'worth' }, 'Normal price ', el('b', {}, inr(f.worth))) : null,
      !to || f.dateOnly ? null
        : el('div', { class: 'clock', role: 'timer', 'data-to': to, 'aria-label': (on ? 'Claim before ' : 'Free from ') + moment(to) }, ['days', 'hours', 'min', 'sec'].map(u => el('div', {}, el('b', { 'data-u': u }, '0'), el('small', {}, u)))),
      el('div', { class: 'two' }, to && f.dateOnly ? el('p', { class: 'date' }, el('small', {}, on ? 'Last day' : 'Starts'), el('b', {}, day(to))) : null, el('a', { class: 'btn', href: web(f.link), ...out }, on || several(f) ? DO[f.type] : 'See it on the store')),
      el('p', { class: 'then' }, to && !f.dateOnly ? [on ? 'Claim before ' : 'Free from ', el('b', {}, moment(to) + ' India time'), '. '] : '', after)),
    f.type !== 'keep' && art.length ? el('div', { class: 'posters' + (art.length === 1 ? ' solo' : '') }, art.map(u => img(u))) : null);
}
/** The big picture behind a slide is only loaded when its turn is near. */
function paint(i) {
  const a = arts.children[i], f = reel[i]; if (!a || a.firstChild) return;
  if (!f) { const w = covers(); if (w) a.append(w); return; }
  const wide = web(f.hero), p = img(wide || f.img || (f.posters || [])[0]); if (!p) return;
  p.loading = 'eager'; if (!i) p.fetchPriority = 'high'; if (!wide) a.classList.add('soft'); a.append(p);
}
const clean = t => t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/#\w+/g, '').replace(/\s+/g, ' ').trim();
const pic = (id, size) => `https://i.ytimg.com/vi/${id}/${size}.jpg`, cover = v => img(pic(v.id, !v.short ? 'hq720' : v.own ? 'oardefault' : 'oar2'), pic(v.id, 'hqdefault'));
/** The newest video, under the buttons of the channel slide. It comes from the channel, so a new upload shows up by itself. */
function deck() {
  const v = [...home.videos].sort((a, b) => b.at - a.at)[0], a = $('fresh'); a.hidden = !v; if (!v || a.dataset.id === v.id) return; a.dataset.id = v.id;
  a.href = 'https://www.youtube.com/watch?v=' + v.id; a.replaceChildren(el('span', { class: 'pic' + (v.short && !v.own ? ' frame' : '') }, cover(v), icon('play')), el('span', {}, el('small', {}, 'Newest video'), el('b', {}, clean(v.title))));
}
/** The wall behind it: his own video covers in four slow columns. */
function covers() {
  const ids = (home.wall || []).filter(x => /^[\w-]{11}$/.test(x)); if (!ids.length) return null;
  while (ids.length < 28) ids.push(...ids.slice(0, 28 - ids.length));
  return el('div', { class: 'wall' }, [0, 1, 2, 3].map(c => el('div', {}, ids.slice(0, 28).filter((_, i) => i % 4 === c).map(id => { const i = img(pic(id, 'mqdefault')); i.loading = 'eager'; return i; }))));
}
function go(i, d = 1) {
  const n = reel.length + 1, was = cur; cur = (i + n) % n; show.style.setProperty('--d', d); void show.offsetWidth;
  [...slides.children].forEach((s, k) => { s.classList.toggle('on', k === cur); s.classList.toggle('gone', k === was && k !== cur); s.inert = k !== cur; });
  [...arts.children].forEach((s, k) => s.classList.toggle('on', k === cur));
  [...rail.children].forEach((s, k) => { s.classList.remove('on'); s.removeAttribute('aria-current'); if (k === cur) { void s.offsetWidth; s.classList.add('on'); s.setAttribute('aria-current', 'true'); } });
  paint(cur); paint((cur + 1) % n);
  const t = rail.children[cur]; if (t) rail.scrollTo({ left: t.offsetLeft - (rail.clientWidth - t.clientWidth) / 2, behavior: 'smooth' });
}
function hero() {
  const list = line(), sign = JSON.stringify(list.map(f => [f.key, live(f), f.end, f.title, f.hero, f.img, f.posters])); if (sign === made) return;
  const key = reel[cur]?.key, first = !made; made = sign; reel = list;
  const none = el('div', { class: 'slide' }, el('div', { class: 'now' }, el('h1', { id: 'heroTitle', class: 'big' }, 'Nothing free this hour'), el('p', { class: 'games' }, 'The next one shows here the moment it goes live. The deals below are running now.')));
  const tile = (i, pic, tag, name, soon, glow) => el('button', { type: 'button', class: soon && 'soon', title: name, 'aria-label': `Show ${name}, ${tag}`, onclick: () => go(i, i < cur ? -1 : 1) }, el('span', { class: 'slab' }, el('span', { class: 'back' }, glow), el('span', { class: 'pic' }, pic), el('span', { class: 'pane' }, el('small', {}, tag), el('b', {}, name)), el('em')));
  slides.replaceChildren(...(list.length ? list.map(slide) : [none]), host);
  arts.replaceChildren(...(list.length ? list : [0]).map(() => el('div', { class: 'art' })), el('div', { class: 'art den' }));
  rail.replaceChildren(...list.map((f, i) => tile(i, f.type === 'plus' && (f.posters || []).length > 2 ? f.posters.slice(0, 3).map(u => img(u)) : img(f.img || f.hero || (f.posters || [])[0]), live(f) ? (f.type === 'dlc' ? 'Free add-on' : 'Free now') : 'From ' + day(f.start), nameOf(f), !live(f), img(f.img || f.hero || (f.posters || [])[0]))), ...(list.length ? [tile(list.length, el('img', { src: 'img/logo.webp', alt: '' }), 'The channel', 'Loading Troubles')] : []));
  if (!list.length) reel = [{ key: '' }]; $('ctl').hidden = !list.length; belt.style.setProperty('--n', rail.children.length); measure();
  cur = first ? 0 : Math.max(0, reel.findIndex(f => f.key === key)); go(cur); tick();
}
function tick() {
  for (const c of document.querySelectorAll('.clock[data-to]')) {
    const s = Math.floor((c.dataset.to - Date.now()) / 1000); if (s < 0) { if (c.closest('#scene')) { launches(); continue; } hero(); pass(); return; }
    const v = { days: s / 86400, hours: s / 3600 % 24, min: s / 60 % 60, sec: s % 60 };
    for (const b of c.querySelectorAll('[data-u]')) { const t = String(Math.floor(v[b.dataset.u])).padStart(b.dataset.u === 'days' ? 1 : 2, '0'); if (b.textContent !== t) b.textContent = t; }
  }
}
// It waits while you point at a button, use the keyboard in it, look at another tab or scroll away. The pause button stops it for good.
const calm = { stop: matchMedia('(prefers-reduced-motion:reduce)').matches, over: false, key: false, away: false, busy: false };
function hold(o) {
  Object.assign(calm, o); show.classList.toggle('hold', calm.stop || calm.over || calm.key || calm.away || calm.busy || document.hidden);
  $('pause').setAttribute('aria-label', calm.stop ? 'Play the slideshow' : 'Pause the slideshow'); $('pause').querySelector('use').setAttribute('href', calm.stop ? '#play' : '#stop');
}
rail.addEventListener('animationend', e => { if (e.animationName === 'run') go(cur + 1); });
$('prev').addEventListener('click', () => go(cur - 1, -1)); $('next').addEventListener('click', () => go(cur + 1)); $('pause').addEventListener('click', () => hold({ stop: !calm.stop }));
show.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') hold({ over: !!e.target.closest('a,button,.belt') }); }); show.addEventListener('pointerleave', () => hold({ over: false }));
show.addEventListener('focusin', e => hold({ key: e.target.matches(':focus-visible') })); show.addEventListener('focusout', () => hold({ key: false }));
show.addEventListener('keydown', e => { if (e.target === slider) return; const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && reel.length) { e.preventDefault(); go(cur + d, d); } });
// The row of boxes: an arrow at each end and a slider under it. They only show when there are more boxes than fit.
function strip(belt, rail, busy = () => {}) {
  const slider = belt.querySelector('.slider'), [left, right] = belt.querySelectorAll('.end'); let pulled = false;
  const measure = () => {
    const room = rail.scrollWidth - rail.clientWidth, more = room > 4, x = rail.scrollLeft; belt.classList.toggle('more', more); slider.hidden = !more;
    left.hidden = !more || x < 4; right.hidden = !more || x > room - 4; if (!more) return;
    slider.style.setProperty('--w', Math.max(56, slider.clientWidth * rail.clientWidth / rail.scrollWidth) + 'px'); if (!pulled) slider.value = x / room * 1000;
  };
  const shift = d => { busy(); rail.scrollBy({ left: d * Math.max(200, rail.clientWidth * 0.8), behavior: 'smooth' }); };
  left.addEventListener('click', () => shift(-1)); right.addEventListener('click', () => shift(1));
  slider.addEventListener('input', () => { pulled = true; busy(); rail.scrollTo({ left: slider.value / 1000 * (rail.scrollWidth - rail.clientWidth), behavior: 'instant' }); });
  slider.addEventListener('change', () => { pulled = false; measure(); });
  rail.addEventListener('scroll', measure, { passive: true }); rail.addEventListener('touchmove', busy, { passive: true }); rail.addEventListener('wheel', e => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) busy(); }, { passive: true });
  new ResizeObserver(measure).observe(rail); return measure;
}
const belt = $('belt'), slider = $('slider'); let wake;
/** While you move the row yourself the slideshow waits, and goes on 5 seconds after you let go. */
const busy = () => { hold({ busy: true }); clearTimeout(wake); wake = setTimeout(() => hold({ busy: false }), 5000); };
const measure = strip(belt, rail, busy);
let touch; show.addEventListener('touchstart', e => { touch = e.target.closest('.belt') ? null : e.touches[0]; }, { passive: true });
show.addEventListener('touchend', e => { if (!touch) return; const t = e.changedTouches[0], x = t.clientX - touch.clientX, y = t.clientY - touch.clientY; if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.4) go(cur + (x < 0 ? 1 : -1), x < 0 ? 1 : -1); }, { passive: true });
new IntersectionObserver(([e]) => hold({ away: !e.isIntersecting }), { threshold: 0.3 }).observe(show);
document.addEventListener('visibilitychange', () => hold({}));

/** An event such as Epic's mystery games shows while any of its games is live or still to come. */
function pass() {
  const name = home.free.filter(f => f.event && f.eventNo && (live(f) || f.start > Date.now())).map(f => f.event)[0], box = $('passBox'); box.hidden = !name; if (!name) return;
  const list = home.free.filter(f => f.event === name).sort((a, b) => b.eventNo - a.eventNo), now = list.find(live);
  $('passName').textContent = name;
  $('passText').textContent = `${list.length} free games so far, worth ${inr(list.reduce((n, f) => n + (f.worth || 0), 0))} at Steam's India prices.` + (now ? ` ${now.title} is free right now.` : '');
  $('tiles').replaceChildren(...list.map(f => { const on = live(f); return el(on ? 'a' : 'div', { class: 'tile' + (on ? ' live' : ''), href: on && web(f.link), ...(on ? out : {}) }, el('span', { class: 'pic' }, img(f.img)), el('i', {}, String(f.eventNo)), el('span', {}, f.title, el('small', {}, on ? 'Free now' : f.worth ? inr(f.worth) : ''))); }));
}

/* ---------------------------------------------------------------- deals */

const columns = () => getComputedStyle($('grid')).gridTemplateColumns.split(' ').length || 4;
const view = { stores: new Set(), mode: 'top', sort: 'best', q: '', n: 24 };
const MODES = [['top', 'Top picks'], ['cheap', 'Under ₹500'], ['soon', 'Ending soon'], ['loved', 'Players love'], ['two', 'Compare stores'], ['all', 'Everything']];
const ABOUT = { top: 'Big cuts on popular games that players like.', cheap: 'Good games for ₹500 or less.', soon: 'Ending within 3 days. The first to go is on top.', loved: 'Liked by 90% of players or more.', two: 'On sale in more than one store. The cheapest price is the big one.', all: 'Every deal we track, most popular first.' };
const inRs = d => d.cur === 'USD' ? d.now * shop.rate : d.now;
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f™®©'’]/g, '');

function pickDeals() {
  const now = Date.now(), by = new Map(shop.deals.map(d => [d.key, d])), q = plain(view.q).trim().split(/\s+/).filter(Boolean), m = q.length ? 'all' : view.mode;
  let list = m === 'top' || m === 'cheap' ? shop[m].map(k => by.get(k)).filter(Boolean) : shop.deals.slice();
  // With one store chosen, a short list is filled from that store's own deals.
  if ((m === 'top' || m === 'cheap') && view.stores.size) list = [...new Set([...list, ...shop.deals.filter(d => view.stores.has(d.store) && (!d.rating || d.rating >= 72) && (m === 'cheap' ? d.cur === 'INR' && d.now <= 500 : d.off >= 40))])];
  list = list.filter(d => (!d.ends || d.ends > now) && (!view.stores.size || view.stores.has(d.store)));
  if (m === 'soon') list = list.filter(d => d.ends && d.ends - now < 3 * DAY && (!d.rating || d.rating >= 72));
  if (m === 'loved') list = list.filter(d => d.rating >= 90 && d.reviews >= 100);
  if (m === 'two') list = list.filter(d => d.also);
  if (q.length) list = list.filter(d => { const t = plain(d.title); return q.every(w => t.includes(w)); });
  if (view.stores.size !== 1) { const best = new Map(); for (const d of list) { const o = best.get(d.g); if (!o || (d.cur === 'INR') > (o.cur === 'INR') || (d.cur === o.cur && d.now < o.now - 5)) best.set(d.g, d); } const first = new Set(best.values()); list = list.filter(d => first.has(d)); }      // one card for a game, at its cheapest
  const S = { off: (a, b) => b.off - a.off || a.rank - b.rank, low: (a, b) => inRs(a) - inRs(b), soon: (a, b) => (a.ends || 9e15) - (b.ends || 9e15) || a.rank - b.rank, best: (a, b) => a.rank - b.rank };
  if (view.sort !== 'best') list.sort(S[view.sort]); else if (m === 'soon') list.sort(S.soon); else if (m !== 'top' && m !== 'cheap') list.sort(S.best);
  return list;
}
function dealCard(d) {
  const [t, name] = tier(d.off), now = Date.now(), hot = d.ends && d.ends - now < 2 * DAY;
  const href = '#game=' + encodeURIComponent(d.g);
  return el('article', { class: 'deal ' + t }, el('div', { class: 'card' },
    el('div', { class: 'back' }, img(d.img)), el('div', { class: 'pic' }, img(d.img)),                                  // the same picture twice: blurred as the light inside the glass, and sharp on top
    el('div', { class: 'body' },
      el('i', { class: 'drop', title: name }, `-${d.off}%`),
      el('div', { class: 'name' }, el('h3', {}, el('a', { href, 'aria-haspopup': 'dialog' }, d.title)),
      el('p', { class: 'meta' }, d.rating ? `${d.rating}% liked${d.reviews ? ` (${short(d.reviews)})` : ''}` : d.info)),
      el('div', { class: 'cost' }, el('b', {}, price(d.now, d.cur)), el('s', {}, price(d.was, d.cur))),
      el('div', { class: 'foot' }, el('span', { class: 'st ' + d.store }, d.store + (d.cur === 'USD' ? ', US price' : '')), el('span', { class: hot && 'hot' }, d.ends ? left(d.ends) + ' left' : '')),
      d.also ? el('div', { class: 'also' }, d.also.map(a => el('span', {}, `${a.store} ${price(a.now, a.cur)}`))) : null),
    el('a', { class: 'hit', href, tabindex: '-1', 'aria-hidden': 'true' })));
}
/** With a mouse the card or box under it leans, and its layers come apart. On touch screens it dips when pressed (style.css). */
let leaning; const calmly = matchMedia('(prefers-reduced-motion:reduce)');
function lean(e) {
  const c = e.type === 'pointermove' && e.pointerType === 'mouse' && !calmly.matches ? e.target.closest('.deal,.rail button,.stores button,.shelf button') : null;
  if (c !== leaning) { leaning?.classList.remove('up'); leaning = c; c?.classList.add('up'); } if (!c) return;
  const r = c.getBoundingClientRect(); c.style.setProperty('--x', ((e.clientX - r.left) / r.width).toFixed(3)); c.style.setProperty('--y', ((e.clientY - r.top) / r.height).toFixed(3));
}
for (const k of ['grid', 'rail', 'stores', 'shelf']) { $(k).addEventListener('pointermove', lean, { passive: true }); $(k).addEventListener('pointerleave', lean); }
function deals() {
  const list = pickDeals(), q = view.q.trim();
  const n = Math.ceil(view.n / columns()) * columns();                   // whole rows only, so the last row never has a hole
  $('grid').replaceChildren(...list.slice(0, n).map(dealCard)); $('moreDeals').hidden = list.length <= n;
  $('dealsText').textContent = !shop.at ? "Loading today's prices" : q ? `${many(list.length, 'deal')} for "${q}"` : ABOUT[view.mode] + ' Tap a game to see its price in every store.' + (Date.now() - shop.at > 14 * HOUR ? ` Prices from ${moment(shop.at)}.` : '');
  $('none').hidden = !shop.at || list.length > 0;
  $('none').querySelector('p').textContent = q ? `"${q}" is not on sale in the deals we track right now. Try a shorter name.` : 'Nothing in this list right now. Try another store or list.';
}
function modes() {
  $('modes').replaceChildren(...MODES.map(([k, t]) => el('button', { 'aria-pressed': (view.mode === k) + '', onclick: () => { view.mode = k; view.n = 24; view.q = $('q').value = ''; modes(); deals(); } }, t)));
}
function stores() {
  $('stores').replaceChildren(...STORES.map(s => { const x = home.sales.find(a => a.store === s) || {}, on = x.end > Date.now(), n = shop.deals.filter(d => d.store === s).length || x.rows || 0;
    return el('button', { class: s, 'aria-pressed': view.stores.has(s) + '', onclick: e => { const pick = !view.stores.has(s); pick ? view.stores.add(s) : view.stores.delete(s); e.currentTarget.setAttribute('aria-pressed', pick + ''); view.n = 24; deals(); } }, el('span', { class: 'slab' }, el('span', { class: 'pane' }, icon('tick'), el('b', {}, s), el('span', {}, x.name ? x.name.replace(/^Epic Holiday/, 'Holiday').replace(new RegExp('^' + s + ' '), '') + (on ? `, ends ${moment(x.end)}` : '') : on ? `Most deals end ${moment(x.end)}` : `${n} deals tracked`)))); }));
}

/* ---------------------------------------------------------------- one game in every store */

const box = $('game'), ROWS = { Steam: 'https://store.steampowered.com/search/?term=', Xbox: 'https://www.xbox.com/en-IN/search/results/games?q=', PlayStation: 'https://store.playstation.com/en-in/search/', Epic: 'https://store.epicgames.com/en-US/browse?sortBy=relevancy&sortDir=DESC&q=' };
let book, asked = {}, open = '', mineToClose = false, shown = '', later;
/** data/games.json knows each game's price in the other stores, sale or no sale. It is only loaded when someone is about to open a game. */
const getBook = () => book ||= load('games').catch(e => { console.error(e); book = null; return { games: {} }; });
const plainName = t => t.replace(/[™®©]/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
/** Epic shows its prices only on its own page. CheapShark knows the ones on sale there, and wants to be asked only when a visitor opens a game. */
function askEpic(g, title, app) {
  return asked[g] ||= fetch('https://www.cheapshark.com/api/1.0/deals?storeID=25&' + (app ? 'steamAppID=' + app : 'exact=1&title=' + encodeURIComponent(plainName(title))), { signal: AbortSignal.timeout(7000) }).then(r => r.ok ? r.json() : Promise.reject(new Error('CheapShark ' + r.status)))
    .then(l => (Array.isArray(l) ? l : []).map(d => ({ id: d.dealID, now: +d.salePrice, was: +d.normalPrice, cur: 'USD', on: 'PC', at: Date.now(), link: 'https://www.cheapshark.com/redirect?dealID=' + d.dealID })).filter(d => d.now > 0 && d.was > 0).sort((a, b) => a.now - b.now).slice(0, 1))
    .catch(() => { delete asked[g]; return []; });
}
/** Everything we know about a game in one store: the same game first (cheapest on top), then a cheaper edition of it. */
function inStore(s, g, info, epic) {
  const now = Date.now(), own = shop.deals.filter(d => d.g === g && d.store === s && (!d.ends || d.ends > now)).map(d => ({ id: d.id, now: d.now, was: d.was, cur: d.cur, ends: d.ends, on: d.info, at: d.at, link: d.link }));
  const ids = new Set(own.map(d => d.id + '')), gift = home.free.find(f => f.g === g && f.store === s && f.type === 'keep' && live(f));
  const all = [...(gift ? [{ now: 0, was: 0, keep: gift.end, on: 'PC', at: home.at, link: gift.link }] : []), ...own, ...(s === 'Epic' ? (own.length || gift ? [] : epic || []) : info?.[s]?.o || []).filter(o => !ids.has(o.id + ''))].map(o => o.ends && o.ends < now ? { ...o, now: undefined, over: 1 } : o);
  const cost = o => o.now === undefined ? 9e9 : o.cur === 'USD' ? o.now * shop.rate : o.now, by = (a, b) => cost(a) - cost(b), same = all.filter(o => !o.t).sort(by), other = all.filter(o => o.t && o.now !== undefined).sort(by);
  const main = same[0] || other[0]; if (!main) return { s, state: s === 'Epic' ? (epic ? 'epic' : 'wait') : !info ? 'wait' : info[s] ? 'none' : 'new' };
  return { s, main, cost: cost(main), same: !!same[0], more: [...other.filter(o => o !== main && cost(o) < cost(main)).slice(0, 1).map(o => ({ ...o, less: 1 })), ...same.slice(1).filter(o => o.now !== undefined)].slice(0, 3) };
}
const amount = o => o.now === 0 ? 'Free' : price(o.now, o.cur);
function row(r, best, title, slug) {
  const o = r.main, cut = o && o.now > 0 && o.was > o.now ? Math.round((1 - o.now / o.was) * 100) : 0, to = o ? web(o.link) : slug ? 'https://store.epicgames.com/en-US/p/' + encodeURIComponent(slug) : ROWS[r.s] + encodeURIComponent(plainName(title)), now = Date.now();
  const note = o ? [r.same ? '' : 'Other edition: ' + plainName(o.t) + '.', o.over ? 'The sale just ended. The store shows the new price.' : o.soon ? 'Not out yet.' : o.now === undefined ? 'No price shown today.' : o.keep ? 'Yours to keep if you claim it before ' + moment(o.keep) + '.' : o.now === 0 ? 'Free to play.' : cut ? (o.ends ? left(o.ends) + ' left.' : 'On sale.') : 'No discount today.', o.cur === 'USD' ? 'US price, about ' + inr(o.now * shop.rate) + '. India can differ.' : '', o.at && now - o.at > 30 * HOUR ? 'Price from ' + day(o.at) + '.' : ''].filter(Boolean).join(' ')
    : { wait: 'Checking the price', none: 'Not found on ' + r.s + '.', new: 'We have not checked this one yet.', epic: slug ? 'Sold on Epic. No discount found today.' : 'No Epic discount found today.' }[r.state];
  return el('li', { class: 'plat ' + r.s + (best ? ' best' : '') + (o ? '' : ' off') },
    el('div', { class: 'who' }, el('b', {}, r.s), el('small', {}, o?.on || (r.s === 'PlayStation' ? 'PS5, PS4' : r.s === 'Xbox' ? 'Series X|S, Xbox One' : 'PC'))),
    el('div', { class: 'what' }, o && o.now !== undefined ? el('div', { class: 'cost ' + tier(cut)[0] }, el('b', {}, amount(o)), cut ? [el('s', {}, price(o.was, o.cur)), el('i', {}, `-${cut}%`)] : null) : null, el('p', { class: r.state === 'wait' && 'wait' }, note)),
    el('a', { class: 'btn' + (best ? '' : ' line'), href: to, ...out, 'aria-label': (o || slug ? 'Open ' : 'Search ') + title + ' on ' + r.s }, (o || slug ? 'Open ' : 'Search ') + r.s),
    r.more?.length ? el('ul', {}, r.more.map(m => el('li', { class: m.less && 'less' }, el('a', { href: web(m.link), ...out }, el('span', {}, m.t ? 'Costs less: ' + plainName(m.t) : (m.on || r.s) + ' version'), el('b', {}, amount(m)))))) : null);
}
function drawGame(g, info, epic) {
  const d = shop.deals.filter(x => x.g === g).sort((a, b) => (a.cur === 'USD') - (b.cur === 'USD') || a.now - b.now)[0], known = d.title.length, title = shop.deals.filter(x => x.g === g).reduce((t, x) => plainName(x.title).length < t.length ? plainName(x.title) : t, plainName(d.title)), pic = shop.deals.find(x => x.g === g && x.store === 'Steam') || d;
  const rows = STORES.map(s => inStore(s, g, info, epic)), priced = rows.filter(r => r.main && r.same && r.main.now !== undefined), rupee = priced.filter(r => r.main.cur !== 'USD'), fair = rupee.length ? rupee : priced, low = Math.min(...fair.map(r => r.cost)), best = fair.filter(r => r.cost <= low + 1);      // a US price is no rival for a rupee price
  const names = best.map(r => r.s).join(' and '), rated = shop.deals.filter(x => x.g === g && x.rating).sort((a, b) => b.reviews - a.reviews)[0];
  $('gamePic').replaceChildren(...[img(web(pic.img).replace(/\?w=\d+/, '?w=800'), pic.img)].filter(Boolean)); $('gameTitle').textContent = title;
  $('gameLiked').textContent = rated ? `${rated.rating}% of players like it${rated.reviews ? ` (${short(rated.reviews)} reviews)` : ''}` : '';
  $('gameBest').textContent = !info ? 'Comparing the stores' : !best.length ? 'No price to compare right now.' : low === 0 ? 'Free on ' + names + '.' : rows.filter(r => r.main && r.main.now !== undefined).length === 1 ? 'Only ' + names + ' has a price today: ' + amount(best[0].main) + '.' : (best.length === fair.length && best.length > 1 ? 'The same price on ' : 'Cheapest on ') + names + ': ' + amount(best[0].main) + '.';
  $('gameRows').replaceChildren(...rows.sort((a, b) => best.includes(b) - best.includes(a) || !!b.main - !!a.main || (a.cost ?? 0) - (b.cost ?? 0)).map(r => row(r, info && best.includes(r), title, r.s === 'Epic' && info?.Epic)));
  $('gameRows').dataset.g = g; $('gameTime').textContent = `Checked ${moment(shop.at)} India time. Prices can change, so look once more before you pay.`;
  return title;
}
let hide;
function note(big, text) {
  const t = $('toast'); t.replaceChildren(el('img', { src: 'img/skull-laugh.webp', alt: '' }), el('span', {}, big, el('small', {}, text)));
  t.classList.add('on'); clearTimeout(hide); hide = setTimeout(() => t.classList.remove('on'), 2600);
}
async function openGame(g) {
  if (!shop.deals.some(d => d.g === g)) { history.replaceState(null, '', location.pathname + location.search); note('That deal is over', 'These games are on sale now'); $('deals').scrollIntoView(); return; }
  open = g; shown = location.hash; clearTimeout(later); $('gameShare').textContent = 'Share'; const title = drawGame(g); if (!box.open) box.showModal(); $('gameIn').scrollTop = 0;
  const info = (await getBook()).games?.[g] || {}; if (open !== g) return;
  const need = !shop.deals.some(d => d.g === g && d.store === 'Epic') && !home.free.some(f => f.g === g && f.store === 'Epic' && live(f)); drawGame(g, info, need ? undefined : []); if (!need) return;
  const epic = await askEpic(g, title, info.Steam?.o.find(o => !o.t)?.id); if (open === g) drawGame(g, info, epic);
}
/** The address carries the open game, so the back button closes it and the link can be sent to a friend. */
function route(e) { const m = location.hash.match(/^#game=(.+)/); if (m) { mineToClose = !!e; let g = m[1]; try { g = decodeURIComponent(g); } catch { /* a broken link */ } openGame(g); } else if (box.open) { open = shown = ''; box.close(); } }
addEventListener('hashchange', route);
/** Closes the pop-up and takes its game out of the address. The browser reports "closed" late at times, when the next game may be open already, so the address is put right at once and only for the game that was showing. */
function shut() {
  if (box.open) box.close(); const was = shown; open = shown = ''; if (!was || location.hash !== was) return;
  const clear = () => { if (!shown && location.hash === was) history.replaceState(null, '', location.pathname + location.search); }; if (!mineToClose) return clear(); history.back(); later = setTimeout(clear, 600);
}
box.addEventListener('cancel', e => { e.preventDefault(); shut(); }); box.addEventListener('close', () => { if (!box.open) shut(); });
box.addEventListener('click', e => { if (e.target === box) shut(); }); $('gameClose').addEventListener('click', shut);
/** On phones the pop-up follows a finger that pulls it down, and closes when it is pulled far or fast enough. Inside the list this only starts from its top, so reading on still scrolls. */
let pull = null, settle = null;
box.addEventListener('touchstart', e => {
  settle?.finish(); const t = e.touches[0];
  pull = matchMedia('(max-width:720px)').matches && e.touches.length === 1 && (e.target === box || $('gameIn').scrollTop <= 0) ? { x: t.clientX, y: t.clientY, last: t.clientY, at: e.timeStamp, d: 0, v: 0, on: false } : null;
}, { passive: true });
box.addEventListener('touchmove', e => {
  if (!pull) return; const t = e.touches[0], dx = t.clientX - pull.x, dy = t.clientY - pull.y;
  if (!pull.on) { if (!dx && !dy) return; if (dy <= Math.abs(dx) || e.touches.length > 1 || !e.cancelable) { pull = null; return; } pull.on = true; pull.y = pull.last = t.clientY; }
  e.preventDefault(); pull.v = .7 * (t.clientY - pull.last) / Math.max(1, e.timeStamp - pull.at) + .3 * pull.v; pull.last = t.clientY; pull.at = e.timeStamp; pull.d = Math.max(0, t.clientY - pull.y);
  box.style.translate = '0 ' + pull.d + 'px'; box.style.setProperty('--pull', Math.min(1, pull.d / box.offsetHeight));
}, { passive: false });
for (const t of ['touchend', 'touchcancel']) box.addEventListener(t, e => {
  const p = pull, was = shown; pull = null; if (!p?.on) return;
  const tall = box.offsetHeight, fast = e.timeStamp - p.at < 90 && p.v > .5 && p.d > 20, away = t === 'touchend' && (fast || p.d > tall * .25);
  box.style.setProperty('--pull', away ? 1 : 0); const move = settle = box.animate({ translate: ['0 ' + p.d + 'px', away ? '0 ' + (tall + 20) + 'px' : '0 0'] }, { duration: matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : away ? 190 : 260, easing: away ? 'cubic-bezier(.3,.5,.6,1)' : 'cubic-bezier(.16,.84,.28,1)', fill: 'forwards' });
  move.finished.then(() => { if (away && shown === was) shut(); }, () => {}).finally(() => { if (settle === move) settle = null; move.cancel(); if (!pull?.on) { box.style.translate = ''; box.style.removeProperty('--pull'); } });
});
$('gameShare').addEventListener('click', e => send(e.currentTarget, $('gameTitle').textContent + ': the price in every store', location.href));
for (const t of ['pointerover', 'touchstart', 'focusin']) $('grid').addEventListener(t, getBook, { once: true, passive: true });

/* ---------------------------------------------------------------- upcoming games */

/* A row of covers in the order they come out, and above it the one you picked. The list is in data/home.json; a game leaves it by itself a few days after its launch. */
const scene = $('scene'), shelf = $('shelf'), gauge = strip($('launchBelt'), shelf); let picked = '', hung = '', shownAs = '', glide = -1e4;
const QUARTER = ['Jan to Mar', 'Apr to Jun', 'Jul to Sep', 'Oct to Dec'];
const inYear = t => say(t, { year: 'numeric' }), nowYear = () => inYear(Date.now());
const passed = g => g.when === 'day' && g.at <= Date.now();
/** "15 Jan", "May 2027", "Jan to Mar 2027" or "2027": never more exact than the store is. */
const launchDay = g => g.when === 'day' ? day(g.at) + (inYear(g.at) === nowYear() ? '' : ' ' + inYear(g.at)) : g.when === 'month' ? say(g.at, { month: 'short', year: 'numeric' }) : g.when === 'quarter' ? QUARTER[Math.floor((+say(g.at, { month: 'numeric' }) - 1) / 3)] + ' ' + inYear(g.at) : inYear(g.at);
/** Counted in calendar days in India, so two games of the same day say the same. */
const wait = g => { if (passed(g)) return g.done || Date.now() - g.at > DAY ? 'Out now' : 'Out today'; if (g.when !== 'day') return 'Day not set yet'; const d = Math.floor((g.at + 5.5 * HOUR) / DAY) - Math.floor((Date.now() + 5.5 * HOUR) / DAY); return d < 1 ? 'today' : d < 2 ? 'tomorrow' : 'in ' + many(d, 'day'); };
const group = g => g.done ? 'Just out' : g.when === 'day' ? say(g.at, { month: 'long' }) + (inYear(g.at) === nowYear() ? '' : ' ' + inYear(g.at)) : 'Later';
/** Opens first: the game he put first in my-page.txt, or else the most wanted one of the next two weeks. */
const lead = l => l.find(g => g.first && !passed(g)) || [14, 45, 400].map(d => l.filter(g => g.when === 'day' && !passed(g) && g.at - Date.now() < d * DAY).sort((a, b) => a.rank - b.rank)[0]).find(Boolean) || l[0];
const worth = o => o.price === 0 ? 'Free to play' : o.price ? inr(o.price) : 'No price yet';
/** Google Calendar's own "new event" page, filled in. Nothing is saved until the visitor presses Save there. */
const remind = g => 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(g.t + ' comes out') + '&dates=' + [g.at, g.at + HOUR].map(t => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '')).join('/') + '&details=' + encodeURIComponent((g.on[0]?.link || '') + '\n' + location.origin + location.pathname);
function outList(g) {
  const early = (g.out || []).filter(o => o.early).map(o => o.s), done = (g.out || []).filter(o => !o.early).map(o => o.s), and = a => a.join(' and ');
  return [done.length ? `Already out on ${and(done)}.` : '', early.length ? `In early access on ${and(early)}.` : '', g.note ? g.note.replace(/\.?$/, '.') : ''].filter(Boolean).join(' ');
}
function stageGame(g) {
  const sign = JSON.stringify([g, passed(g)]); if (sign === shownAs) return; shownAs = sign;
  const more = outList(g), art = g.hero || g.img || g.poster;
  scene.replaceChildren(
    el('div', { class: 'back', 'aria-hidden': 'true' }, img(g.img || art)), el('div', { class: 'art2', 'aria-hidden': 'true' }, img(art, web(g.img))),
    el('div', { class: 'glass' },
      el('p', { class: 'when' }, el('b', {}, launchDay(g)), passed(g) ? wait(g) : g.when === 'day' ? moment(g.at).split(', ')[1] : 'Day not set yet', g.when === 'day' && !passed(g) ? el('a', { class: 'remind', href: remind(g), 'aria-label': `Add ${g.t} to my calendar`, ...out }, icon('cal'), 'Remind me') : null),
      el('h3', { class: g.t.length > 22 && 'long' }, g.t),
      more ? el('p', { class: 'more2' }, more) : null,
      g.when === 'day' && !passed(g) ? el('div', { class: 'clock', role: 'timer', 'data-to': g.at, 'aria-label': 'Comes out ' + moment(g.at) }, ['days', 'hours', 'min', 'sec'].map(u => el('div', {}, el('b', { 'data-u': u }, '0'), el('small', {}, u)))) : null,
      el('div', { class: 'shops' }, g.on.filter(o => web(o.link)).map(o => el('a', { class: STORES.includes(o.s) && o.s, href: o.link, ...out, 'aria-label': `${g.t} on ${o.s}` }, el('b', {}, o.s), el('span', {}, STORES.includes(o.s) ? worth(o) : 'Open'), o.at ? el('small', {}, 'from ' + day(o.at)) : null)))));
  tick();
}
function choose(k, e) {
  picked = k; const g = home.soon.find(x => x.k === k); for (const b of shelf.querySelectorAll('button')) b.setAttribute('aria-pressed', (b.dataset.k === k) + ''); if (g) stageGame(g);
  const b = shelf.querySelector('[aria-pressed=true]'), l = b && b.getBoundingClientRect().left - shelf.getBoundingClientRect().left;      // its cover in the row, too
  if (b && (l < 0 || l + b.offsetWidth > shelf.clientWidth - 40 || performance.now() - glide < 1200)) glide = performance.now(), shelf.scrollTo({ left: shelf.scrollLeft + l - (shelf.clientWidth - b.offsetWidth) / 2, behavior: e && !calmly.matches ? 'smooth' : 'instant' });
  const top = scene.getBoundingClientRect().top; if (e && top < 60) scene.scrollIntoView({ behavior: calmly.matches ? 'auto' : 'smooth', block: 'start' });      // the picture above is off the screen: bring it back
}
function hang(g) {
  return el('button', { type: 'button', 'data-k': g.k, 'aria-pressed': 'false', 'aria-label': `${g.t}, ${launchDay(g)}`, onclick: e => choose(g.k, e) },
    el('span', { class: 'slab' }, el('span', { class: 'pic' }, img(g.poster || g.img, web(g.img)), el('em', {}, g.t)), el('i', {}, launchDay(g))), el('b', {}, g.t), el('small', {}, wait(g)));
}
function launches() {
  const now = Date.now(), list = (home.soon || []).filter(g => g.when !== 'day' ? g.at > now : g.done ? now - g.at < 3 * DAY : g.at > now - DAY).sort((a, b) => !!b.done - !!a.done);      // the page may be open for days
  $('upcoming').hidden = !list.length; for (const a of document.querySelectorAll('a[href="#upcoming"]')) a.hidden = !list.length; if (!list.length) return;
  const sign = JSON.stringify(list.map(g => [g, wait(g)])), fresh = sign !== hung, stay = list.find(g => g.k === picked);
  if (fresh) {
    hung = sign; const months = new Map(); for (const g of list) months.set(group(g), [...(months.get(group(g)) || []), g]);
    const x = shelf.scrollLeft; shelf.replaceChildren(...[...months].map(([m, l]) => el('div', { class: 'month' }, el('h3', {}, m, el('small', {}, many(l.length, 'game'))), el('div', {}, l.map(hang))))); shelf.scrollLeft = x; gauge();
  }
  if (fresh || !stay) choose(stay ? picked : lead(list).k); else stageGame(stay);      // the game on show stays, also when its countdown ends; and the row stays where the visitor left it
}

/* ---------------------------------------------------------------- the channel */

function links() {
  const v = home.videos[0], row = (ic, text, href) => el('a', { href, ...out }, icon(ic), text, icon('fwd'));
  $('links').replaceChildren(row('yt', 'Subscribe on YouTube', 'https://loading.oia.bio/troubles'), row('ig', 'Follow on Instagram', 'https://www.instagram.com/loading_troubles/'), ...(v ? [row('yt', 'Watch the newest alert', 'https://www.youtube.com/watch?v=' + v.id)] : []));
}
function videos() {
  deck();
  const card = (v, title, main) => el('a', { class: 'vid' + (main ? ' main' : ''), href: 'https://www.youtube.com/watch?v=' + v.id, ...out }, el('span', { class: 'pic' }, cover(v), icon('yt')), el('b', {}, title));
  const list = home.videos.filter(v => v.id !== home.video).slice(0, 4).map(v => card(v, clean(v.title)));
  $('vids').replaceChildren(...(home.video ? [card({ id: home.video }, 'How this page works', true)] : []), ...list);
}

/* ---------------------------------------------------------------- putting it together */

function rest() {
  const now = Date.now();
  $('posts').replaceChildren(...home.posts.filter(p => !p.end || p.end > now).map(p => { const kids = [el('b', {}, p.title), p.text ? el('span', {}, p.text) : null]; return el('div', { class: 'post' }, web(p.link) ? el('a', { class: 'wrap', href: p.link, ...out }, kids) : el('div', { class: 'wrap' }, kids)); }));
  $('newsBox').hidden = !home.news.length; $('news').replaceChildren(...home.news.map(n => el('li', {}, el('a', { href: web(n.link), ...out }, n.title, el('small', {}, `${n.store}, ${day(n.date)}`)))));
  if (home.at) $('updated').textContent = `Last checked ${moment(home.at)} India time.`;
}
const load = async f => { const r = await fetch(`data/${f}.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); };
let failed = 0;
async function refresh() {
  const h = load('home').then(x => { home = { ...home, ...x }; hero(); pass(); stores(); launches(); links(); videos(); rest(); });
  const d = load('deals').then(x => { if (x.at === shop.at) return; const first = !shop.at; shop = { ...shop, ...x }; book = null; stores(); modes(); deals(); if (first) route(); });
  for (const r of await Promise.allSettled([h, d])) if (r.status === 'rejected') { console.error(r.reason); failed++; }
  if (!shop.at) $('dealsText').textContent = 'The prices did not load. Check your internet, then reload the page.';
  if (!home.at) $('heroTitle').textContent = 'The list did not load. Reload the page.';
}

$('q').addEventListener('input', e => { view.q = e.target.value; view.n = 24; deals(); });
$('sort').addEventListener('change', e => { view.sort = e.target.value; view.n = 24; deals(); });
let cols = 0; addEventListener('resize', () => { if (cols !== (cols = columns()) && shop.at) deals(); });
$('moreDeals').addEventListener('click', () => { view.n += 24; deals(); });
// The Subscribe link opens the YouTube app. On a phone it opens in place, so no empty browser tab is left behind.
addEventListener('click', e => { const a = e.target.closest?.('a[href*="oia.bio"]'); if (a) a.target = matchMedia('(pointer:coarse)').matches ? '_self' : '_blank'; }, true);
async function send(b, text, url) {
  const was = b.textContent; if (was === 'Link copied') return;
  try { if (navigator.share) await navigator.share({ title: document.title, text, url }); else { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; setTimeout(() => b.textContent = was, 2000); } } catch { /* they closed the share window */ }
}
$('share').addEventListener('click', e => send(e.currentTarget, 'Every free game and the best game deals, updated every hour:', location.origin + location.pathname));
modes(); stores(); links(); refresh();
setInterval(tick, 1000);
setInterval(() => { if (!document.hidden) refresh(); }, 15 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - home.at > HOUR) refresh(); });
}
