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

/* ---------------------------------------------------------------- the player: saved only on this device */

const LEVELS = [[0, 'Rookie'], [1000, 'Looter'], [3000, 'Hunter'], [7000, 'Raider'], [13000, 'Collector'], [21000, 'Legend'], [35000, 'Trouble Maker']];
const QUESTS = { watch: 100, yt: 250, ig: 250 };
const me = { got: {}, saved: {}, quests: {} };
try { const s = JSON.parse(localStorage.getItem('lt-deals') || '{}'); for (const k in me) if (s[k] && typeof s[k] === 'object') me[k] = s[k]; } catch { /* a private window: nothing is remembered */ }
const keepMe = () => { try { localStorage.setItem('lt-deals', JSON.stringify(me)); } catch { /* same */ } };
const xp = () => Object.values(me.got).reduce((n, g) => n + (+g.worth || 0), 0) + Object.keys(me.quests).reduce((n, q) => n + (QUESTS[q] || 0), 0);
function level() { const x = xp(); let i = 0; while (LEVELS[i + 1] && x >= LEVELS[i + 1][0]) i++; const a = LEVELS[i][0], b = LEVELS[i + 1]?.[0]; return { x, i, no: i + 1, name: LEVELS[i][1], next: b, part: b ? (x - a) / (b - a) * 100 : 100 }; }
function player() {
  const l = level(), list = Object.values(me.got).sort((a, b) => b.at - a.at);
  $('lvNo').textContent = 'Level ' + l.no; $('lvName').textContent = l.name; $('lvBar').style.width = $('bagBar').style.width = Math.max(3, l.part) + '%';
  $('bagTitle').textContent = `Level ${l.no}: ${l.name}`;
  $('bagText').textContent = `${l.x.toLocaleString('en-IN')} XP. ` + (l.next ? `${(l.next - l.x).toLocaleString('en-IN')} more for level ${l.no + 1}.` : 'The highest level there is.');
  $('bagList').replaceChildren(...(list.length ? list.map(g => el('li', {}, el('span', {}, g.title), el('b', {}, inr(g.worth)))) : [el('li', {}, 'Nothing claimed yet. Claim a free game, then mark it here on the page.')]));
  $('bagReset').hidden = !l.x;
}
let hide;
function gain(amount, text, before) {
  const l = level(), up = l.i > before, t = $('toast');
  t.replaceChildren(el('img', { src: 'img/skull-laugh.webp', alt: '' }), el('span', {}, up ? `Level ${l.no}: ${l.name}!` : `+${amount.toLocaleString('en-IN')} XP`, el('small', {}, text)));
  t.classList.add('on'); clearTimeout(hide); hide = setTimeout(() => t.classList.remove('on'), 2600);
}
function claim(f) {
  const before = level().i;
  if (me.got[f.key]) delete me.got[f.key]; else { me.got[f.key] = { title: f.title, worth: f.worth || 0, at: Date.now() }; gain(f.worth || 0, f.title + ' is in your bag', before); }
  keepMe(); player(); claimed(); pass();
}
function quest(k) { if (me.quests[k]) return; const before = level().i; me.quests[k] = 1; gain(QUESTS[k], { watch: 'Video opened', yt: 'YouTube channel opened', ig: 'Instagram opened' }[k], before); keepMe(); player(); quests(); }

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
function claimed() {
  for (const b of slides.querySelectorAll('.claim')) {
    const f = reel.find(x => x.key === b.dataset.key), got = !!me.got[f.key];
    b.className = 'btn claim ' + (got ? 'got' : 'line'); b.setAttribute('aria-pressed', got + ''); b.textContent = got ? 'Claimed' : f.worth ? `I got it, +${f.worth.toLocaleString('en-IN')} XP` : 'I got it';
  }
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
      el('div', { class: 'two' }, to && f.dateOnly ? el('p', { class: 'date' }, el('small', {}, on ? 'Last day' : 'Starts'), el('b', {}, day(to))) : null, el('a', { class: 'btn', href: web(f.link), ...out }, on || several(f) ? DO[f.type] : 'See it on the store'), on && f.type === 'keep' ? el('button', { class: 'btn claim', 'data-key': f.key, onclick: () => claim(f) }) : null),
      el('p', { class: 'then' }, to && !f.dateOnly ? [on ? 'Claim before ' : 'Free from ', el('b', {}, moment(to) + ' India time'), '. '] : '', after)),
    f.type !== 'keep' && art.length ? el('div', { class: 'posters' + (art.length === 1 ? ' solo' : '') }, art.map(u => img(u))) : null);
}
/** The big picture behind a slide is only loaded when its turn is near. */
function paint(i) {
  const a = arts.children[i], f = reel[i]; if (!a || !f || a.firstChild) return;
  const wide = web(f.hero), p = img(wide || f.img || (f.posters || [])[0]); if (!p) return;
  p.loading = 'eager'; if (!i) p.fetchPriority = 'high'; if (!wide) a.classList.add('soft'); a.append(p);
}
const clean = t => t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/#\w+/g, '').replace(/\s+/g, ' ').trim();
/** The newest Shorts stand next to Trouble Skull. They come from the channel, so a new upload shows up by itself. */
function deck() {
  const list = [...home.videos.filter(v => v.short), ...home.videos.filter(v => !v.short)].slice(0, 3), sign = list.map(v => v.id).join(), box = $('stage'); if (box.dataset.ids === sign) return; box.dataset.ids = sign;
  box.querySelectorAll('a').forEach(a => a.remove());
  box.append(...list.map(v => el('a', { href: 'https://www.youtube.com/watch?v=' + v.id, ...out, 'aria-label': 'Watch: ' + clean(v.title), onclick: () => quest('watch') }, img(`https://i.ytimg.com/vi/${v.id}/${v.short ? 'oar2' : 'hq720'}.jpg`, `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`), icon('yt'))));
}
function go(i, d = 1) {
  const n = reel.length + 1, was = cur; cur = (i + n) % n; show.style.setProperty('--d', d); void show.offsetWidth;
  [...slides.children].forEach((s, k) => { s.classList.toggle('on', k === cur); s.classList.toggle('gone', k === was && k !== cur); s.inert = k !== cur; });
  [...arts.children].forEach((s, k) => s.classList.toggle('on', k === cur));
  [...rail.children].forEach((s, k) => { s.classList.remove('on'); s.removeAttribute('aria-current'); if (k === cur) { void s.offsetWidth; s.classList.add('on'); s.setAttribute('aria-current', 'true'); } });
  show.classList.toggle('mine', cur === reel.length); paint(cur); paint((cur + 1) % n);
  const t = rail.children[cur]; if (t) rail.scrollTo({ left: t.offsetLeft - (rail.clientWidth - t.clientWidth) / 2, behavior: 'smooth' });
}
function hero() {
  const list = line(), sign = JSON.stringify(list.map(f => [f.key, live(f), f.end, f.title, f.hero, f.img, f.posters])); if (sign === made) { claimed(); return; }
  const key = reel[cur]?.key, first = !made; made = sign; reel = list;
  const none = el('div', { class: 'slide' }, el('div', { class: 'now' }, el('h1', { id: 'heroTitle', class: 'big' }, 'Nothing free this hour'), el('p', { class: 'games' }, 'The next one shows here the moment it goes live. The deals below are running now.')));
  const tile = (i, pic, tag, name, soon) => el('button', { type: 'button', class: soon && 'soon', title: name, 'aria-label': `Show ${name}, ${tag}`, onclick: () => go(i, i < cur ? -1 : 1) }, el('span', { class: 'pic' }, pic), el('span', {}, el('small', {}, tag), el('b', {}, name)), el('em'));
  slides.replaceChildren(...(list.length ? list.map(slide) : [none]), host);
  arts.replaceChildren(...(list.length ? list : [0]).map(() => el('div', { class: 'art' })), el('div', { class: 'art sun' }));
  rail.replaceChildren(...list.map((f, i) => tile(i, f.type === 'plus' && (f.posters || []).length > 2 ? f.posters.slice(0, 3).map(u => img(u)) : img(f.img || f.hero || (f.posters || [])[0]), live(f) ? (f.type === 'dlc' ? 'Free add-on' : 'Free now') : 'From ' + day(f.start), nameOf(f), !live(f))), ...(list.length ? [tile(list.length, [el('img', { src: 'img/avatar.webp', alt: '' }), el('img', { src: 'img/skull-still.webp', alt: '' })], 'The channel', 'Loading Troubles')] : []));
  if (!list.length) reel = [{ key: '' }]; $('ctl').hidden = !list.length; belt.style.setProperty('--n', rail.children.length); measure();
  claimed(); cur = first ? 0 : Math.max(0, reel.findIndex(f => f.key === key)); go(cur); tick();
}
function tick() {
  for (const c of slides.querySelectorAll('[data-to]')) {
    const s = Math.floor((c.dataset.to - Date.now()) / 1000); if (s < 0) { hero(); pass(); return; }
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
const belt = $('belt'), slider = $('slider'), ends = { left: $('left'), right: $('right') }; let pulled = false, wake;
function measure() {
  const room = rail.scrollWidth - rail.clientWidth, more = room > 4, x = rail.scrollLeft; belt.classList.toggle('more', more); slider.hidden = !more;
  ends.left.hidden = !more || x < 4; ends.right.hidden = !more || x > room - 4; if (!more) return;
  slider.style.setProperty('--w', Math.max(56, slider.clientWidth * rail.clientWidth / rail.scrollWidth) + 'px'); if (!pulled) slider.value = x / room * 1000;
}
/** While you move the row yourself the slideshow waits, and goes on 5 seconds after you let go. */
const busy = () => { hold({ busy: true }); clearTimeout(wake); wake = setTimeout(() => hold({ busy: false }), 5000); };
const shift = d => { busy(); rail.scrollBy({ left: d * Math.max(200, rail.clientWidth * 0.8), behavior: 'smooth' }); };
ends.left.addEventListener('click', () => shift(-1)); ends.right.addEventListener('click', () => shift(1));
slider.addEventListener('input', () => { pulled = true; busy(); rail.scrollTo({ left: slider.value / 1000 * (rail.scrollWidth - rail.clientWidth), behavior: 'instant' }); });
slider.addEventListener('change', () => { pulled = false; measure(); });
rail.addEventListener('scroll', measure, { passive: true }); rail.addEventListener('touchmove', busy, { passive: true }); rail.addEventListener('wheel', e => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) busy(); }, { passive: true });
new ResizeObserver(measure).observe(rail);
let touch; show.addEventListener('touchstart', e => { touch = e.target.closest('.belt') ? null : e.touches[0]; }, { passive: true });
show.addEventListener('touchend', e => { if (!touch) return; const t = e.changedTouches[0], x = t.clientX - touch.clientX, y = t.clientY - touch.clientY; if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.4) go(cur + (x < 0 ? 1 : -1), x < 0 ? 1 : -1); }, { passive: true });
new IntersectionObserver(([e]) => hold({ away: !e.isIntersecting }), { threshold: 0.3 }).observe(show);
document.addEventListener('visibilitychange', () => hold({}));

