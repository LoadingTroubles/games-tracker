// Gets today's free games and discounts, and writes the files the page reads.
// GitHub runs this every hour (see .github/workflows/update.yml). By hand: node scripts/update.mjs full
// Needs Node 20 or newer and nothing else. Every store is on its own: one failing never stops the rest.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.DEALS_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = { home: 'site/data/home.json', deals: 'site/data/deals.json', games: 'site/data/games.json', log: 'state/log.json', mine: 'my-page.txt' };
const HOUR = 3600e3, DAY = 24 * HOUR;
const FULL_EVERY = 5.5 * HOUR, RETRY = 1.9 * HOUR;             // store prices: every 6 hours, a failed store again after 2
const CHANNEL = 'UCcuswlMNyaSz93rIp18DIeQ';                    // YouTube channel id of @LoadingTroubles
const SHEET = '1UmCv6BY0H2dtuskt4yv9PzgzXphudAYg4vSrc7syU4A';  // the older Google Sheet, used as a spare if a store blocks GitHub
const STORES = ['Steam', 'Xbox', 'PlayStation', 'Epic'];
const LOOK = +(process.env.LOOK || 200);                       // how many games are looked up in each store in one full run
const UA = 'Mozilla/5.0 (compatible; FreeGamesDealsPage/1.0)';

const read = (f, or) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return or; } };
const write = (f, v) => { const p = path.join(ROOT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p + '.tmp', JSON.stringify(v)); fs.renameSync(p + '.tmp', p); };

/* ------------------------------------------------------------------ fetching */

const refused = {};                       // the last bad answer of each site, so the log can say why
async function get(url, headers = {}, tries = 2) {
  let wait = 1500;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en-IN,en;q=0.9', ...headers }, signal: AbortSignal.timeout(25000) });
      if (r.status === 200) return await r.text();
      refused[new URL(url).host] = 'code ' + r.status; wait = Math.min(20, +r.headers.get('retry-after') || 0) * 1000 || wait;
      if (r.status < 500 && r.status !== 429) { console.log(new URL(url).host + ' said: ' + (await r.text()).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)); return null; }
    } catch (e) { refused[new URL(url).host] = e.name === 'TimeoutError' ? 'too slow' : 'no connection'; }
    if (i < tries - 1) await new Promise(r => setTimeout(r, wait));
  }
  return null;
}
const getAll = list => Promise.all(list.map(x => Array.isArray(x) ? get(x[0], x[1]) : get(x)));
const must = (text, what) => { if (!text) throw new Error(what + ' did not answer'); return text; };
const json = t => { try { return JSON.parse(t); } catch { return null; } };

/* ------------------------------------------------------------------ small helpers */

const uniq = a => [...new Set(a)];
const money = s => Number(String(s || '').replace(/^\D+/, '').replace(/[^\d.]/g, '')) || 0;
const char = n => { try { return String.fromCodePoint(n); } catch { return ''; } };
const unesc = s => String(s).replace(/&#(\d+);/g, (m, n) => char(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => char(parseInt(n, 16))).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game';
const ist = t => new Date(t + 5.5 * HOUR).toISOString();       // read the parts of an India time from this
const safeUrl = u => /^https:\/\//.test(String(u)) ? String(u) : '';

/** "EA SPORTS FC 27 Standard Edition PS4 & PS5" and "EA SPORTS FC 27" are the same game. A Deluxe Edition is not. */
export function norm(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[™®©]/g, '').replace(/\((?![^)]*\b(?:19|20)\d\d\b)[^)]*\)/g, ' ')      // "(1993)" stays: it tells an old game from its remake
    .replace(/\b(xbox series x\|s|xbox series x ?& ?s|xbox series|xbox one|xbox|windows|for pc|ps4|ps5|ps vr2?|x\|s)\b/g, ' ').replace(/\b(standard|digital standard|cross-gen) (edition|bundle)\b/g, ' ').replace(/\b(digital )?version\b/g, ' ')
    .replace(/&/g, ' ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\b(and|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
}
/** Same game, any edition, so one game does not fill three places of a top list. */
export const family = t => norm(t).replace(/\b(digital|deluxe|ultimate|gold|complete|premium|reloaded|goty|game of year|extras|console|edition|bundle|cross gen)\b/g, ' ').replace(/\s+/g, ' ').trim() || norm(t);

/** One name for a game in every store: "Hades II" and "HADES 2" are the same. */
const ROMAN = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9 };
export const key = t => norm(t).split(' ').map(w => ROMAN[w] || w).join('');
const kin = t => key(family(t));
/** What to type into a store's search box: the plain name, without "PS5 Version" or "Deluxe Edition". */
export const words = t => String(t).replace(/[™®©]/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\b(for )?(xbox series x\|s|xbox series x ?& ?s|xbox series|xbox one|xbox|windows|ps4|ps5)\b/gi, ' ').replace(/\bcross-gen (edition|bundle)\b|\b(digital )?version\b/gi, ' ').replace(/\s+/g, ' ').replace(/[\s&|,:+–—-]+$/, '')
  .replace(/[\s:–—-]+(digital )?(standard|deluxe|ultimate|gold|complete|premium|goty|game of the year|console)( edition| bundle)?$/i, '').replace(/[\s&|,:+–—-]+$/, '').trim() || String(t);

/* ------------------------------------------------------------------ Steam */

async function steamInfo(ids, more = {}) {
  const out = {}, chunks = [];
  for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
  const res = await getAll(chunks.map(c => 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + encodeURIComponent(JSON.stringify({ ids: c.map(id => ({ appid: id })), context: { language: 'english', country_code: 'IN' }, data_request: { include_reviews: true, include_assets: true, ...more } }))));
  for (const t of res) for (const i of (json(t)?.response?.store_items || [])) {
    const b = i.best_purchase_option, d = b?.active_discounts?.[0], v = i.reviews?.summary_filtered, a = i.assets || {}, r = i.release;
    const pic = f => f && a.asset_url_format ? 'https://shared.fastly.steamstatic.com/store_item_assets/' + a.asset_url_format.replace('${FILENAME}', f) : '';
    out[i.appid] = { type: i.type, soon: !!i.is_coming_soon, free: !!i.is_free, now: +b?.final_price_in_cents / 100, was: +(b?.original_price_in_cents || b?.final_price_in_cents) / 100, ends: (d?.discount_end_date || b?.free_to_keep_ends || 0) * 1000, reviews: v?.review_count || 0, rating: v?.percent_positive || 0, img: pic(a.header), hero: pic(a.library_hero), poster: pic(a.library_capsule_2x || a.library_capsule || a.main_capsule_2x || a.main_capsule), parent: i.related_items?.parent_appid || 0,
      ...(r ? { name: i.name, date: (r.steam_release_date || 0) * 1000, when: { date_full: 'day', date_month: 'month', date_quarter: 'quarter', date_year: 'year' }[r.coming_soon_display] || '', early: !!r.is_early_access, adult: (i.content_descriptorids || []).some(x => x === 3 || x === 4) } : {}) };
  }
  return out;
}

function steamRows(t) {
  return (json(t)?.results_html || '').split('<a href="').slice(1).map(h => {
    const g = re => (h.match(re) || [])[1] || '', id = g(/data-ds-itemkey="App_(\d+)"/);
    return id && { id: +id, title: unesc(g(/class="title">([^<]+)</)), img: unesc(g(/<img src="([^"]+)"/)), off: +g(/data-discount="(\d+)"/), now: +g(/data-price-final="(\d+)"/) / 100, was: money(g(/discount_original_price">([^<]+)</)), rating: +g(/&lt;br&gt;(\d+)% of/) };
  }).filter(Boolean);
}

