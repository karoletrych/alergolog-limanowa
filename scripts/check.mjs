#!/usr/bin/env node
// Walidacja wygenerowanych danych Alergo Limanowa.
// Uruchamiane lokalnie (npm run check) i w GitHub Actions przed publikacją.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_JSON = path.join(ROOT, 'data', 'data.json');
const DATA_JS = path.join(ROOT, 'data', 'data.js');

const errors = [];
const warnings = [];
const fail = (message) => errors.push(message);
const warn = (message) => warnings.push(message);

const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

// Granice województwa małopolskiego (z niewielkim zapasem).
const MAŁOPOLSKA = { latMin: 49.0, latMax: 50.6, lonMin: 19.0, lonMax: 21.5 };

function validateStats(stats, label) {
  if (stats == null) return;
  if (typeof stats !== 'object') {
    fail(`${label}: statystyki nie są obiektem`);
    return;
  }
  if (stats.averagePeriod != null) {
    if (!isFiniteNumber(stats.averagePeriod) || stats.averagePeriod < 0 || stats.averagePeriod > 3650) {
      fail(`${label}: nieprawidłowy averagePeriod (${stats.averagePeriod})`);
    }
    if (stats.dataMonth != null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(stats.dataMonth)) {
      fail(`${label}: nieprawidłowy dataMonth (${stats.dataMonth})`);
    }
  }
  if (stats.awaiting != null && (!isFiniteNumber(stats.awaiting) || stats.awaiting < 0)) {
    fail(`${label}: nieprawidłowy awaiting (${stats.awaiting})`);
  }
  if (stats.removed != null && (!isFiniteNumber(stats.removed) || stats.removed < 0)) {
    fail(`${label}: nieprawidłowy removed (${stats.removed})`);
  }
}