/** An event such as Epic's mystery games shows while any of its games is live or still to come. */
function pass() {
  const name = home.free.filter(f => f.event && f.eventNo && (live(f) || f.start > Date.now())).map(f => f.event)[0], box = $('passBox'); box.hidden = !name; if (!name) return;
  const list = home.free.filter(f => f.event === name).sort((a, b) => b.eventNo - a.eventNo), sum = a => a.reduce((n, f) => n + (f.worth || 0), 0), got = list.filter(f => me.got[f.key]);
  $('passName').textContent = name;
  $('passText').textContent = `${list.length} free games so far, worth ${inr(sum(list))} at Steam's India prices. Tap the ones you claimed and watch your haul grow.`;
  $('haulSum').textContent = inr(sum(got)); $('haulText').textContent = `${got.length} of ${list.length} in your bag`; $('trackBar').style.width = sum(got) / (sum(list) || 1) * 100 + '%';
  $('tiles').replaceChildren(...list.map(f => el('button', { class: 'tile' + (live(f) ? ' live' : ''), 'aria-pressed': !!me.got[f.key] + '', onclick: () => claim(f) }, el('span', { class: 'pic', style: 'padding:0' }, img(f.img)), el('i', {}, String(f.eventNo)), icon('tick'), el('span', {}, f.title, el('small', {}, live(f) ? 'Free now' : f.worth ? inr(f.worth) : '')))));
}