async function steam(now) {
  const S = 'https://store.steampowered.com/search/results/?query&specials=1&cc=in&l=english&infinite=1', P = [0, 100, 200];
  const r = await getAll([...P.map(s => `${S}&filter=topsellers&start=${s}&count=100`), S + '&maxprice=free&start=0&count=50', S + '&maxprice=free&category1=998&start=0&count=50']);
  const total = json(must(r[0], 'Steam'))?.total_count || 0, list = P.flatMap((_, i) => steamRows(r[i]));
  const freeAll = steamRows(r[3]).filter(x => x.off === 100), freeGames = new Set(steamRows(r[4]).map(x => x.id));
  const info = await steamInfo(uniq([...list, ...freeAll].map(x => x.id))), seen = new Set();
  const deals = list.filter(x => !seen.has(x.id) && x.off >= 1 && x.off < 100 && !info[x.id]?.type && seen.add(x.id)).map((x, i) => {
    const e = info[x.id] || {};
    return { id: x.id, title: x.title, was: x.was, now: x.now, cur: 'INR', off: x.was > x.now ? Math.round((1 - x.now / x.was) * 100) : x.off, rating: e.rating || x.rating || 0, reviews: e.reviews || 0, ends: e.ends || 0, link: `https://store.steampowered.com/app/${x.id}/`, img: e.img || x.img, rank: i + 1, info: 'PC' };
  });
  const free = freeAll.map(x => ({ key: 'Steam|' + x.id, store: 'Steam', title: x.title, type: freeGames.has(x.id) ? 'keep' : 'dlc', worth: x.was, start: now, end: info[x.id]?.ends || 0, link: `https://store.steampowered.com/app/${x.id}/`, img: info[x.id]?.img || x.img, hero: info[x.id]?.hero || '' }));
  return { deals, free, total };
}

/* ------------------------------------------------------------------ Xbox */

/** Xbox puts its page data in one big JSON object inside the page. This finds where it ends. */
function xboxState(h) {
  const i = h.indexOf('{', h.indexOf('__PRELOADED_STATE__ =')); let d = 0, q = false;
  for (let e = i; e < h.length; e++) {
    const c = h.charCodeAt(e);
    if (q) { if (c === 92) e++; else if (c === 34) q = false; }
    else if (c === 34) q = true; else if (c === 123) d++; else if (c === 125 && --d === 0) return JSON.parse(h.slice(i, e + 1));
  }
  throw new Error('Xbox changed its page');
}

async function xbox(now) {
  const B = 'https://www.xbox.com/en-IN/games/browse/DynamicChannel.GameDeals';
  const pages = ['', '?orderby=MostPopular+desc', '?orderby=WishlistCountTotal+desc', '?Genre=Action+%26+adventure', '?Genre=Shooter', '?Genre=Role+playing', '?Genre=Racing+%26+flying', '?Genre=Sports', '?Genre=Fighting', '?Genre=Strategy', '?Genre=Simulation', '?Genre=Family+%26+kids'];
  const html = await getAll(pages.map(p => B + p)); must(html[0], 'Xbox');
  const seen = new Set(), deals = []; let total = 0;
  html.forEach((h, pi) => {
    if (!h) return;
    let core; try { core = xboxState(h).core2; } catch (e) { if (pi === 0) throw e; return; }
    const ch = Object.values(core.channels.channelData)[0]?.data, P = core.products.productSummaries;
    if (!ch) return;
    if (pi === 0) total = ch.totalItems;
    ch.products.forEach((x, i) => {
      const p = P[x.productId], s = (p?.specificPrices?.purchaseable || []).find(a => a.eligibilityInfo.eligibility === 'None');      // skips prices that need Game Pass
      if (!s || seen.has(x.productId) || !(s.discountPercentage > 0) || s.listPrice <= 0 || p.productKind !== 'Game') return;
      seen.add(x.productId);
      const e = String(s.endDateUtc).match(/(\d+)\/(\d+)\/(\d+) (\d+):(\d+):(\d+)/), end = e ? Date.UTC(+e[3], e[1] - 1, +e[2], +e[4], +e[5], +e[6]) : 0;
      const im = p.images || {}, art = im.superHeroArt || im.boxArt || im.poster || {}, on = p.availableOn || [];
      deals.push({ id: x.productId, title: p.title, was: s.msrp, now: Math.round(s.listPrice), cur: s.currency, off: Math.round(s.discountPercentage), rating: p.averageRating && p.ratingCount >= 25 ? Math.round(p.averageRating * 20) : 0, reviews: p.ratingCount || 0, ends: end && end < now + 120 * DAY ? end : 0, link: `https://www.xbox.com/en-IN/games/store/${slug(p.title)}/${x.productId}`, img: art.url ? art.url + '?w=480&q=80' : '', rank: pi < 3 ? i + 1 + pi * 0.5 : 26 + i, info: [on.includes('XboxSeriesX') && 'Series X|S', on.includes('XboxOne') && 'Xbox One', on.includes('PC') && 'PC'].filter(Boolean).join(', ') });
    });
  });
  deals.sort((a, b) => a.rank - b.rank).forEach((d, i) => d.rank = i + 1);
  return { deals, total };
}

/* ------------------------------------------------------------------ PlayStation */

/** One of Sony's own store lists, 100 games a page. The second id is the older one, kept as a spare. */
async function psList(id, offsets) {
  const hashes = ['88c0b9a1273c6d320c51cd73e390924e21ae28bf09f01cde8b84b1034b16cd03', '4ce7d410a4db2c8b635a48c1dcec375906ff63b19dadd87e073f8fd0c0481d35'];
  const req = (hash, offset) => ['https://web.np.playstation.com/api/graphql/v1/op?operationName=categoryGridRetrieve&variables=' + encodeURIComponent(JSON.stringify({ id, pageArgs: { size: 100, offset }, sortBy: null, filterBy: [], facetOptions: [] })) + '&extensions=' + encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: hash } })), { 'content-type': 'application/json', 'x-psn-store-locale-override': 'en-IN' }];
  let pages = [];
  for (const h of hashes) if (!pages.length) pages = (await getAll(offsets.map(o => req(h, o)))).map(t => json(t)?.data?.categoryGridRetrieve).filter(g => g?.products);
  if (!pages.length) throw new Error('PlayStation did not answer');
  return pages;
}
const psArt = (p, roles) => roles.map(r => (p.media || []).find(m => m.role === r)).find(Boolean)?.url || '';

async function playstation() {
  const pages = await psList('3f772501-f6f8-49b7-abac-874a88ca4897', [0, 100, 200]);      // "All deals"
  const seen = new Set(), deals = [];
  for (const p of pages.flatMap(g => g.products)) {
    const pr = p.price || {}, was = money(pr.basePrice), now = money(pr.discountedPrice), off = Math.abs(parseInt(pr.discountText, 10)) || 0;
    if (!/^Rs/.test(pr.basePrice || '') || !now || !off || seen.has(p.id) || pr.isTiedToSubscription || p.storeDisplayClassification === 'ADD_ON_PACK') continue;
    seen.add(p.id);
    const art = psArt(p, ['SIXTEEN_BY_NINE_BANNER', 'GAMEHUB_COVER_ART', 'FOUR_BY_THREE_BANNER', 'MASTER']);
    deals.push({ id: p.id, title: p.name, was, now, cur: 'INR', off, rating: 0, reviews: 0, ends: 0, link: 'https://store.playstation.com/en-in/product/' + p.id, img: art ? art + '?w=440' : '', rank: deals.length + 1, info: (p.platforms || []).join(', ') });
  }
  return { deals, total: pages[0].pageInfo?.totalCount || deals.length };
}

/* ------------------------------------------------------------------ Epic */