async function main() {
  const raw = await fs.readFile(DATA_JSON, 'utf8');
  const data = JSON.parse(raw);

  // 1. Zgodność data.json i data.js
  const jsSource = await fs.readFile(DATA_JS, 'utf8');
  const sandbox = { window: {} };
  try {
    new Function('window', jsSource)(sandbox.window);
  } catch (error) {
    fail(`data.js nie wykonuje się poprawnie: ${error.message}`);
  }
  if (JSON.stringify(sandbox.window.ALERGO_DATA) !== JSON.stringify(data)) {
    fail('data.js i data.json zawierają różne dane – uruchom ponownie npm run update');
  }

  // 2. Meta
  const meta = data.meta;
  if (!meta || typeof meta !== 'object') {
    fail('Brak obiektu meta');
  } else {
    if (!isNonEmptyString(meta.updatedAt) || Number.isNaN(Date.parse(meta.updatedAt))) {
      fail('meta.updatedAt nie jest poprawną datą ISO');
    }
    if (!isNonEmptyString(meta.curatedCheckedAt) || !/^\d{4}-\d{2}-\d{2}$/.test(meta.curatedCheckedAt)) {
      fail('meta.curatedCheckedAt nie jest datą RRRR-MM-DD');
    }
    const origin = meta.origin;
    if (!origin || !isFiniteNumber(origin.lat) || !isFiniteNumber(origin.lon)) {
      fail('meta.origin: brak współrzędnych');
    }
    const nfzMeta = meta.nfz;
    if (!nfzMeta || nfzMeta.provinceCode !== '06' || nfzMeta.benefit !== 'PORADNIA ALERGOLOGICZNA') {
      fail('meta.nfz: nieprawidłowy zakres danych (oczekiwano Małopolski i PORADNIA ALERGOLOGICZNA)');
    }
  }

  // 3. Placówki
  const places = Array.isArray(data.places) ? data.places : [];
  if (places.length === 0) fail('Brak placówek w danych');

  const ids = new Set();
  let nfzCount = 0;
  let privateCount = 0;
  let nfzInLimanowa = 0;
  let nfzWithStableStats = 0;
  let nfzWithAnyStats = 0;
  let privateInLimanowa = 0;

  places.forEach((place, index) => {
    const label = `places[${index}] (${place?.id ?? 'brak id'})`;

    if (!isNonEmptyString(place?.id)) {
      fail(`${label}: brak id`);
    } else if (!/^[a-z0-9][a-z0-9-]*$/.test(place.id)) {
      fail(`${label}: id powinno być slugiem (małe litery, cyfry, myślniki)`);
    } else if (ids.has(place.id)) {
      fail(`${label}: powtórzone id`);
    } else {
      ids.add(place.id);
    }

    if (place.type !== 'nfz' && place.type !== 'private') {
      fail(`${label}: nieprawidłowy type (${place.type})`);
    }
    for (const field of ['name', 'subtitle', 'locality', 'address']) {
      if (!isNonEmptyString(place[field])) fail(`${label}: brak pola ${field}`);
    }
    if (typeof place.inLimanowa !== 'boolean') fail(`${label}: inLimanowa powinno być boolean`);

    if (!isFiniteNumber(place.lat) || !isFiniteNumber(place.lon)) {
      fail(`${label}: brak współrzędnych geograficznych`);
    } else if (
      place.lat < MAŁOPOLSKA.latMin || place.lat > MAŁOPOLSKA.latMax ||
      place.lon < MAŁOPOLSKA.lonMin || place.lon > MAŁOPOLSKA.lonMax
    ) {
      warn(`${label}: współrzędne poza Małopolską (${place.lat}, ${place.lon})`);
    }

    if (!isFiniteNumber(place.distanceKm) || place.distanceKm < 0 || place.distanceKm > 200) {
      fail(`${label}: nieprawidłowy distanceKm (${place.distanceKm})`);
    }

    if (place.phone != null) {
      if (!/^\+48\d{9}$/.test(place.phone)) fail(`${label}: nieprawidłowy telefon (${place.phone})`);
      if (!isNonEmptyString(place.phoneDisplay)) fail(`${label}: brak phoneDisplay`);
    }
    for (const field of ['website', 'bookingUrl']) {
      if (place[field] != null && !/^https?:\/\//.test(String(place[field]))) {
        fail(`${label}: nieprawidłowy ${field} (${place[field]})`);
      }
    }
    if (place.email != null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(place.email)) {
      fail(`${label}: nieprawidłowy email (${place.email})`);
    }

    if (!Array.isArray(place.sources) || place.sources.length === 0) {
      fail(`${label}: brak źródeł (sources)`);
    } else {
      for (const source of place.sources) {
        if (!source || !isNonEmptyString(source.label) || !/^https?:\/\//.test(String(source.url))) {
          fail(`${label}: nieprawidłowy wpis w sources`);
        }
      }
    }
    if (place.doctors != null && !Array.isArray(place.doctors)) fail(`${label}: doctors powinno być tablicą`);
    if (place.services != null && !Array.isArray(place.services)) fail(`${label}: services powinno być tablicą`);

    if (place.type === 'nfz') {
      nfzCount += 1;
      if (place.inLimanowa) nfzInLimanowa += 1;
      const nfz = place.nfz;
      if (!nfz || typeof nfz !== 'object') {
        fail(`${label}: brak obiektu nfz`);
        return;
      }
      for (const field of ['providerCode', 'benefit', 'registryNumber', 'teryt']) {
        if (!isNonEmptyString(nfz[field])) fail(`${label}: brak nfz.${field}`);
      }
      if (!isNonEmptyString(place.phone)) fail(`${label}: placówka NFZ bez telefonu`);
      validateStats(nfz.stable, `${label} nfz.stable`);
      validateStats(nfz.urgent, `${label} nfz.urgent`);
      if (nfz.stable == null && nfz.urgent == null) {
        fail(`${label}: brak statystyk zarówno dla trybu stabilnego, jak i pilnego`);
      }
      if (nfz.stable?.averagePeriod != null) nfzWithStableStats += 1;
      if (nfz.stable?.averagePeriod != null || nfz.urgent?.averagePeriod != null) nfzWithAnyStats += 1;
    } else {
      privateCount += 1;
      if (place.inLimanowa) privateInLimanowa += 1;
      if (place.nfz != null) fail(`${label}: placówka prywatna nie powinna mieć obiektu nfz`);
      if (!isNonEmptyString(place.phone)) fail(`${label}: placówka prywatna bez telefonu`);
      if (place.priceFrom != null && (!isFiniteNumber(place.priceFrom) || place.priceFrom <= 0)) {
        fail(`${label}: nieprawidłowy priceFrom (${place.priceFrom})`);
      }
      if (place.prices != null && !Array.isArray(place.prices)) fail(`${label}: prices powinno być tablicą`);
    }
  });

  if (nfzCount === 0) fail('Brak placówek NFZ');
  if (nfzInLimanowa === 0) fail('Brak placówki NFZ w Limanowej');
  if (privateCount === 0) fail('Brak placówek prywatnych');
  if (privateInLimanowa === 0) fail('Brak placówki prywatnej w Limanowej');
  if (nfzCount > 0 && nfzWithStableStats / nfzCount < 0.5) {
    fail(`Zbyt mało placówek NFZ ze statystykami: ${nfzWithStableStats}/${nfzCount}`);
  }
  if (nfzCount > 0 && nfzWithAnyStats / nfzCount < 0.75) {
    fail(`Zbyt mało placówek NFZ z jakimikolwiek statystykami: ${nfzWithAnyStats}/${nfzCount}`);
  }
  if (meta?.nfz?.groupedPlaces != null && meta.nfz.groupedPlaces !== nfzCount) {
    fail(`meta.nfz.groupedPlaces (${meta.nfz.groupedPlaces}) nie zgadza się z liczbą placówek NFZ (${nfzCount})`);
  }

  // 4. Pliki aplikacji
  for (const rel of [
    'index.html', 'css/style.css', 'js/app.js', 'manifest.webmanifest', 'sw.js',
    'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
    'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
    'icons/apple-touch-icon.png',
  ]) {
    try {
      await fs.access(path.join(ROOT, rel));
    } catch (error) {
      fail(`Brak pliku aplikacji: ${rel}`);
    }
  }

  // 5. Manifest
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
    for (const field of ['name', 'short_name', 'start_url', 'display', 'icons']) {
      if (!manifest[field]) fail(`manifest.webmanifest: brak pola ${field}`);
    }
    for (const icon of manifest.icons ?? []) {
      try {
        await fs.access(path.join(ROOT, icon.src));
      } catch (error) {
        fail(`manifest.webmanifest: brak pliku ikony ${icon.src}`);
      }
    }
  } catch (error) {
    fail(`manifest.webmanifest: ${error.message}`);
  }

  for (const warning of warnings) console.warn(`  ! ${warning}`);
  if (errors.length) {
    console.error(`BŁĘDY (${errors.length}):`);
    for (const error of errors) console.error(`  ✗ ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `OK – ${places.length} placówek: ${nfzCount} NFZ (${nfzInLimanowa} w Limanowej, ${nfzWithStableStats} ze statystykami), ` +
      `${privateCount} prywatnych (${privateInLimanowa} w Limanowej).`,
  );
}

main().catch((error) => {
  console.error('Błąd walidacji:', error?.stack || error);
  process.exitCode = 1;
});