/* ---------------------------------------------------------------- deals */

const columns = () => getComputedStyle($('grid')).gridTemplateColumns.split(' ').length || 4;
const view = { stores: new Set(), mode: 'top', sort: 'best', q: '', n: 24 };
const MODES = [['top', 'Top picks'], ['cheap', 'Under ₹500'], ['soon', 'Ending soon'], ['loved', 'Players love'], ['two', 'Compare stores'], ['all', 'Everything'], ['saved', 'Saved']];
const ABOUT = { top: 'Big cuts on popular games that players like.', cheap: 'Good games for ₹500 or less.', soon: 'Ending within 3 days. The first to go is on top.', loved: 'Liked by 90% of players or more.', two: 'On sale in more than one store. The cheapest price is the big one.', all: 'Every deal we track, most popular first.', saved: 'The deals you saved on this device.' };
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
  if (m === 'saved') list = list.filter(d => me.saved[d.key]);
  if (q.length) list = list.filter(d => { const t = plain(d.title); return q.every(w => t.includes(w)); });
  if (view.stores.size !== 1 && m !== 'saved') { const best = new Map(); for (const d of list) { const o = best.get(d.g); if (!o || (d.cur === 'INR') > (o.cur === 'INR') || (d.cur === o.cur && d.now < o.now - 5)) best.set(d.g, d); } const first = new Set(best.values()); list = list.filter(d => first.has(d)); }      // one card for a game, at its cheapest
  const S = { off: (a, b) => b.off - a.off || a.rank - b.rank, low: (a, b) => inRs(a) - inRs(b), soon: (a, b) => (a.ends || 9e15) - (b.ends || 9e15) || a.rank - b.rank, best: (a, b) => a.rank - b.rank };
  if (view.sort !== 'best') list.sort(S[view.sort]); else if (m === 'soon') list.sort(S.soon); else if (m !== 'top' && m !== 'cheap') list.sort(S.best);
  return list;
}
function dealCard(d) {
  const [t, name] = tier(d.off), now = Date.now(), hot = d.ends && d.ends - now < 2 * DAY;
  return el('article', { class: 'deal ' + t },
    el('div', { class: 'pic' }, img(d.img)),
    el('button', { class: 'keep', 'aria-label': 'Save ' + d.title, 'aria-pressed': !!me.saved[d.key] + '', onclick: e => { if (me.saved[d.key]) delete me.saved[d.key]; else me.saved[d.key] = 1; e.currentTarget.setAttribute('aria-pressed', !!me.saved[d.key]); keepMe(); modes(); if (view.mode === 'saved') deals(); } }, icon('save')),
    el('div', { class: 'body' },
      el('div', { class: 'name' }, el('h3', {}, el('a', { href: web(d.link), ...out }, d.title)),
      el('p', { class: 'meta' }, d.rating ? `${d.rating}% liked${d.reviews ? ` (${short(d.reviews)})` : ''}` : d.info)),
      el('div', { class: 'cost' }, el('b', {}, price(d.now, d.cur)), el('s', {}, price(d.was, d.cur)), el('i', { title: name }, `-${d.off}%`)),
      el('div', { class: 'foot' }, el('span', { class: 'st ' + d.store }, d.store + (d.cur === 'USD' ? ', US price' : '')), el('span', { class: hot && 'hot' }, d.ends ? left(d.ends) + ' left' : '')),
      d.also ? el('div', { class: 'also' }, d.also.map(a => el('a', { href: web(a.link), ...out }, `${a.store} ${price(a.now, a.cur)}`))) : null));
}
function deals() {
  const list = pickDeals(), q = view.q.trim();
  const n = Math.ceil(view.n / columns()) * columns();                   // whole rows only, so the last row never has a hole
  $('grid').replaceChildren(...list.slice(0, n).map(dealCard)); $('moreDeals').hidden = list.length <= n;
  $('dealsText').textContent = !shop.at ? "Loading today's prices" : q ? `${many(list.length, 'deal')} for "${q}"` : ABOUT[view.mode] + (Date.now() - shop.at > 14 * HOUR ? ` Prices from ${moment(shop.at)}.` : '');
  $('none').hidden = !shop.at || list.length > 0;
  $('none').querySelector('p').textContent = q ? `"${q}" is not on sale in the deals we track right now. Try a shorter name.` : view.mode === 'saved' ? 'Nothing saved yet. Tap the ribbon on a deal to keep it here.' : 'Nothing in this list right now. Try another store or list.';
}
function modes() {
  const n = shop.deals.filter(d => me.saved[d.key]).length;
  $('modes').replaceChildren(...MODES.map(([k, t]) => el('button', { 'aria-pressed': (view.mode === k) + '', onclick: () => { view.mode = k; view.n = 24; view.q = $('q').value = ''; modes(); deals(); } }, k === 'saved' && n ? `${t} (${n})` : t)));
}
function stores() {
  $('stores').replaceChildren(...STORES.map(s => { const x = home.sales.find(a => a.store === s) || {}, on = x.end > Date.now(), n = shop.deals.filter(d => d.store === s).length || x.rows || 0;
    return el('button', { class: s, 'aria-pressed': view.stores.has(s) + '', onclick: () => { view.stores.has(s) ? view.stores.delete(s) : view.stores.add(s); view.n = 24; stores(); deals(); } }, el('b', {}, s), el('span', {}, x.name ? x.name.replace(/^Epic Holiday/, 'Holiday').replace(new RegExp('^' + s + ' '), '') + (on ? `, ends ${moment(x.end)}` : '') : on ? `Most deals end ${moment(x.end)}` : `${n} deals tracked`)); }));
}