/** Epic's discounts, through CheapShark. Prices are US dollars. Their one rule: use their links. */
async function epicDeals() {
  const U = 'https://www.cheapshark.com/api/1.0/deals?storeID=25&onSale=1&pageSize=60&sortBy=';
  const res = [];
  for (const s of ['Reviews', 'DealRating', 'Metacritic']) { const d = json(await get(U + s, { 'user-agent': 'FreeGamesDealsPage/1.0' }, 3));   // their rules ask for a clear app name
    if (!Array.isArray(d)) break; res.push(d); }   // one at a time: they limit how fast one address may ask
  if (!res.length) throw new Error('CheapShark did not answer (' + (refused['www.cheapshark.com'] || 'unreadable') + ')');
  const seen = new Set(), out = [];
  for (const d of res.flat()) {
    const was = +d.normalPrice, now = +d.salePrice, rating = +d.steamRatingPercent, n = +d.steamRatingCount, meta = +d.metacriticScore;
    if (seen.has(d.gameID) || now <= 0 || was < 5 || !((rating >= 70 && n >= 500) || meta >= 75)) continue;
    seen.add(d.gameID);
    out.push({ id: d.gameID, app: +d.steamAppID || 0, title: d.title, was, now, cur: 'USD', off: Math.round(+d.savings), rating: rating || 0, reviews: n || 0, ends: 0, link: 'https://www.cheapshark.com/redirect?dealID=' + d.dealID, img: d.thumb, rank: 0, info: 'PC' });
  }
  const pics = await steamInfo(out.map(d => d.app).filter(Boolean)).catch(() => ({}));
  out.sort((a, b) => b.reviews - a.reviews).forEach((d, i) => { d.rank = i + 1; d.img = pics[d.app]?.img || d.img; });
  return { deals: out, total: out.length };
}

/** Epic's own free-game list: what is free now, and what is next. */
async function epicFree(now) {
  const t = must(await get('https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=IN&allowCountries=IN'), 'Epic'), out = [];
  for (const e of JSON.parse(t).data.Catalog.searchStore.elements) {
    const P = e.promotions; if (!P) continue;
    const offers = [...(P.promotionalOffers || []), ...(P.upcomingPromotionalOffers || [])].flatMap(g => g.promotionalOffers);
    const o = offers.find(x => x.discountSetting.discountPercentage === 0 && Date.parse(x.endDate) > now); if (!o) continue;
    const start = Date.parse(o.startDate), slugs = [e.urlSlug, e.productSlug].join(' ');
    const ev = slugs.match(/mystery-?game-?(\d+)/i), yr = (slugs.match(/20\d\d/) || [ist(start).slice(0, 4)])[0];
    const pages = [...(e.catalogNs?.mappings || []), ...(e.offerMappings || [])], page = pages[0]?.pageSlug || String(e.productSlug || '').replace(/\/home$/, '');
    const pic = ['OfferImageWide', 'DieselStoreFrontWide', 'VaultClosed', 'Thumbnail'].map(k => (e.keyImages || []).find(i => i.type === k)).find(Boolean);
    const full = e.price?.totalPrice, url = pic ? encodeURI(decodeURI(pic.url)) : '';
    out.push({ key: `Epic|${norm(e.title)}|${ist(start).slice(0, 10)}`, store: 'Epic', title: e.title, type: 'keep', worth: full?.currencyCode === 'INR' && full.originalPrice ? full.originalPrice / 100 : 0, start, end: Date.parse(o.endDate), link: page && !/mystery/i.test(page) ? 'https://store.epicgames.com/en-US/p/' + page : 'https://store.epicgames.com/en-US/free-games', img: url && url + '?w=640&resize=1', hero: url && url + '?w=1600&resize=1', event: ev ? 'Epic Mystery Games ' + yr : '', eventNo: ev ? +ev[1] : 0 });
  }
  // Steam India knows two things Epic leaves out: the normal price of a game that is free now, and a wide scene without a logo on it.
  const real = out.filter(f => !/mystery/i.test(f.title)), ids = [];
  (await getAll(real.map(f => 'https://store.steampowered.com/api/storesearch/?l=english&cc=IN&term=' + encodeURIComponent(f.title)))).forEach((r, i) => {
    const hit = (json(r)?.items || []).find(x => norm(x.name) === norm(real[i].title)); ids[i] = hit?.id;
    if (!real[i].worth && hit?.price) real[i].worth = hit.price.initial / 100;
  });
  const scenes = await steamInfo(ids.filter(Boolean)).catch(() => ({}));
  real.forEach((f, i) => { f.hero = scenes[ids[i]]?.hero || f.hero; });
  return out;
}

/* ------------------------------------------------------------------ official blogs: PS Plus, free weekends, sale news */

