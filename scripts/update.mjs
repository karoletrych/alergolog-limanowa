#!/usr/bin/env node
// Pobiera kolejki NFZ (Małopolska, poradnie alergologiczne), scala z ręcznie
// zweryfikowanymi placówkami z Limanowej i zapisuje data/data.json + data/data.js.
// Uruchomienie: npm run update

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { curated, checkedAt } from './curated.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
const GEOCODE_FILE = path.join(ROOT, 'scripts', 'geocode.json');

const NFZ_API = 'https://api.nfz.gov.pl/app-itl-api';
const PROVINCE = '06'; // małopolskie
const BENEFIT = 'PORADNIA ALERGOLOGICZNA';
const ORIGIN = { name: 'Limanowa', lat: 49.7019, lon: 20.4223 };
const PAGE_LIMIT = 25;
// Limit API to 10 zapytań na sekundę. Odstępy między startami żądań (160 ms)
// i maks. 3 równoległe żądania dają ok. 6 zapytań/s – z zapasem.
const MIN_REQUEST_GAP_MS = 160;
const DETAIL_CONCURRENCY = 3;
const REQUEST_RETRIES = 4;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ───────────────────────────── formatowanie tekstu ─────────────────────────────

function stripDiacritics(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L');
}

function slugify(text) {
  return stripDiacritics(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function haversineKm(a, b) {
  const R = 6371.0088;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Poprawki literówek w surowych nazwach z API NFZ.
const RAW_PROVIDER_FIXES = new Map([
  [
    'ALFA SPÓŁKA Z OGRANICZONA ODPWIEDZIALNOSCIA SPÓŁKA KOMANDYTOWA',
    'ALFA SPÓŁKA Z OGRANICZONĄ ODPOWIEDZIALNOŚCIĄ SPÓŁKA KOMANDYTOWA',
  ],
]);

// Skróty, które w nazwach zapisujemy małymi literami z kropką.
const LOWER_DOTTED = new Set([
  'sp.', 'sp. k.', 'sp. j.', 'sp. c.', 'o.o.', 'im.', 'św.', 'ks.', 'dr.', 'prof.', 'al.', 'ul.', 'os.', 'z',
]);
// "sp. k.", "sp. j.", "sp. c." – druga część skrótu zapisywana małymi literami po "sp.".
const LEGAL_PARTNERS = new Set(['k.', 'j.', 'c.']);

// Słowa zapisywane małymi literami wewnątrz nazw własnych (nie na początku).
const SMALL_WORDS_NAME = new Set([
  'z', 'i', 'w', 'we', 'na', 'do', 'dla', 'od', 'po', 'oraz', 'a', 'o', 'przy', 'pod', 'nad', 'bez', 'ze',
]);
const SMALL_WORDS_ADDRESS = new Set(['z', 'i', 'w', 'we']);

// Akronimy i skróty, które zostają wielkimi literami.
const KEEP_UPPER = new Set([
  'zoz', 'nzoz', 'ipl', 'pzu', 'lux', 'med', 'all', 'cm', 'wss', 'ns', 's.a.', 'itl', 'nfz',
]);

function thingCaseWord(part) {
  if (!part) return part;
  const lower = part.toLowerCase();
  const plain = stripDiacritics(lower);
  if (KEEP_UPPER.has(plain)) return part.toUpperCase();
  if (/^[\p{L}]\.$/u.test(part)) return part.toUpperCase(); // inicjał, np. J.
  if (/^\d/.test(part)) return part.toUpperCase(); // numery, np. 4A, 180A, 317/4
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function titleToken(rawToken, { isFirst, smallWords, lowerDotted, prevToken }) {
  const match = rawToken.match(/^(["'(„]*)(.*?)(["'),;:!?…]*)$/u);
  if (!match) return rawToken;
  let [, pre, core, post] = match;
  pre = pre.replace(/["„]/g, '„');
  post = post.replace(/["”]/g, '”');
  if (!core) return pre + core + post;

  const lowerCore = core.toLowerCase();
  const plainCore = stripDiacritics(lowerCore);

  if (lowerDotted && prevToken === 'sp.' && LEGAL_PARTNERS.has(lowerCore)) {
    return pre + lowerCore + post;
  }
  if (lowerDotted && (LOWER_DOTTED.has(lowerCore) || (LOWER_DOTTED.has(plainCore) && core.endsWith('.')))) {
    return pre + lowerCore + post;
  }
  if (!isFirst && smallWords.has(plainCore)) {
    return pre + lowerCore + post;
  }
  if (/^\d/.test(core)) {
    return pre + core.toUpperCase() + post;
  }
  const parts = core.split('-').map(thingCaseWord);
  return pre + parts.join('-') + post;
}

// Porządkuje wielkie litery z API: spacje przy skrótach, cudzysłowy, myślniki.
function tidyUppercase(raw) {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(?<![\p{L}\p{N}])(IM|KS|ŚW|PROF|DR|AL|OS|UL)\.(?=[A-ZĄĆĘŁŃÓŚŹŻ])/gu, '$1. ')
    .replace(/(^|[\s(])([A-ZĄĆĘŁŃÓŚŹŻ])\.(?=[A-ZĄĆĘŁŃÓŚŹŻ]{2,})/gu, '$1$2. ')
    .replace(/([A-ZĄĆĘŁŃÓŚŹŻ])"(?=[A-ZĄĆĘŁŃÓŚŹŻ])/gu, '$1 "')
    .replace(/\s+-\s+/g, ' – ');
}

function replaceLegalForms(text) {
  return text
    .replace(/(?<![\p{L}\p{N}])SP\.?\s*Z\s*O\.?\s*O\.?(?=\s|$|[),"])/gu, 'sp. z o.o.')
    .replace(/(?<![\p{L}\p{N}])SPÓŁKA\s+Z\s+OGRANICZONĄ\s+ODPOWIEDZIALNOŚCIĄ(?![\p{L}\p{N}])/gu, 'sp. z o.o.')
    .replace(/(?<![\p{L}\p{N}])SPÓŁKA\s+KOMANDYTOWA(?![\p{L}\p{N}])/gu, 'sp. k.')
    .replace(/(?<![\p{L}\p{N}])SPÓŁKA\s+JAWNA(?![\p{L}\p{N}])/gu, 'sp. j.')
    .replace(/(?<![\p{L}\p{N}])SPÓŁKA\s+CYWILNA(?![\p{L}\p{N}])/gu, 'sp. c.')
    .replace(/(?<![\p{L}\p{N}])SPÓŁKA\s+AKCYJNA(?![\p{L}\p{N}])/gu, 'S.A.');
}

function formatName(raw, fixMap) {
  let text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  text = fixMap?.get(text) ?? text;
  text = replaceLegalForms(tidyUppercase(text));
  return text
    .split(' ')
    .map((token, index, tokens) =>
      titleToken(token, {
        isFirst: index === 0,
        smallWords: SMALL_WORDS_NAME,
        lowerDotted: true,
        prevToken: index > 0 ? tokens[index - 1].toLowerCase().replace(/["„”]/g, '') : '',
      }),
    )
    .join(' ');
}

const ADDRESS_PREFIXES = [
  [/^UL\.\s+UL\.\s+/i, 'ul. '],
  [/^UL\.\s+AL\.\s+/i, 'al. '],
  [/^UL\.\s+OS\.\s+/i, 'os. '],
  [/^UL\.\s+/i, 'ul. '],
  [/^AL\.\s+/i, 'al. '],
  [/^ALEJE\s+/i, 'al. '],
  [/^OS\.\s+/i, 'os. '],
];

function formatAddress(raw) {
  let text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  // "4 A" → "4A"
  text = text.replace(/\b(\d+)\s+([A-ZĄĆĘŁŃÓŚŹŻ])(?=\s|$)/g, '$1$2');
  // zakresy numerów: "1-3", "2 - 2A" → "1–3", "2–2A"
  text = text.replace(/(\d)\s*-\s*(\d)/g, '$1–$2');

  let prefix = '';
  for (const [pattern, replacement] of ADDRESS_PREFIXES) {
    if (pattern.test(text)) {
      prefix = replacement;
      text = text.replace(pattern, '');
      break;
    }
  }
  const street = text
    .split(' ')
    .map((token, index) => titleToken(token, { isFirst: index === 0, smallWords: SMALL_WORDS_ADDRESS, lowerDotted: true }))
    .join(' ');
  return prefix + street;
}

function formatLocality(raw) {
  return String(raw ?? '')
    .trim()
    .split('-')
    .map((part) => formatName(part))
    .join('-');
}

function phoneParts(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  const match = text.match(/^\+?48\s*(.+)$/);
  const rest = (match ? match[1] : text).trim();
  const extMatch = rest.match(/^(.*?)\s*(wew\.?\s*\d+)$/i);
  const main = extMatch ? extMatch[1] : rest;
  const ext = extMatch ? extMatch[2].replace(/\s+/g, ' ') : '';
  const digits = main.replace(/\D/g, '');
  if (digits.length !== 9) {
    return digits ? { display: ext ? `${main.trim()} ${ext}` : main.trim(), tel: `+48${digits}`, digits } : null;
  }
  const display =
    /^[5-8]/.test(digits)
      ? `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`
      : `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 7)} ${digits.slice(7)}`;
  return { display: ext ? `${display} ${ext}` : display, tel: `+48${digits}`, digits };
}

// ───────────────────────────── NFZ API ─────────────────────────────

let nextSlotStart = 0;

async function reserveSlot() {
  const now = Date.now();
  const start = Math.max(now, nextSlotStart);
  nextSlotStart = start + MIN_REQUEST_GAP_MS;
  const wait = start - now;
  if (wait > 0) await sleep(wait);
}

async function fetchJson(url) {
  let lastError;
  for (let attempt = 1; attempt <= REQUEST_RETRIES; attempt += 1) {
    try {
      await reserveSlot();
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'AlergoLimanowa/1.0 (+https://github.com/karoletrych/alergolog-limanowa)',
        },
      });
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('retry-after'));
        lastError = new Error(`HTTP 429 (limit zapytań) dla ${url}`);
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500 * attempt);
        continue;
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} dla ${url}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < REQUEST_RETRIES) await sleep(700 * attempt);
    }
  }
  throw lastError;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current], current);
    }
  });
  await Promise.all(runners);
  return results;
}

async function fetchQueues(caseType, label) {
  const items = [];
  let page = 1;
  let lastPage = 1;
  do {
    const params = new URLSearchParams({
      case: String(caseType),
      benefit: BENEFIT,
      province: PROVINCE,
      page: String(page),
      limit: String(PAGE_LIMIT),
      format: 'json',
    });
    const json = await fetchJson(`${NFZ_API}/queues?${params}`);
    if (!json || !Array.isArray(json.data)) {
      throw new Error('Nieoczekiwana odpowiedź API NFZ (brak tablicy data)');
    }
    items.push(...json.data);
    const count = Number(json.meta?.count ?? items.length);
    lastPage = Math.max(1, Math.ceil(count / PAGE_LIMIT));
    page += 1;
  } while (page <= lastPage);

  if (items.length === 0) return [];

  // Lista /queues nie zawiera statystyk – trzeba pobrać szczegóły każdej kolejki.
  console.log(`  ${label}: pobrano listę (${items.length}), pobieram statystyki kolejek...`);
  return mapLimit(items, DETAIL_CONCURRENCY, async (item) => {
    try {
      const json = await fetchJson(`${NFZ_API}/queues/${encodeURIComponent(item.id)}?format=json`);
      if (!json?.data?.attributes) throw new Error('odpowiedź bez data.attributes');
      return json.data;
    } catch (error) {
      console.warn(`  ! Nie udało się pobrać szczegółów kolejki ${item.id}: ${error.message}`);
      return { ...item, _detailError: error.message };
    }
  });
}

function statsOf(queue, previousStats) {
  if (!queue?.attributes) {
    return { awaiting: null, removed: null, averagePeriod: null, dataMonth: null };
  }
  if (queue._detailError && previousStats?.has(queue.id)) {
    return { ...previousStats.get(queue.id), stale: true };
  }
  const providerData = queue.attributes.statistics?.['provider-data'] ?? null;
  if (!providerData) {
    return { awaiting: null, removed: null, averagePeriod: null, dataMonth: null };
  }
  const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  return {
    awaiting: numberOrNull(providerData.awaiting),
    removed: numberOrNull(providerData.removed),
    averagePeriod: numberOrNull(providerData['average-period']),
    dataMonth: providerData.update ?? null,
  };
}

// ───────────────────────────── budowa danych ─────────────────────────────

async function loadJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function main() {
  const geocode = await loadJson(GEOCODE_FILE, {});
  const previous = await loadJson(path.join(DATA_DIR, 'data.json'), null);

  // Statystyki z poprzedniej publikacji – awaryjny zapas, gdy pojedynczy szczegół się nie pobierze.
  const previousStats = new Map();
  for (const place of previous?.places ?? []) {
    if (!place.nfz?.caseIds) continue;
    for (const kind of ['stable', 'urgent']) {
      const id = place.nfz.caseIds[kind];
      if (id && place.nfz[kind] && place.nfz[kind].averagePeriod != null) {
        previousStats.set(id, { ...place.nfz[kind] });
      }
    }
  }

  console.log('Pobieram kolejki NFZ (Małopolska, PORADNIA ALERGOLOGICZNA)...');
  const stableQueues = await fetchQueues(1, 'Stabilne');
  const urgentQueues = await fetchQueues(2, 'Pilne');
  if (stableQueues.length === 0) throw new Error('API NFZ nie zwróciło żadnych kolejek');
  console.log(`Pobrano: ${stableQueues.length} kolejek stabilnych, ${urgentQueues.length} pilnych.`);

  const countWithStats = (queues) =>
    queues.filter((queue) => queue?.attributes?.statistics?.['provider-data']).length;
  const stableWithStats = countWithStats(stableQueues);
  const urgentWithStats = countWithStats(urgentQueues);
  console.log(`Statystyki: ${stableWithStats}/${stableQueues.length} stabilnych, ${urgentWithStats}/${urgentQueues.length} pilnych.`);
  if (stableWithStats === 0) {
    throw new Error('API NFZ nie zwróciło statystyk żadnej kolejki – przerywam, aby nie nadpisać danych.');
  }

  // Grupowanie stabilny + pilny po tej samej poradni (provider + miejsce + adres + benefit).
  const groups = new Map();
  const addToGroups = (queues, caseType) => {
    for (const queue of queues) {
      const a = queue?.attributes;
      if (!a) continue;
      const key = [a['provider-code'], a['teryt-place'], a.address, a.place, a.benefit]
        .map((v) => String(v ?? '').trim().toUpperCase())
        .join('|');
      let group = groups.get(key);
      if (!group) {
        group = { key, attrs: a, queues: {} };
        groups.set(key, group);
      }
      group.queues[caseType] = queue;
    }
  };
  addToGroups(stableQueues, 'stable');
  addToGroups(urgentQueues, 'urgent');

  // Ręcznie zweryfikowane wpisy NFZ (wzbogacenie rekordów z API).
  const curatedNfz = curated.filter((item) => item.type === 'nfz');
  const usedCuratedNfz = new Set();

  const nfzPlaces = [];
  const usedIds = new Set();

  for (const group of groups.values()) {
    const a = group.attrs;
    const providerCode = String(a['provider-code'] ?? '').trim();
    const teryt = String(a['teryt-place'] ?? '').trim();
    const rawAddress = String(a.address ?? '').trim();
    const rawLocality = String(a.locality ?? '').trim();
    const locality = formatLocality(rawLocality);
    const address = formatAddress(rawAddress);

    const curatedMatch = curatedNfz.find((item) => {
      if (usedCuratedNfz.has(item.id)) return false;
      if (item.matchNfz?.providerCode !== providerCode) return false;
      if (item.matchNfz?.terytPlace && item.matchNfz.terytPlace !== teryt) return false;
      if (item.matchNfz?.locality && item.matchNfz.locality.toUpperCase() !== rawLocality.toUpperCase()) return false;
      return true;
    });
    if (curatedMatch) usedCuratedNfz.add(curatedMatch.id);

    const stable = statsOf(group.queues.stable, previousStats);
    const urgent = statsOf(group.queues.urgent, previousStats);

    let lat = typeof a.latitude === 'number' ? a.latitude : null;
    let lon = typeof a.longitude === 'number' ? a.longitude : null;
    let geoApprox = false;
    const geoKey = `${providerCode}|${teryt}|${rawAddress}`;
    if ((lat == null || lon == null) && geocode[geoKey]) {
      lat = geocode[geoKey].lat;
      lon = geocode[geoKey].lon;
      geoApprox = Boolean(geocode[geoKey].approx);
    }
    if (curatedMatch && typeof curatedMatch.lat === 'number' && typeof curatedMatch.lon === 'number') {
      lat = curatedMatch.lat;
      lon = curatedMatch.lon;
      geoApprox = false;
    }
    if (lat == null || lon == null) {
      console.warn(`  ! Brak współrzędnych: ${providerCode} ${rawAddress}, ${rawLocality}`);
    }
    const distanceKm = lat != null && lon != null ? Number(haversineKm(ORIGIN, { lat, lon }).toFixed(1)) : null;
    const inLimanowa = locality.toLowerCase() === 'limanowa';

    const phone = phoneParts(a.phone);
    const children = curatedMatch ? Boolean(curatedMatch.children) : a['benefits-for-children'] === 'Y';
    const providerName = curatedMatch?.name ?? formatName(a.provider, RAW_PROVIDER_FIXES);
    const placeName = curatedMatch?.subtitle ?? formatName(a.place || 'Poradnia alergologiczna');

    let id = curatedMatch?.id;
    if (!id) {
      const base = `nfz-${slugify(providerCode)}-${slugify(teryt)}-${slugify(a.place || 'poradnia')}`;
      id = base;
      let n = 2;
      while (usedIds.has(id)) {
        id = `${base}-${n}`;
        n += 1;
      }
    }
    usedIds.add(id);

    const place = {
      id,
      type: 'nfz',
      source: 'nfz',
      name: providerName,
      subtitle: placeName,
      locality: curatedMatch?.locality ?? locality,
      address: curatedMatch?.address ?? address,
      postalCode: curatedMatch?.postalCode ?? (inLimanowa ? '34-600' : null),
      lat,
      lon,
      geoApprox,
      distanceKm,
      inLimanowa,
      phone: curatedMatch?.phone ?? phone?.tel ?? null,
      phoneDisplay: phoneParts(curatedMatch?.phone ?? phone?.tel ?? null)?.display ?? null,
      phoneAlt: curatedMatch?.phoneAlt ?? null,
      phoneAltDisplay: curatedMatch?.phoneAlt ? phoneParts(curatedMatch.phoneAlt)?.display : null,
      email: curatedMatch?.email ?? null,
      website: curatedMatch?.website ?? null,
      bookingUrl: curatedMatch?.bookingUrl ?? null,
      bookingLabel: curatedMatch?.bookingLabel ?? null,
      children,
      childrenNote: curatedMatch?.childrenNote ?? (children ? 'Świadczenia dla dzieci (wg NFZ)' : null),
      audience: curatedMatch?.audience ?? null,
      priceFrom: null,
      priceNote: null,
      prices: null,
      priceDisclaimer: null,
      description:
        curatedMatch?.description ??
        'Poradnia alergologiczna w ramach NFZ. Wizyta bezpłatna dla osób ubezpieczonych z ważnym skierowaniem od lekarza.',
      doctors: curatedMatch?.doctors ?? [],
      services: curatedMatch?.services ?? [],
      hours: curatedMatch?.hours ?? null,
      registrationNote:
        curatedMatch?.registrationNote ??
        curatedMatch?.nfzNote ??
        'Wymagane skierowanie. Wizyta bezpłatna dla osób ubezpieczonych. W trybie pilnym skierowanie musi być oznaczone przez lekarza jako pilne.',
      note: curatedMatch?.note ?? null,
      sourceCheckedAt: curatedMatch ? checkedAt : null,
      sources: curatedMatch?.sources ?? [
        { label: 'NFZ – API Terminy Leczenia', url: 'https://api.nfz.gov.pl/app-itl-api/' },
      ],
      nfz: {
        providerCode,
        benefit: String(a.benefit ?? BENEFIT).trim(),
        place: String(a.place ?? '').trim(),
        registryNumber: a['registry-number'] ?? null,
        teryt,
        facilities: {
          toilet: a.toilet === 'Y',
          ramp: a.ramp === 'Y',
          elevator: a.elevator === 'Y',
          carPark: a['car-park'] === 'Y',
        },
        caseIds: {
          stable: group.queues.stable?.id ?? null,
          urgent: group.queues.urgent?.id ?? null,
        },
        stable,
        urgent,
      },
    };
    nfzPlaces.push(place);
  }

  for (const item of curatedNfz) {
    if (!usedCuratedNfz.has(item.id)) {
      console.warn(`  ! Wpis NFZ "${item.id}" nie został dopasowany do żadnej kolejki z API (pominięty).`);
    }
  }

  // Prywatne placówki z Limanowej (ręcznie zweryfikowane).
  const privatePlaces = curated
    .filter((item) => item.type === 'private')
    .map((item) => {
      if (typeof item.lat !== 'number' || typeof item.lon !== 'number') {
        throw new Error(`Brak współrzędnych dla prywatnej placówki: ${item.id}`);
      }
      const phone = phoneParts(item.phone);
      const phoneAlt = item.phoneAlt ? phoneParts(item.phoneAlt) : null;
      const distanceKm = Number(haversineKm(ORIGIN, { lat: item.lat, lon: item.lon }).toFixed(1));
      return {
        id: item.id,
        type: 'private',
        source: 'curated',
        name: item.name,
        subtitle: item.subtitle,
        locality: item.locality ?? 'Limanowa',
        address: item.address,
        postalCode: item.postalCode ?? '34-600',
        lat: item.lat,
        lon: item.lon,
        geoApprox: false,
        distanceKm,
        inLimanowa: (item.locality ?? 'Limanowa').toLowerCase() === 'limanowa',
        phone: phone?.tel ?? null,
        phoneDisplay: phone?.display ?? null,
        phoneAlt: phoneAlt?.tel ?? null,
        phoneAltDisplay: phoneAlt?.display ?? null,
        email: item.email ?? null,
        website: item.website ?? null,
        bookingUrl: item.bookingUrl ?? null,
        bookingLabel: item.bookingLabel ?? null,
        children: Boolean(item.children),
        childrenNote: item.childrenNote ?? null,
        audience: item.audience ?? null,
        priceFrom: item.priceFrom ?? null,
        priceNote: item.priceNote ?? null,
        prices: item.prices ?? null,
        priceDisclaimer: item.priceDisclaimer ?? null,
        description: item.description ?? '',
        doctors: item.doctors ?? [],
        services: item.services ?? [],
        hours: item.hours ?? null,
        registrationNote: item.registrationNote ?? null,
        note: item.note ?? null,
        sourceCheckedAt: checkedAt,
        sources: item.sources ?? [],
        nfz: null,
      };
    });

  // Sortowanie deterministyczne: NFZ wg odległości, potem prywatne wg kolejności z curated.
  nfzPlaces.sort((x, y) => {
    const dx = x.distanceKm ?? Number.POSITIVE_INFINITY;
    const dy = y.distanceKm ?? Number.POSITIVE_INFINITY;
    if (dx !== dy) return dx - dy;
    return x.name.localeCompare(y.name, 'pl');
  });
  const places = [...nfzPlaces, ...privatePlaces];

  // Zabezpieczenie: bez placówki NFZ w Limanowej coś poszło nie tak.
  if (!nfzPlaces.some((p) => p.inLimanowa)) {
    throw new Error('W danych NFZ brakuje jakiejkolwiek poradni w Limanowej – przerywam, aby nie nadpisać danych.');
  }
  if (!places.some((p) => p.type === 'nfz' && p.nfz.stable.averagePeriod != null)) {
    throw new Error('Brak jakichkolwiek statystyk czasu oczekiwania – przerywam, aby nie nadpisać danych.');
  }

  const meta = {
    updatedAt: new Date().toISOString(),
    curatedCheckedAt: checkedAt,
    origin: ORIGIN,
    nfz: {
      source: 'NFZ – API Terminy Leczenia (api.nfz.gov.pl/app-itl-api)',
      sourceUrl: 'https://api.nfz.gov.pl/app-itl-api/',
      searchUrl: 'https://terminyleczenia.nfz.gov.pl/',
      province: 'małopolskie',
      provinceCode: PROVINCE,
      benefit: BENEFIT,
      stableQueues: stableQueues.length,
      urgentQueues: urgentQueues.length,
      stableWithStats,
      urgentWithStats,
      groupedPlaces: groups.size,
      description:
        'Czas oczekiwania to średnia liczba dni oczekiwania podana przez świadczeniodawcę; dane dotyczą miesiąca sprawozdawczego i nie są gwarancją terminu.',
    },
  };

  const nextData = { meta, places };

  if (
    previous &&
    JSON.stringify(previous.places) === JSON.stringify(places) &&
    previous.meta?.curatedCheckedAt === meta.curatedCheckedAt &&
    previous.meta?.nfz?.stableWithStats === meta.nfz.stableWithStats &&
    previous.meta?.nfz?.urgentWithStats === meta.nfz.urgentWithStats
  ) {
    console.log('Dane bez zmian – pliki pozostają bez modyfikacji.');
    return;
  }

  const json = `${JSON.stringify(nextData, null, 2)}\n`;
  const js = `// Plik generowany automatycznie przez scripts/update.mjs – nie edytuj ręcznie.\nwindow.ALERGO_DATA = ${JSON.stringify(nextData, null, 2)};\n`;

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(path.join(DATA_DIR, 'data.json'), json, 'utf8');
  await fs.writeFile(path.join(DATA_DIR, 'data.js'), js, 'utf8');

  const nfzInLimanowa = places.filter((p) => p.type === 'nfz' && p.inLimanowa).length;
  const privateCount = privatePlaces.length;
  console.log(`Zapisano ${places.length} placówek (${nfzInLimanowa} NFZ w Limanowej, ${nfzPlaces.length} NFZ w Małopolsce, ${privateCount} prywatnych).`);
  console.log(`Aktualizacja: ${meta.updatedAt}`);
}

main().catch((error) => {
  console.error('Błąd aktualizacji:', error?.stack || error);
  process.exitCode = 1;
});