/* ---------------------------------------------------------------- the channel */

function quests() {
  const v = home.videos[0], row = (k, ic, text, href) => el('a', { class: me.quests[k] && 'done', href, ...out, onclick: () => quest(k) }, icon(ic), text, el('small', {}, me.quests[k] ? 'Done' : `+${QUESTS[k]} XP for a visit`));
  $('quests').replaceChildren(...[row('yt', 'yt', 'Subscribe on YouTube', 'https://loading.oia.bio/troubles'), row('ig', 'ig', 'Follow on Instagram', 'https://www.instagram.com/loading_troubles/'), v && row('watch', 'yt', 'Watch the newest alert', 'https://www.youtube.com/watch?v=' + v.id)].filter(Boolean));
}
function videos() {
  deck();

  const card = (id, title, tall, main) => el('a', { class: 'vid' + (main ? ' main' : ''), href: 'https://www.youtube.com/watch?v=' + id, ...out, onclick: () => quest('watch') }, el('span', { class: 'pic' }, img(`https://i.ytimg.com/vi/${id}/${tall ? 'oar2' : 'hq720'}.jpg`, `https://i.ytimg.com/vi/${id}/hqdefault.jpg`), icon('yt')), el('b', {}, title));
  const list = home.videos.filter(v => v.id !== home.video).slice(0, 4).map(v => card(v.id, clean(v.title), v.short));
  $('vids').replaceChildren(...(home.video ? [card(home.video, 'How this page works', false, true)] : []), ...list);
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
  const h = load('home').then(x => { home = { ...home, ...x }; hero(); pass(); stores(); quests(); videos(); rest(); });
  const d = load('deals').then(x => { if (x.at === shop.at) return; shop = { ...shop, ...x }; stores(); modes(); deals(); });
  for (const r of await Promise.allSettled([h, d])) if (r.status === 'rejected') { console.error(r.reason); failed++; }
  if (!shop.at) $('dealsText').textContent = 'The prices did not load. Check your internet, then reload the page.';
  if (!home.at) $('heroTitle').textContent = 'The list did not load. Reload the page.';
}