const MON = '(January|February|March|April|May|June|July|August|September|October|November|December) (\\d{1,2})';
function dateIn(mon, day, near, endOfDay) {                     // blog dates have no year: take the one closest to the post
  const m = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(mon.slice(0, 3)) / 3, y = new Date(near).getUTCFullYear();
  return [y - 1, y, y + 1].map(v => Date.UTC(v, m, +day) - 5.5 * HOUR + (endOfDay ? DAY - 60e3 : 0)).sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0];
}
function psPlus(it, body, free) {
  const add = (month, games, start, end) => free.push({ key: `PlayStation|plus|${month}|${ist(end).slice(0, 4)}`, store: 'PlayStation', title: games, type: 'plus', worth: 0, start, end, dateOnly: 1, link: 'https://www.playstation.com/en-in/ps-plus/whats-new/', img: it.img, hero: '', event: 'PS Plus ' + month, eventNo: 0 });
  const month = (it.title.match(/Monthly Games for (\w+)/i) || [])[1], games = it.title.split(/\s*[:–—]\s+/).slice(1).join(': ');
  const w = body.match(new RegExp('members\\*? from (?:\\w+,? )?' + MON + ' (?:to|until|through) (?:\\w+,? )?' + MON, 'i'));
  if (month && games && w) add(month, games, dateIn(w[1], w[2], it.date), dateIn(w[3], w[4], it.date, true));
  const l = body.match(new RegExp('have until (?:\\w+,? )?' + MON + ' to add the PlayStation Plus Monthly Games for (\\w+)\\s*[-–—]\\s*(.+?)\\s*[-–—]\\s*to their', 'i'));
  if (l) { it.img = ''; add(l[3], l[4], it.date - 28 * DAY, dateIn(l[1], l[2], it.date, true)); }
}
function freeWeekend(it, body, free) {
  const ends = [...body.matchAll(new RegExp('(?:through|until) (?:\\w+,? )?' + MON, 'gi'))].map(m => dateIn(m[1], m[2], it.date, true));
  const end = Math.max(...ends.filter(e => e > it.date && e < it.date + 5 * DAY), it.date + 3 * DAY);       // these weekends never run longer than that
  free.push({ key: 'Xbox|' + it.link, store: 'Xbox', title: it.title.replace(/^free play days\s*[-–—]\s*/i, ''), type: 'play', worth: 0, start: it.date, end, dateOnly: 1, link: it.link, img: it.img, hero: '' });
}
async function blogs(now) {
  const r = await getAll(['https://blog.playstation.com/feed/', 'https://news.xbox.com/en-us/tag/free-play-days/feed/', 'https://news.xbox.com/en-us/feed/', 'https://store.steampowered.com/feeds/news/app/593110/?cc=IN&l=english']);
  if (!r.some(Boolean)) throw new Error('The news pages did not answer');
  const keep = [/playstation plus (monthly games|game catalog)|playstation store.*(sale|promotion|deals)|state of play/i, /free play days/i, /coming to (xbox )?game pass|\bfree\b|\bsale\b|\bdeals\b/i, /\b(sale|fest|discounts?|free)\b/i];
  const src = ['PlayStation', 'Xbox', 'Xbox', 'Steam'], news = [], free = [];
  r.forEach((xml, i) => (xml || '').split('<item>').slice(1).forEach(x => {
    const g = t => ((x.match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>')) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    const it = { store: src[i], title: unesc(g('title')), link: safeUrl(g('link').split('?')[0]), date: Date.parse(g('pubDate')), img: safeUrl((unesc(x).match(/<img[^>]+src="(https:[^"]+?\.(?:jpe?g|png|webp)[^"]*)"/i) || [])[1]) };
    if (!it.link || !(it.date > 0) || !keep[i].test(it.title) || now - it.date > 45 * DAY || (i === 2 && /free play days/i.test(it.title))) return;
    news.push({ store: it.store, title: it.title, link: it.link, date: it.date });
    const body = unesc(x.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
    if (/plus monthly games for/i.test(it.title)) psPlus(it, body, free);
    if (/free play days/i.test(it.title)) freeWeekend(it, body, free);
  }));
  return { news, free };
}

/** A wide scene and posters for the slideshow, from Steam: an add-on borrows its main game's scene, a PS Plus month gets its games' posters. Asked once for each entry. */
async function slideArt(list) {
  const todo = list.filter(f => !f.art && (f.type === 'dlc' || f.type === 'plus' || f.type === 'play')); if (!todo.length) return;
  const ids = await Promise.all(todo.map(async f => {
    const own = (f.key.match(/^Steam\|(\d+)$/) || [])[1]; if (own) return [+own];
    const names = f.title.split(f.type === 'play' ? /,\s*(?:and\s+)?|\s+and\s+/ : /,\s*(?:and\s+)?/).filter(Boolean).slice(0, 6);
    const r = (await getAll(names.map(n => 'https://store.steampowered.com/api/storesearch/?l=english&cc=IN&term=' + encodeURIComponent(n)))).map(json);
    return r.every(x => x?.items) ? r.map((x, i) => x.items.find(g => norm(g.name) === norm(names[i]))?.id).filter(Boolean) : null;      // no answer: asked again next time
  }));
  const info = await steamInfo(uniq(ids.flatMap(x => x || []))), main = await steamInfo(uniq(Object.values(info).map(x => x.parent).filter(Boolean)));
  todo.forEach((f, i) => {
    if (!ids[i] || ids[i].some(id => !info[id])) return; const own = ids[i].map(id => info[id]);
    f.posters = own.map(x => x.poster).filter(Boolean).slice(0, 4);
    f.hero ||= (f.type === 'dlc' ? main[own[0]?.parent]?.hero : f.img) || own.map(x => x.hero).find(Boolean) || ''; f.art = 1;
  });
}

/* ------------------------------------------------------------------ the channel's newest videos, and the dollar rate */

// The wall behind the channel slide: his own wide video covers. New videos and streams join by themselves; these fill it at the start.
const WALL = 'Jbw65Ol8dqY G8S05mSMJ2w _ClOsp7tTyc 2BtHsi9C3uo HjD3HQqGa6Y JCyogO0PrMs X0Y83iWSq48 6IfybeGnkxs 5FmhaMN8UKI T_iY_oHH9-I lX8HtkuuUkQ _tZpv2QVd34 -F17XaOKMxo F4aMsvhuFeI AT1pyxWbpVc UBcxvsUCtq0 -r_TYwdBKCM sq5ynIK09Xs tNqyQIkE_WE EQK-2VFgk4w pUOvlJdRBGI uSWGT_qjbv4 bnIhzg2iWnU U5x-5X4K_Vk zT5MbZ_ofEE 5gSg49P-lCA Bs5ndWkOoyQ 7ZZWx6VmgAs'.split(' ');
const cover = async (id, name) => { try { const r = await fetch(`https://i.ytimg.com/vi/${id}/${name}.jpg`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) }); return r.status === 200 ? createHash('md5').update(Buffer.from(await r.arrayBuffer())).digest('hex') : ''; } catch { return ''; } };
/** One cover is often used for many streams, so a picture that is already there is left out. */
async function wall(old, feed) {
  const known = new Map(old.map(x => [x.id, x.h])), ids = uniq([...feed, ...(old.length ? old.map(x => x.id) : WALL)]), seen = new Set();
  const marks = await Promise.all(ids.map(async id => known.get(id) || (await cover(id, 'maxresdefault') && await cover(id, 'mqdefault'))));
  return ids.map((id, i) => ({ id, h: marks[i] })).filter(x => x.h && !seen.has(x.h) && seen.add(x.h)).slice(0, WALL.length);
}
async function videos(log) {
  const x = must(await get('https://www.youtube.com/feeds/videos.xml?channel_id=' + CHANNEL), 'YouTube');
  const all = x.split('<entry>').slice(1).map(e => { const g = re => unesc((e.match(re) || [])[1] || ''); return { id: g(/<yt:videoId>([\w-]{11})</), title: g(/<title>([^<]*)</), at: Date.parse(g(/<published>([^<]+)</)), short: /\/shorts\//.test(e) }; }).filter(v => v.id && v.title);
  log.wall = await wall(log.wall || [], all.filter(v => !v.short && !/\[shorts\]/i.test(v.title)).sort((a, b) => b.at - a.at).map(v => v.id));
  const own = all.filter(v => !/🔴|\blive\b/i.test(v.title));                       // finished streams are not worth a place in the list
  if (!own.length) throw new Error('The channel feed was empty');
  const deal = v => /\b(free|epic|steam|deals?|sale|mystery|discount|game pass|ps plus)\b/i.test(v.title) ? 1 : 0;
  const list = own.sort((a, b) => deal(b) - deal(a) || b.at - a.at).slice(0, 6);
  return Promise.all(list.map(async v => v.short && await cover(v.id, 'oardefault') ? { ...v, own: 1 } : v));      // own: this Short has a cover he made
}
async function dollar() { const v = json(await get('https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR'))?.rates?.INR; if (!(v > 40 && v < 200)) throw new Error('No dollar rate'); return v; }

/* ------------------------------------------------------------------ the spare: our older Google Sheet */

export function csv(t) {
  const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) { const h = t[i]; if (q) { if (h === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += h; } else if (h === '"') q = true; else if (h === ',') { r.push(c); c = ''; } else if (h === '\n') { r.push(c); rows.push(r); r = []; c = ''; } else if (h !== '\r') c += h; }
  if (c || r.length) { r.push(c); rows.push(r); }
  return rows.slice(1).map(x => Object.fromEntries(rows[0].map((k, i) => [k, x[i] ?? ''])));
}
const sheetTab = name => get(`https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:csv&headers=1&sheet=${name}`).then(t => t && t.startsWith('"key"') ? csv(t) : []);
const TYPE = { 'KEEP FOREVER': 'keep', 'FREE DLC': 'dlc', 'WITH PS PLUS': 'plus', 'PLAY FREE': 'play' };
const bigger = u => safeUrl(u).replace('?w=240', '?w=480');
let sheetDeals, sheetFree;
async function spareDeals(store, newerThan, now) {
  const rows = (await (sheetDeals ||= sheetTab('_deals'))).filter(d => d.store === store && +d.updated > newerThan && now - d.updated < 2 * DAY);
  return rows.map(d => ({ id: d.key.split('|').slice(1).join('|'), title: d.title, was: +d.was, now: +d.now, cur: d.cur, off: +d.off, rating: +d.rating || 0, reviews: +d.reviews || 0, ends: +d.ends || 0, link: safeUrl(d.link), img: bigger(d.img), rank: +d.rank, info: d.info.replace(/ · /g, ', ') || (store === 'Steam' || store === 'Epic' ? 'PC' : ''), at: +d.updated }));
}
async function spareFree() {
  return (await (sheetFree ||= sheetTab('_free'))).filter(f => TYPE[f.type] && +f.start).map(f => ({ key: f.key, store: f.store, title: f.title, type: TYPE[f.type], worth: +f.worth || 0, start: +f.start, end: +f.end || 0, dateOnly: +f.dateOnly || 0, link: safeUrl(f.link), img: bigger(f.img), hero: '', event: f.event, eventNo: +f.eventNo || 0 }));
}

/* ------------------------------------------------------------------ my-page.txt: the channel's own words */

/** "until 10 Jan 2027 9:30 PM", "10 Jan 2027" or just "10 Jan", in India time. Without a time it lasts the whole day. */
function dateOf(s) {
  const m = String(s).trim().match(/^(?:until\s+|ends\s+)?(\d{1,2})\s+([a-z]{3,9})\.?(?:,?\s+(\d{4}))?(?:,?\s+(\d{1,2})(?:[:.](\d{2}))?\s*([ap])m)?$/i), mo = m ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].slice(0, 3).toLowerCase()) / 3 : -1;
  if (!m || mo < 0 || mo % 1) return 0;
  const at = y => Date.UTC(y, mo, +m[1], m[4] ? +m[4] % 12 + (/p/i.test(m[6]) ? 12 : 0) : 23, m[4] ? +(m[5] || 0) : 59) - 5.5 * HOUR;
  if (m[3]) return at(+m[3]);
  const y = new Date(Date.now()).getUTCFullYear(); return at(y) < Date.now() - 60 * DAY ? at(y + 1) : at(y);
}
export function myPage(text) {
  const out = { posts: [], sales: {}, video: '', soon: [] };
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*(ANNOUNCE|SALE|VIDEO|UPCOMING)\s*:\s*(.+?)\s*$/i); if (!m) continue;
    const p = m[2].split('|').map(s => s.trim()), k = m[1].toUpperCase(), rest = p.slice(1), link = rest.map(safeUrl).find(Boolean) || '', end = rest.map(dateOf).find(Boolean) || 0;
    if (k === 'VIDEO') out.video = (p[0].match(/(?:v=|youtu\.be\/|shorts\/|live\/)([\w-]{11})/) || [])[1] || '';
    if (k === 'SALE' && STORES.includes(p[0]) && p[1]) out.sales[p[0]] = { name: p[1], end };
    if (k === 'UPCOMING' && p[0]) {
      const d = rest.find(dateOf), at = d ? dateOf(d) - (/[ap]m$/i.test(d) ? 0 : DAY - 6e4) : 0;      // a launch day without a time starts at midnight
      out.soon.push({ t: p[0], at, link, hide: rest.some(x => /^(hide|off)$/i.test(x)), first: rest.some(x => /^first$/i.test(x)), note: rest.find(x => x && !/^[a-z]+:/i.test(x) && !/^(hide|off|first)$/i.test(x) && !dateOf(x)) || '' });
    }
    if (k === 'ANNOUNCE' && p[0]) out.posts.push({ title: p[0], text: rest.find(x => x && !/^[a-z]+:/i.test(x) && !dateOf(x)) || '', link, end });
  }
  return out;
}
/* ------------------------------------------------------------------ one game in every store, for the pop-up */

const pool = async (list, n, f) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await f(list[i++]); })); };
const PS_SEARCH = '4df6284f982e57bec70f23c77e2c219dc792eb19af7fb3d3a81767aa3f1958aa', MS = 'https://displaycatalog.mp.microsoft.com/v7.0/';
const xboxSearch = async q => { const h = await get('https://www.xbox.com/en-IN/search/results/games?q=' + encodeURIComponent(q)); try { return Object.values(xboxState(h).core2.products.productSummaries || {}).filter(p => p.productKind === 'Game'); } catch { return null; } };
/** Each store's own search. null means it did not answer; an empty list means it has no such game. */
const FIND = {
  Steam: async q => json(await get('https://store.steampowered.com/api/storesearch/?l=english&cc=IN&term=' + encodeURIComponent(q)))?.items?.filter(x => x.type === 'app').map(x => ({ id: x.id, t: x.name })),
  Xbox: async q => (await xboxSearch(q))?.map(p => ({ id: p.productId, t: p.title, buy: (p.specificPrices?.purchaseable || []).some(a => a.eligibilityInfo.eligibility === 'None') })).sort((a, b) => b.buy - a.buy).map(({ buy, ...p }) => p),
  PlayStation: async q => json(await get('https://web.np.playstation.com/api/graphql/v1/op?operationName=getSearchResults&variables=' + encodeURIComponent(JSON.stringify({ countryCode: 'IN', languageCode: 'en', nextCursor: '', pageOffset: 0, pageSize: 24, searchTerm: q })) + '&extensions=' + encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: PS_SEARCH } })), { 'content-type': 'application/json', 'x-psn-store-locale-override': 'en-IN' }))?.data?.universalSearch?.results
    ?.filter(p => p.__typename === 'Product' && /GAME|EDITION/.test(p.storeDisplayClassification) && !/ADD_ON|DEMO|TRIAL|CURRENCY/.test(p.storeDisplayClassification)).map(p => {
      const pr = p.price || {}, was = /^Rs/.test(pr.basePrice || '') ? money(pr.basePrice) : 0, member = pr.isTiedToSubscription || (pr.serviceBranding || []).some(b => b !== 'NONE');      // a price for PS Plus members only is not everyone's price
      return { id: p.id, t: p.name, on: (p.platforms || []).join(', '), ...(pr.isFree ? { now: 0, was: 0 } : was ? { now: (!member && money(pr.discountedPrice)) || was, was } : {}) };
    }),
};
/** The same game first, then other editions of it. Those keep their own name, so the pop-up can say which one it is. */
function matches(list, title) {
  const g = key(title), f = kin(title), own = list.filter(x => key(x.t) === g), other = list.filter(x => key(x.t) !== g && kin(x.t) === f);
  return [...own.slice(0, 3).map(({ t, ...x }) => x), ...other.slice(0, 3).map(x => ({ ...x, t: x.t.replace(/[™®©]/g, '') }))];
}
async function xboxPrices(ids) {
  const out = {}, chunks = []; for (let i = 0; i < ids.length; i += 20) chunks.push(ids.slice(i, i + 20));
  await pool(chunks, 4, async c => {
    for (const p of json(await get(MS + 'products?market=IN&languages=en-IN&fieldsTemplate=Details&bigIds=' + c.join()))?.Products || []) {
      const a = (p.DisplaySkuAvailabilities || []).filter(s => s.Sku?.SkuType === 'full' && !s.Sku.Properties?.IsTrial).flatMap(s => s.Availabilities || []).filter(x => x.Actions?.includes('Purchase') && x.Actions.includes('Browse') && x.OrderManagementData?.Price?.CurrencyCode === 'INR');
      const paid = a.find(x => x.OrderManagementData.Price.MSRP > 0), pr = paid?.OrderManagementData.Price, end = Date.parse(paid?.Conditions?.EndDate) || 0, gen = p.Properties?.XboxConsoleGenCompatible || [];
      const pc = a.some(x => (x.Conditions?.ClientConditions?.AllowedPlatforms || []).some(z => z.PlatformName === 'Windows.Desktop'));
      out[p.ProductId] = { ...(pr ? { now: Math.round(pr.ListPrice), was: pr.MSRP } : a.length ? { now: 0, was: 0 } : {}), ends: pr && pr.ListPrice < pr.MSRP && end < Date.now() + 120 * DAY ? end : 0, on: [gen.includes('ConsoleGen9') && 'Series X|S', gen.includes('ConsoleGen8') && 'Xbox One', pc && 'PC'].filter(Boolean).join(', ') };
    }
  });
  return out;
}
/** Looks for every game on the page in the other stores too, sale or no sale. A game is searched once and remembered; its price is read again in every full run (PlayStation: once a day). */
async function everyStore(deals, now) {
  const old = read(FILE.games, { games: {} }).games || {}, games = {}, keep = Object.entries(old).filter(([, e]) => now - e.seen < 14 * DAY);
  for (const d of deals.slice().sort((a, b) => a.rank - b.rank)) {
    const g = key(d.title), e = games[g] ||= { ...old[g], t: d.title }; e.seen = now; if (d.title.length < e.t.length) e.t = d.title;
    const app = d.store === 'Steam' ? d.id : d.app; if (app && !e.Steam?.o.length) e.Steam = { at: now, o: [{ id: app }] };      // Steam's number is already known
  }
  const list = Object.values(games), late = { Steam: 30 * DAY, Xbox: 30 * DAY, PlayStation: 20 * HOUR };
  await Promise.all(Object.keys(FIND).map(async s => {
    let silent = 0; const todo = list.filter(e => !e[s] || now - e[s].at > (e[s].o.length ? late[s] : 7 * DAY)).sort((a, b) => (a[s]?.at || 0) - (b[s]?.at || 0)).slice(0, LOOK);
    await pool(todo, 4, async e => {
      if (silent > 3 || Date.now() - now > 150e3) return;             // a store that stops answering is left alone until the next run
      const r = await FIND[s](words(e.t)); if (!r) { silent++; return; } silent = 0;
      e[s] = { at: now, o: matches(r, e.t).map(o => s === 'PlayStation' ? { ...o, at: now, link: 'https://store.playstation.com/en-in/product/' + o.id } : o) };
    });
  }));
  const ids = s => uniq(list.flatMap(e => e[s]?.o.map(o => o.id) || []));
  const [st, xb, map] = await Promise.all([steamInfo(ids('Steam')), xboxPrices(ids('Xbox')), get('https://store-content-ipv4.ak.epicgames.com/api/content/productmapping').then(json)]);
  const onEpic = new Map(Object.values(map || {}).map(x => [key(String(x).replace(/--?[0-9a-f]{6}$/, '').replace(/-/g, ' ')), String(x)]));
  for (const [g, e] of Object.entries(games)) {
    for (const o of e.Steam?.o || []) { const i = st[o.id]; if (!i) continue; delete o.now; delete o.was; Object.assign(o, { on: 'PC', at: now, ends: i.ends, soon: i.soon || undefined, link: 'https://store.steampowered.com/app/' + o.id + '/' }, i.free ? { now: 0, was: 0 } : i.now > 0 ? { now: i.now, was: i.was } : {}); }
    if (e.Steam) e.Steam.o = e.Steam.o.filter(o => !st[o.id]?.type);      // an add-on or a demo with the same name is not the game
    for (const o of e.Xbox?.o || []) { const i = xb[o.id]; if (!i) continue; delete o.now; delete o.was; Object.assign(o, i, { at: now, link: 'https://www.xbox.com/en-IN/games/store/' + slug(o.t || e.t) + '/' + o.id }); }
    for (const n of Object.keys(FIND)) if (e[n]?.o.some(o => o.now !== undefined)) e[n].o = e[n].o.filter(o => o.now !== undefined);      // Game Pass has its own entry without a price: not needed next to the real one
    if (onEpic.has(g)) e.Epic = onEpic.get(g);
  }
  write(FILE.games, { at: now, games: { ...Object.fromEntries(keep), ...games } });
  return list.filter(e => e.Steam && e.Xbox && e.PlayStation).length;
}