$('q').addEventListener('input', e => { view.q = e.target.value; view.n = 24; deals(); });
$('sort').addEventListener('change', e => { view.sort = e.target.value; view.n = 24; deals(); });
let cols = 0; addEventListener('resize', () => { if (cols !== (cols = columns()) && shop.at) deals(); });
$('moreDeals').addEventListener('click', () => { view.n += 24; deals(); });
$('bagOpen').addEventListener('click', () => $('bag').showModal());
$('bagClose').addEventListener('click', () => $('bag').close());
$('bag').addEventListener('click', e => { if (e.target === $('bag')) $('bag').close(); });
$('bagReset').addEventListener('click', () => { if (!confirm('Clear your level and your claimed games on this device?')) return; me.got = {}; me.quests = {}; keepMe(); player(); claimed(); pass(); quests(); });
for (const a of document.querySelectorAll('[data-go]')) a.addEventListener('click', () => quest(a.dataset.go));
// The Subscribe link opens the YouTube app. On a phone it opens in place, so no empty browser tab is left behind.
addEventListener('click', e => { const a = e.target.closest?.('a[href*="oia.bio"]'); if (a) a.target = matchMedia('(pointer:coarse)').matches ? '_self' : '_blank'; }, true);
$('share').addEventListener('click', async e => {
  const b = e.currentTarget, link = location.origin + location.pathname, d = { title: document.title, text: 'Every free game and the best game deals, updated every hour:', url: link };
  try { if (navigator.share) await navigator.share(d); else { await navigator.clipboard.writeText(link); b.textContent = 'Link copied'; setTimeout(() => b.textContent = 'Send to a friend', 2000); } } catch { /* they closed the share window */ }
});
player(); modes(); stores(); quests(); refresh();
setInterval(tick, 1000);
setInterval(() => { if (!document.hidden) refresh(); }, 15 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - home.at > HOUR) refresh(); });
}