/* ------------------------------------------------------------------ games that are still to come */

const RELEASE = { include_release: true }, PRE = /[\s(–-]*pre-?order\)?\s*$/i;
const plain = t => words(String(t).replace(PRE, '').replace(/\bpremium plus\b/i, 'Premium'));      // "Danganronpa 2x2 (Pre-Order)", "EXODUS Digital Deluxe Edition"
const standard = t => key(String(t).replace(PRE, '')) === key(plain(t));
const extra = t => /\b(upgrade|bundle|trilogy|pack)\b/i.test(t);
const dayOf = t => ist(t).slice(0, 10), yearEnd = t => /-12-31$/.test(dayOf(t)) || /-12-31T/.test(new Date(t).toISOString());      // stores write 31 December when they only know the year

/** What each store says is coming. Each answers on its own; the last good answer of a store stays until it answers again. */
const SOON = {
  /** The 100 games Steam's players wish for most. */
  async Steam() {
    const t = must(await get('https://store.steampowered.com/search/results/?query&start=0&count=100&filter=popularwishlist&cc=IN&l=english&infinite=1&category1=998'), 'Steam');
    const ids = uniq([...(json(t)?.results_html || '').matchAll(/data-ds-appid="(\d+)"/g)].map(m => +m[1])), info = await steamInfo(ids, RELEASE);
    return ids.map((id, i) => ({ id, i, e: info[id] })).filter(({ e }) => e?.soon && e.name && !e.type && !e.adult).map(({ id, i, e }) => steamSoon(id, e, i + 1));
  },
  async Xbox() {
    const html = await getAll(['MostPopular+desc', 'WishlistCountTotal+desc', 'ReleaseDate+asc'].map(o => 'https://www.xbox.com/en-IN/games/browse/DynamicChannel.GamesComingSoon?orderby=' + o)), out = new Map(); must(html[0], 'Xbox');
    html.forEach((h, page) => {
      let c; try { c = xboxState(h).core2; } catch (e) { if (!page) throw e; return; }
      (Object.values(c.channels.channelData)[0]?.data?.products || []).forEach((x, i) => { const p = c.products.productSummaries[x.productId]; if (p?.productKind === 'Game' && !extra(p.title) && !out.has(p.productId)) out.set(p.productId, xboxSoon(p, page ? 999 : i + 1)); });
    });
    return [...out.values()];
  },
  /** Sony's pre-orders, best sellers first. The list has no dates, so they are read from each game's own page, and remembered. */
  async PlayStation(old, now) {
    const list = (await psList('3bf499d7-7acf-4931-97dd-2667494ee2c9', [0]))[0].products.filter(p => p.storeDisplayClassification !== 'ADD_ON_PACK' && !extra(p.name)), was = new Map(old.map(r => [r.id, r]));
    const rows = list.map((p, i) => { const b = p.price?.basePrice || '', o = was.get(p.id) || {}; return { id: p.id, t: p.name, ed: p.storeDisplayClassification !== 'FULL_GAME' || undefined, at: o.at || 0, when: o.when || '', seen: o.seen || 0, price: /^Rs/.test(b) ? money(b) : p.price?.isFree ? 0 : undefined, link: 'https://store.playstation.com/en-in/product/' + p.id, img: psArt(p, ['SIXTEEN_BY_NINE_BANNER', 'GAMEHUB_COVER_ART', 'FOUR_BY_THREE_BANNER']), poster: psArt(p, ['PORTRAIT_BANNER', 'MASTER', 'EDITION_KEY_ART']), hero: psArt(p, ['BACKGROUND', 'GAMEHUB_COVER_ART']), on: (p.platforms || []).join(', '), rank: i + 1 }; });
    await pool(rows.filter(r => standard(r.t)).slice(0, 24).filter(r => now - r.seen > 3 * DAY || r.when === 'day' && r.at < now + 2 * DAY), 4, async r => {
      const h = await get(r.link); if (!h) return;
      const said = (h.match(/releaseDate-value"[^>]*>([^<]+)</) || [])[1] || '', at = Date.parse((h.match(/"releaseDate":"(\d{4}-[^"]+)"/) || [])[1]) || 0;
      Object.assign(r, { at, seen: now, when: !at ? '' : /^\d+\/\d+\/\d{4}$/.test(said) && !yearEnd(at) ? 'day' : /^\d{4}$/.test(said) || yearEnd(at) ? 'year' : 'month' });
    });
    return rows;
  },
};
function steamSoon(id, e, rank) { return { id, t: e.name, at: e.when ? e.date : 0, when: e.when, price: e.free ? 0 : e.now > 0 ? e.now : undefined, link: `https://store.steampowered.com/app/${id}/`, img: e.img, poster: e.poster, hero: e.hero, on: 'PC', rank }; }
function xboxSoon(p, rank) {
  const at = Date.parse(p.releaseDate) || 0, s = (p.specificPrices?.purchaseable || []).find(a => a.eligibilityInfo?.eligibility === 'None'), im = p.images || {}, url = (x, w) => x?.url ? x.url + '?w=' + w + '&q=80' : '', on = p.availableOn || [];
  return { id: p.productId, t: p.title, at, when: !at ? '' : yearEnd(at) ? 'year' : 'day', price: s?.listPrice > 0 && s.currency === 'INR' ? Math.round(s.listPrice) : undefined, link: `https://www.xbox.com/en-IN/games/store/${slug(p.title)}/${p.productId}`, img: url(im.superHeroArt, 480), poster: url(im.poster, 480), hero: url(im.superHeroArt, 1600), on: [on.includes('XboxSeriesX') && 'Series X|S', on.includes('XboxOne') && 'Xbox One', on.includes('PC') && 'PC'].filter(Boolean).join(', '), rank };
}

/** One list out of the three: a game once, its first day in India, and every store that has it. Nothing in here asks the internet. */
export function upcoming(raw, mine, now) {
  const games = new Map(), LIMIT = { Steam: 100, PlayStation: 16, Xbox: 25 }, sane = r => r.when && r.at > now - DAY && r.at < now + 3 * 365 * DAY;
  for (const s of ['Steam', 'PlayStation', 'Xbox']) {
    const best = new Map();                                      // the normal edition speaks for the game; a deluxe one only if there is no other
    for (const r of raw[s]?.rows || []) { const k = key(plain(r.t)), h = best.get(k), x = { ...r, std: !r.ed && standard(r.t) }; if (!k) continue; best.set(k, { ...(!h || x.std && !h.std ? x : h), rank: Math.min(x.rank, h?.rank || 999) }); }
    for (const [k, r] of best) { const g = games.get(k) || { k, t: plain(r.t), rank: 999, main: false, offers: [] }; g.rank = Math.min(g.rank, r.rank); g.main ||= r.rank <= LIMIT[s]; g.offers.push({ s, ...r }); games.set(k, g); }
  }
  for (const g of games.values()) for (const [s, r] of Object.entries(raw.seen?.[g.k] || {})) {      // stores that do not list it as coming: out there already, or coming but less known
    if (!r?.link || g.offers.some(o => o.s === s)) continue;
    if (r.out) (g.out ||= []).push({ s, early: r.early || undefined }); else if (sane(r)) g.offers.push({ s, std: true, ...r });
    g.spare ||= r;
  }
  const list = [];
  for (const g of games.values()) {
    const own = g.offers.filter(o => o.std && sane(o)), some = own.length ? own : g.offers.filter(sane), exact = some.filter(o => o.when === 'day');
    const o = exact.length ? exact.reduce((a, b) => b.at < a.at ? b : a) : ['month', 'quarter', 'year'].map(w => some.find(x => x.when === w)).find(Boolean); if (!o || !g.main) continue;
    const art = f => safeUrl(g.offers.map(x => x[f]).find(Boolean) || g.spare?.[f]);
    list.push({ k: g.k, t: g.t, at: o.at, when: o.when, rank: g.rank, poster: art('poster'), img: art('img'), hero: art('hero'), out: g.out,
      on: g.offers.map(x => ({ s: x.s, link: x.link, price: x.std ? x.price : undefined, info: x.on || undefined, at: o.when === 'day' && x.std && x.when === 'day' && sane(x) && dayOf(x.at) !== dayOf(o.at) ? x.at : undefined })) });
  }
  const near = list.filter(g => g.when === 'day').sort((a, b) => a.rank - b.rank).slice(0, 36), later = list.filter(g => g.when !== 'day').sort((a, b) => a.rank - b.rank).slice(0, 12);
  let all = [...(raw.out || []).filter(g => now - g.at < 3 * DAY && !near.some(x => x.k === g.k)), ...near, ...later];
  for (const m of mine) {                                        // his own lines have the last word
    const k = key(plain(m.t)), i = all.findIndex(g => g.k === k); let g = all[i] || list.find(x => x.k === k);
    if (m.hide) { if (i >= 0) all.splice(i, 1); continue; }
    if (!g && !(m.at > now - DAY)) continue;
    const from = /steampowered/.test(m.link) ? 'Steam' : /xbox\.com/.test(m.link) ? 'Xbox' : /playstation\.com/.test(m.link) ? 'PlayStation' : 'Official page', link = m.link && { s: from, link: m.link };
    g = { ...(g || { k, t: m.t, rank: 0, poster: '', img: '', hero: '', on: [] }), ...(m.at ? { at: m.at, when: 'day' } : {}), note: m.note || undefined, first: m.first || undefined };
    if (link && !g.on.some(o => o.s === from)) g.on = [...g.on, link];
    if (g.at > now - 3 * DAY) i >= 0 ? all[i] = g : all.push(g);
  }
  return all.sort((a, b) => (a.when !== 'day') - (b.when !== 'day') || a.at - b.at || a.rank - b.rank);
}

/** Asks the stores, and looks each game up where it is not announced: Forza Horizon 6 comes to PlayStation, and is out on Steam and Xbox. */
async function askSoon(raw, now) {
  const before = (raw.list || []).filter(g => g.when === 'day' && g.at <= now && now - g.at < 3 * DAY); let good = 0, last;
  await Promise.all(Object.entries(SOON).map(async ([s, ask]) => { try { const rows = await ask(raw[s]?.rows || [], now); if (!rows.length) throw new Error(s + ' has no list of coming games'); raw[s] = { at: now, rows }; good++; } catch (e) { last = e; } }));
  if (!good) throw last;
  const old = raw.seen || {}, seen = raw.seen = {}, todo = [];
  for (const g of upcoming(raw, [], now).filter(g => g.when === 'day')) { seen[g.k] = old[g.k] || { t: 0 }; if (now - seen[g.k].t > 3 * DAY) todo.push(g); }
  const silent = { Steam: 0, Xbox: 0 };
  await pool(todo.slice(0, LOOK), 4, async g => {
    const e = { t: now }, has = s => g.on.some(o => o.s === s), same = t => key(plain(t)) === g.k && standard(t); let ok = true;
    if (!has('Steam') && silent.Steam < 3) { const r = await FIND.Steam(g.t); if (r) { const m = r.find(x => same(x.t)); if (m) e.Steam = { id: m.id }; } else { silent.Steam++; ok = false; } }
    if (!has('Xbox') && silent.Xbox < 3) { const r = await xboxSearch(g.t); if (r) { const m = r.filter(p => same(p.title) && Date.parse(p.releaseDate)).map(p => xboxSoon(p, 999))[0]; if (m) e.Xbox = { ...m, out: m.at <= now }; } else { silent.Xbox++; ok = false; } }
    if (ok) seen[g.k] = e;
  });
  const info = await steamInfo(uniq([...Object.values(seen).map(e => e.Steam?.id), ...before.map(g => +(g.on.find(o => o.s === 'Steam')?.link.match(/app\/(\d+)/) || [])[1])].filter(Boolean)), RELEASE);
  for (const e of Object.values(seen)) { const i = e.Steam && info[e.Steam.id]; if (!i) continue; if (i.type || i.adult) { delete e.Steam; continue; } e.Steam = { ...steamSoon(e.Steam.id, { ...i, name: i.name || '' }, 999), out: !i.soon, early: i.early }; }
  // a launch day that has passed: it is out, unless Steam still says "coming soon"
  const listed = new Set(upcoming({ ...raw, out: [] }, [], now).map(g => g.k));
  raw.out = [...(raw.out || []).filter(g => now - g.at < 3 * DAY), ...before.filter(g => { const id = +(g.on.find(o => o.s === 'Steam')?.link.match(/app\/(\d+)/) || [])[1]; return !id || info[id] && !info[id].soon; }).map(g => ({ ...g, done: 1 }))].filter((g, i, a) => !listed.has(g.k) && a.findIndex(x => x.k === g.k) === i);
  return upcoming(raw, [], now).length;
}

/* ------------------------------------------------------------------ choosing what to show */

const good = d => !d.rating || d.rating >= 72;
export function choose(deals) {
  const low = {}; for (const d of deals) { const k = family(d.title); if (d.cur === 'INR' && (!low[k] || d.now < low[k].now - 5)) low[k] = d; }
  const best = d => low[family(d.title)] || d, size = { Steam: 200, Xbox: 100, PlayStation: 100, Epic: 40 };
  const take = (list, max, cap) => { const seen = new Set(), used = {}, out = []; for (const x of list) { const d = best(x), k = family(d.title); if (out.length >= max || seen.has(k) || !good(d) || (used[d.store] || 0) >= cap[d.store]) continue; seen.add(k); used[d.store] = (used[d.store] || 0) + 1; out.push(d.key); } return out; };
  const by = (list, f) => list.map(d => [f(d), d]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const pop = d => 35 * (1 - Math.min(1, d.rank / size[d.store])), sure = d => d.rating || d.store === 'PlayStation';
  const top = take(by(deals.filter(d => d.off >= 40 && good(d) && sure(d)), d => d.off * 0.45 + pop(d) + (d.rating || 75) * 0.2 - (d.cur === 'USD' ? 14 : 0)), 48, { Steam: 24, PlayStation: 12, Xbox: 12, Epic: 4 });
  const cheap = take(by(deals.filter(d => d.cur === 'INR' && d.now <= 500 && d.off >= 50 && good(d) && sure(d) && (d.store !== 'Steam' || d.reviews >= 1000)), d => (d.was - d.now) / 60 + pop(d) + (d.rating || 75) * 0.2), 72, { Steam: 40, PlayStation: 24, Xbox: 24, Epic: 0 });
  return { top, cheap };
}
/** When most of a store's deals end at the same moment, that moment is the end of its sale. */
function saleEnd(deals, now) {
  const n = {}; for (const d of deals) if (d.ends > now) n[d.ends] = (n[d.ends] || 0) + 1;
  const [t, c] = Object.entries(n).sort((a, b) => b[1] - a[1])[0] || []; return c >= 5 ? +t : 0;
}

/** A sale's name from the store's own news, for as long as such sales run. */
function saleName(store, news, now) {
  const re = /\b((?:Winter|Summer|Spring|Autumn|Halloween|Holiday|January|Lunar New Year) Sale)\b/i;
  const hit = news.find(n => n.store === store && now - n.date < 17.5 * DAY && re.test(n.title));
  return hit ? store + ' ' + hit.title.match(re)[1] : '';
}

/* ------------------------------------------------------------------ the run */

export async function run(full) {
  const now = Date.now(), log = { free: [], news: [], status: {}, videos: [], rate: 90, ...read(FILE.log, {}) }, st = log.status;
  let deals = read(FILE.deals, { deals: [] }).deals; const had = new Set(deals.map(d => d.store)), old = new Map(deals.map(d => [d.key, d]));
  full ||= STORES.some(s => !st[s] || (now - st[s].ok > FULL_EVERY && now - st[s].tried > RETRY));

  const guard = async (name, fn, spare) => {
    const s = st[name] = { ok: 0, rows: 0, total: 0, ...st[name], tried: now };
    try { const n = await fn(s); if (!n) throw new Error('No games came back'); Object.assign(s, { ok: now, rows: n, note: 'OK' }); }
    catch (e) {
      s.note = String(e?.message || e).slice(0, 160);
      const r = spare && await spare(s).catch(() => 0);
      if (r) Object.assign(s, { rows: r, note: s.note + ' (used the Google Sheet)' });
      console.error(`${name}: ${s.note}`);
    }
  };
  const saveDeals = (store, list, at) => { const first = !had.has(store); deals = deals.filter(d => d.store !== store).concat(list.map(d => { const key = store + '|' + d.id; return { ...d, key, store, img: safeUrl(d.img), since: old.get(key)?.since ?? (first ? 1 : now), at: d.at || at }; })); return list.length; };
  const saveFree = list => { for (const f of list) { const o = log.free.find(x => x.key === f.key); if (!o) { log.free.push({ dateOnly: 0, hero: '', event: '', eventNo: 0, ...f, since: now }); continue; } for (const k in f) if (f[k] !== '' && f[k] !== 0 && f[k] !== undefined && !(k === 'start' && f.store === 'Steam')) o[k] = f[k]; } return list.length; };
  const store = (name, fn) => guard(name, async s => { const r = await fn(now); if (!r.deals.length) return 0; s.total = r.total; if (r.free) saveFree(r.free); return saveDeals(name, r.deals, now); },
    async s => { const r = await spareDeals(name, s.ok, now); if (!r.length) return 0; s.ok = Math.max(...r.map(d => d.at)); return saveDeals(name, r, now); });

  if (!log.free.length) saveFree(await spareFree().catch(() => []));      // the very first run starts with the history the sheet already has
  await Promise.all([
    guard('Free games', async () => { const r = await epicFree(now); saveFree(r); return r.length; }, async () => saveFree((await spareFree()).filter(f => f.store === 'Epic' && (!f.end || f.end > now)))),
    guard('News', async () => { const n = await blogs(now); saveFree(n.free); const m = new Map([...log.news, ...n.news].map(x => [x.link, x])); log.news = [...m.values()].filter(x => now - x.date < 45 * DAY).sort((a, b) => b.date - a.date); return log.news.length || 1; }),
    guard('Videos', async () => { log.videos = await videos(log); return log.videos.length; }),
    ...(full ? [guard('Dollar', async () => { log.rate = await dollar(); return 1; }), store('Steam', steam), store('Xbox', xbox), store('PlayStation', playstation), store('Epic', epicDeals)] : []),
    ...(full || !log.soon?.list?.length ? [guard('Upcoming', () => askSoon(log.soon ||= {}, now))] : []),
  ]);

  if (!Object.values(st).some(s => s.ok === now)) return false;          // nothing answered: change nothing
  deals = deals.filter(d => (!d.ends || d.ends > now) && now - d.at < 4 * DAY && safeUrl(d.link) && d.now > 0 && d.was > d.now);
  log.free = log.free.filter(f => !f.end || now - f.end < 120 * DAY);
  await slideArt(log.free.filter(f => !f.end || f.end > now)).catch(e => console.error('Slide pictures: ' + e.message));
  let mine = myPage(''); try { mine = myPage(fs.readFileSync(path.join(ROOT, FILE.mine), 'utf8')); } catch { /* no file, no announcements */ }
  const soon = upcoming(log.soon || {}, mine.soon, now); if (log.soon) log.soon.list = soon;
  const of = s => deals.filter(d => d.store === s);
  const sales = STORES.map(s => { const m = mine.sales[s], on = m && (!m.end || m.end > now); return { store: s, name: on ? m.name : of(s).length >= 20 ? saleName(s, log.news, now) : '', end: (on && m.end) || saleEnd(of(s), now), rows: of(s).length, total: st[s]?.total || 0, at: st[s]?.ok || 0 }; });
  deals.sort((a, b) => STORES.indexOf(a.store) - STORES.indexOf(b.store) || a.rank - b.rank);
  const pick = choose(deals), group = {};
  for (const d of deals) (group[key(d.title)] ||= []).push(d);
  const out = deals.map(d => { const also = {}; for (const x of group[key(d.title)]) if (x.store !== d.store && (!also[x.store] || x.now < also[x.store].now)) also[x.store] = { store: x.store, now: x.now, cur: x.cur, link: x.link }; const a = Object.values(also); return { ...d, g: key(d.title), also: a.length ? a : undefined }; });
  const free = log.free.filter(f => f.event && f.eventNo || !f.end || f.end > now - 2 * DAY).map(f => f.type === 'keep' ? { ...f, g: key(f.title) } : f);
  write(FILE.deals, { at: now, rate: log.rate, top: pick.top, cheap: pick.cheap, deals: out });
  write(FILE.home, { at: now, free, sales, videos: log.videos, wall: log.wall?.length ? log.wall.map(x => x.id) : WALL, video: mine.video, soon, posts: mine.posts.filter(p => !p.end || p.end > now), news: log.news.filter(n => now - n.date < (/free play days/i.test(n.title) ? 5 : 30) * DAY).slice(0, 6) });
  if (full) await guard('Every store', () => everyStore(deals, now));      // last, so a slow store never holds back the page's own prices
  write(FILE.log, log);
  const bad = Object.entries(st).filter(([, s]) => s.note !== 'OK').map(([n, s]) => `${n}: ${s.note}`);
  console.log(`${full ? 'Full' : 'Quick'} update: ${STORES.map(s => s + ' ' + of(s).length).join(', ')}, free ${free.length}, upcoming ${soon.length}, videos ${log.videos.length}, ${Math.round((Date.now() - now) / 100) / 10} s${bad.length ? '\nNot fresh: ' + bad.join('; ') : ''}`);
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!await run(process.argv.includes('full'))) { console.error('Nothing answered at all. The page keeps its last good prices.'); process.exitCode = 1; }
}
