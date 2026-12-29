/* ============================================================
   Alergo Limanowa – logika aplikacji
   ============================================================ */
(() => {
  'use strict';

  const DATA = window.ALERGO_DATA;
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const STORAGE_KEY = 'alergo.v1';
  const PAGE_SIZE = 12;
  const DEFAULT_RANGE = '30';

  const SORTS = ['distance', 'wait', 'awaiting', 'name'];
  const SORT_LABELS = {
    distance: 'najbliżej Limanowej',
    wait: 'najkrótszy czas oczekiwania (NFZ)',
    awaiting: 'najmniej osób w kolejce (NFZ)',
    name: 'nazwa A–Z',
  };
  const RANGE_LABELS = { city: 'Limanowa', '30': 'do 30 km', '60': 'do 60 km', all: 'cała Małopolska' };
  const MONTHS = [
    'styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec',
    'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień',
  ];
  const FACILITIES = [
    ['toilet', 'Toaleta'],
    ['ramp', 'Podjazd dla wózków'],
    ['elevator', 'Winda'],
    ['carPark', 'Parking'],
  ];

  const dateTimeFmt = new Intl.DateTimeFormat('pl-PL', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw',
  });
  const dateFmt = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
  const numberFmt = new Intl.NumberFormat('pl-PL');
  const kmFmt = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });

  // ─────────────────────────── pomocnicze ───────────────────────────

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function stripDiacritics(text) {
    return String(text ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ł/g, 'l')
      .replace(/Ł/g, 'L');
  }

  function normalize(text) {
    return stripDiacritics(text).toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function plural(n, one, few, many) {
    const abs = Math.abs(Number(n));
    if (abs === 1) return one;
    const mod10 = abs % 10;
    const mod100 = abs % 100;
    if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return few;
    return many;
  }

  function formatMonth(value) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(value ?? ''));
    if (!match) return value ? String(value) : '';
    const month = Number(match[2]);
    if (month < 1 || month > 12) return String(value);
    return `${MONTHS[month - 1]} ${match[1]}`;
  }

  function formatDateTime(iso) {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? String(iso ?? '') : dateTimeFmt.format(date);
  }

  function formatDateOnly(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
    if (match) return dateFmt.format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return formatDateTime(value);
  }

  function formatKm(km) {
    return kmFmt.format(km);
  }

  function numDays(days) {
    return `${numberFmt.format(days)} ${plural(days, 'dzień', 'dni', 'dni')}`;
  }

  function numPeople(count) {
    return `${numberFmt.format(count)} ${plural(count, 'osoba', 'osoby', 'osób')}`;
  }

  function icon(name, extraClass = '') {
    return `<svg class="ic${extraClass ? ` ${extraClass}` : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  }

  function phoneHref(phone) {
    return `tel:${String(phone ?? '').replace(/[^\d+]/g, '')}`;
  }

  function addressLine(place) {
    const postal = place.postalCode ? `${place.postalCode} ` : '';
    return `${place.address}, ${postal}${place.locality}`;
  }

  function distanceShort(place) {
    if (place.distanceKm == null) return '';
    return `${place.geoApprox ? 'ok. ' : ''}${formatKm(place.distanceKm)} km od centrum`;
  }

  function distanceLong(place) {
    if (place.distanceKm == null) return '';
    const suffix = place.geoApprox ? ' (przybliżona)' : '';
    return `${place.geoApprox ? 'ok. ' : ''}${formatKm(place.distanceKm)} km od centrum Limanowej${suffix}`;
  }

  function toneClass(averagePeriod) {
    if (averagePeriod == null) return 'tone-muted';
    if (averagePeriod <= 30) return 'tone-green';
    if (averagePeriod <= 90) return 'tone-amber';
    return 'tone-red';
  }

  function mapQuery(place) {
    if (place.lat != null && place.lon != null) return `${place.lat},${place.lon}`;
    return `${place.name}, ${place.address}, ${place.locality}`;
  }
  function mapSearchUrl(place) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery(place))}`;
  }
  function mapDirUrl(place) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapQuery(place))}`;
  }

  // ─────────────────────────── dane ───────────────────────────

  if (!DATA || !Array.isArray(DATA.places)) {
    const cards = $('#cards');
    if (cards) {
      cards.innerHTML =
        '<div class="empty card"><h3>Nie udało się wczytać danych</h3><p>Plik z danymi placówek jest niedostępny. Odśwież stronę lub sprawdź połączenie z internetem.</p></div>';
    }
    const controls = $('.controls');
    if (controls) controls.hidden = true;
    const legend = $('#waitLegend');
    if (legend) legend.hidden = true;
    return;
  }

  const meta = DATA.meta ?? {};
  const origin = meta.origin ?? { lat: 49.7019, lon: 20.4223 };
  const places = DATA.places.slice();
  const placesById = new Map(places.map((place) => [place.id, place]));

  // Indeks wyszukiwania (bez polskich znaków, z dodatkowymi słowami kluczowymi).
  for (const place of places) {
    const parts = [
      place.name, place.subtitle, place.locality, place.address, place.postalCode, place.description,
      place.childrenNote, place.audience,
      ...(place.doctors ?? []).flatMap((doctor) => [doctor.name, doctor.note]),
      ...(place.services ?? []),
      ...((place.nfz?.benefit || place.nfz?.place) ? [place.nfz.benefit, place.nfz.place] : []),
    ];
    if (place.children) parts.push('dzieci dziecko dzieciom pediatra dla dzieci');
    if (place.type === 'nfz') parts.push('nfz bezplatnie skierowanie');
    else parts.push('prywatnie bez skierowania platne');
    place._search = normalize(parts.filter(Boolean).join(' '));
    place._distance = place.distanceKm ?? Number.POSITIVE_INFINITY;
  }

  // ─────────────────────────── stan ───────────────────────────

  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (error) {
      return {};
    }
  }

  const prefs = loadPrefs();
  const favorites = new Set(Array.isArray(prefs.favorites) ? prefs.favorites.filter((id) => placesById.has(id)) : []);

  const state = {
    query: '',
    type: 'all',
    range: DEFAULT_RANGE,
    children: false,
    favOnly: false,
    sort: SORTS.includes(prefs.sort) ? prefs.sort : 'distance',
    view: prefs.view === 'map' ? 'map' : 'list',
  };

  let visible = PAGE_SIZE;
  let currentFiltered = [];
  let activePlaceId = null;

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        theme: prefs.theme,
        favorites: Array.from(favorites),
        view: state.view,
        sort: state.sort,
      }));
    } catch (error) {
      /* prywatny tryb przeglądarki / brak miejsca – ignorujemy */
    }
  }

  // ─────────────────────────── elementy DOM ───────────────────────────

  const els = {
    heroStats: $('#heroStats'),
    themeBtn: $('#themeBtn'),
    installBtn: $('#installBtn'),
    metaTheme: $('meta[name="theme-color"]'),
    searchForm: $('#searchForm'),
    searchInput: $('#searchInput'),
    searchClear: $('#searchClear'),
    typeFilter: $('#typeFilter'),
    rangeFilter: $('#rangeFilter'),
    childrenToggle: $('#childrenToggle'),
    favToggle: $('#favToggle'),
    favCount: $('#favCount'),
    sortSelect: $('#sortSelect'),
    viewToggle: $('.view-toggle'),
    resultsSummary: $('#resultsSummary'),
    activeFilters: $('#activeFilters'),
    waitLegend: $('#waitLegend'),
    mapPanel: $('#mapPanel'),
    mapEl: $('#map'),
    cardsEl: $('#cards'),
    emptyEl: $('#empty'),
    emptyText: $('#emptyText'),
    resetFiltersBtn: $('#resetFiltersBtn'),
    showMoreBtn: $('#showMoreBtn'),
    dialog: $('#placeDialog'),
    sheetContent: $('#sheetContent'),
    toast: $('#toast'),
  };

  // ─────────────────────────── filtrowanie i sortowanie ───────────────────────────

  function matchesRange(place, range) {
    switch (range) {
      case 'city':
        return Boolean(place.inLimanowa);
      case '30':
        return place.distanceKm != null && place.distanceKm <= 30;
      case '60':
        return place.distanceKm != null && place.distanceKm <= 60;
      default:
        return true;
    }
  }

  function getFiltered() {
    const tokens = normalize(state.query).split(' ').filter(Boolean);
    const list = places.filter((place) => {
      if (state.type !== 'all' && place.type !== state.type) return false;
      if (!matchesRange(place, state.range)) return false;
      if (state.children && !place.children) return false;
      if (state.favOnly && !favorites.has(place.id)) return false;
      if (tokens.length && !tokens.every((token) => place._search.includes(token))) return false;
      return true;
    });

    const byDistance = (a, b) => a._distance - b._distance || a.name.localeCompare(b.name, 'pl');

    list.sort((a, b) => {
      if (state.sort === 'name') return a.name.localeCompare(b.name, 'pl') || byDistance(a, b);
      if (state.sort === 'wait' || state.sort === 'awaiting') {
        const field = state.sort === 'wait' ? 'averagePeriod' : 'awaiting';
        const av = a.nfz?.stable?.[field];
        const bv = b.nfz?.stable?.[field];
        if (av == null && bv == null) return byDistance(a, b);
        if (av == null) return 1;
        if (bv == null) return -1;
        if (av !== bv) return av - bv;
        return byDistance(a, b);
      }
      return byDistance(a, b);
    });

    return list;
  }

  // ─────────────────────────── render: podsumowania i filtry ───────────────────────────

  function renderHeroStats() {
    if (!els.heroStats) return;
    const total = places.length;
    const nfzCount = places.filter((place) => place.type === 'nfz').length;
    const cityCount = places.filter((place) => place.inLimanowa).length;
    els.heroStats.innerHTML = `
      <div class="stat"><dt>w bazie</dt><dd><strong>${total}</strong><span>${plural(total, 'placówka', 'placówki', 'placówek')}</span></dd></div>
      <div class="stat"><dt>NFZ w Małopolsce</dt><dd><strong>${nfzCount}</strong><span>${plural(nfzCount, 'poradnia', 'poradnie', 'poradni')}</span></dd></div>
      <div class="stat stat-accent"><dt>w Limanowej (NFZ i prywatnie)</dt><dd><strong>${cityCount}</strong><span>${plural(cityCount, 'placówka', 'placówki', 'placówek')}</span></dd></div>
      <div class="stat"><dt>automatyczna aktualizacja</dt><dd><strong>2×</strong><span>dziennie</span></dd></div>`;
  }

  function bindStaticInfo() {
    $$('[data-bind="updated"]').forEach((el) => {
      el.textContent = meta.updatedAt ? formatDateTime(meta.updatedAt) : '–';
    });
    $$('[data-bind="checked"]').forEach((el) => {
      el.textContent = meta.curatedCheckedAt ? formatDateOnly(meta.curatedCheckedAt) : '–';
    });
  }

  function renderSummary(filtered) {
    const total = places.length;
    const n = filtered.length;
    let text;
    if (n === 0) {
      text = 'Brak wyników';
    } else {
      const noun = n === 1 ? 'placówkę' : plural(n, 'placówka', 'placówki', 'placówek');
      text = `Znaleziono <strong>${n}</strong> ${noun}${n !== total ? ` z ${total}` : ''} · sortowanie: ${SORT_LABELS[state.sort]}`;
      if (state.sort === 'wait' || state.sort === 'awaiting') {
        text += ' <span class="summary-note">(placówki prywatne i bez danych na końcu)</span>';
      }
    }
    els.resultsSummary.innerHTML = text;
  }

  function renderActiveFilters() {
    const chips = [];
    const add = (key, label) => chips.push({ key, label });
    if (state.query.trim()) add('query', `Szukaj: „${state.query.trim()}”`);
    if (state.type === 'nfz') add('type', 'Tylko NFZ');
    if (state.type === 'private') add('type', 'Tylko prywatne');
    if (state.range !== DEFAULT_RANGE) add('range', RANGE_LABELS[state.range] ?? state.range);
    if (state.children) add('children', 'Przyjmuje dzieci');
    if (state.favOnly) add('favOnly', 'Tylko ulubione');

    if (!chips.length) {
      els.activeFilters.hidden = true;
      els.activeFilters.innerHTML = '';
      return;
    }
    els.activeFilters.hidden = false;
    els.activeFilters.innerHTML =
      chips
        .map(
          (chip) =>
            `<span class="filter-chip">${esc(chip.label)}<button type="button" data-clear="${chip.key}" aria-label="Usuń filtr: ${esc(chip.label)}">${icon('x')}</button></span>`,
        )
        .join('') +
      '<button type="button" class="filter-clear" data-clear="all">Wyczyść wszystkie filtry</button>';
  }

  function syncControls() {
    if (els.searchInput.value !== state.query) els.searchInput.value = state.query;
    els.searchClear.hidden = state.query.length === 0;

    $$('.seg-btn', els.typeFilter).forEach((btn) => {
      const active = btn.dataset.type === state.type;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    $$('.chip-btn', els.rangeFilter).forEach((btn) => {
      const active = btn.dataset.range === String(state.range);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    els.childrenToggle.checked = state.children;
    els.favToggle.checked = state.favOnly;
    els.favCount.textContent = String(favorites.size);
    els.sortSelect.value = state.sort;

    $$('.view-btn', els.viewToggle).forEach((btn) => {
      const active = btn.dataset.view === state.view;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  // ─────────────────────────── render: karty ───────────────────────────

  function badgesHtml(place) {
    const out = [];
    if (place.type === 'nfz') {
      out.push(`<span class="badge badge-nfz">${icon('shield')}NFZ</span>`);
    } else {
      out.push(`<span class="badge badge-private">${icon('wallet')}Prywatnie</span>`);
    }
    if (place.children) out.push(`<span class="badge badge-kids">${icon('child')}Dzieci</span>`);
    return out.join('');
  }

  function favButtonHtml(place) {
    const isFav = favorites.has(place.id);
    const label = isFav ? 'Usuń z ulubionych' : 'Dodaj do ulubionych';
    return `<button type="button" class="fav-btn js-fav${isFav ? ' is-fav' : ''}" data-fav-id="${esc(place.id)}" aria-label="${label}" title="${label}">${icon('heart')}</button>`;
  }

  function mainStats(place) {
    const stable = place.nfz?.stable;
    const urgent = place.nfz?.urgent;
    if (stable && stable.averagePeriod != null) return { stats: stable, kind: 'stable' };
    if (urgent && urgent.averagePeriod != null) return { stats: urgent, kind: 'urgent' };
    return null;
  }

  function nfzWaitBoxHtml(place) {
    const main = mainStats(place);
    if (!main) {
      return `<div class="wait-box tone-muted">
        <div class="wait-head"><span class="wait-label">${icon('clock')}Kolejka NFZ</span></div>
        <div class="wait-main"><strong class="wait-value is-text">Brak danych o kolejce</strong></div>
        <p class="wait-extra">Zapytaj o termin i skierowanie w rejestracji poradni.</p>
      </div>`;
    }
    const { stats, kind } = main;
    const tone = toneClass(stats.averagePeriod);
    const other = place.nfz?.[kind === 'stable' ? 'urgent' : 'stable'];
    const extra = [];
    if (other && other.averagePeriod != null) {
      extra.push(`W trybie ${kind === 'stable' ? 'pilnym' : 'stabilnym'}: <strong>średnio ${numDays(other.averagePeriod)}</strong>`);
    }
    return `<div class="wait-box ${tone}">
      <div class="wait-head">
        <span class="wait-label">${icon('clock')}Średnio na NFZ</span>
        ${stats.dataMonth ? `<span class="wait-when">dane za ${esc(formatMonth(stats.dataMonth))}</span>` : ''}
      </div>
      <div class="wait-main">
        <strong class="wait-value">${numberFmt.format(stats.averagePeriod)} <small>${plural(stats.averagePeriod, 'dzień', 'dni', 'dni')}</small></strong>
        ${stats.awaiting != null ? `<span class="wait-side">${icon('users')}${numPeople(stats.awaiting)} w kolejce</span>` : ''}
      </div>
      ${extra.length ? `<p class="wait-extra">${extra.join(' • ')}</p>` : ''}
    </div>`;
  }

  function privatePriceBoxHtml(place) {
    if (place.priceFrom != null) {
      return `<div class="wait-box tone-violet">
        <div class="wait-head">
          <span class="wait-label">${icon('wallet')}Wizyta prywatna</span>
          <span class="wait-when">cena orientacyjna</span>
        </div>
        <div class="wait-main">
          <strong class="wait-value">od ${numberFmt.format(place.priceFrom)} <small>zł</small></strong>
        </div>
        ${place.priceNote ? `<p class="wait-extra">${esc(place.priceNote)}</p>` : ''}
      </div>`;
    }
    return `<div class="wait-box tone-violet">
      <div class="wait-head"><span class="wait-label">${icon('wallet')}Wizyta prywatna</span></div>
      <div class="wait-main"><strong class="wait-value is-text">Cennik ustalany w placówce</strong></div>
      <p class="wait-extra">Koszt potwierdź telefonicznie w rejestracji.</p>
    </div>`;
  }

  function cardHtml(place) {
    const chips = [];
    if (place.distanceKm != null) {
      chips.push(`<span class="mini-chip" title="Odległość w linii prostej od centrum Limanowej">${icon('navigation')}${esc(distanceShort(place))}</span>`);
    }
    if (place.geoApprox) chips.push('<span class="mini-chip is-approx">odległość przybliżona</span>');

    const callBtn = place.phone
      ? `<a class="btn btn-primary" href="${esc(phoneHref(place.phone))}" aria-label="Zadzwoń do: ${esc(place.name)}, numer ${esc(place.phoneDisplay)}">${icon('phone')}<span class="btn-phone">${esc(place.phoneDisplay)}</span></a>`
      : '';
    return `<article class="place-card type-${esc(place.type)}" data-id="${esc(place.id)}">
      <div class="card-top">
        <div class="badges">${badgesHtml(place)}</div>
        ${favButtonHtml(place)}
      </div>
      <h3 class="card-title"><button type="button" class="card-link js-details" data-id="${esc(place.id)}">${esc(place.name)}</button></h3>
      <p class="card-sub">${esc(place.subtitle)}</p>
      <p class="card-address">${icon('pin')}<span>${esc(addressLine(place))}</span></p>
      ${chips.length ? `<div class="card-chips">${chips.join('')}</div>` : ''}
      ${place.type === 'nfz' ? nfzWaitBoxHtml(place) : privatePriceBoxHtml(place)}
      <div class="card-actions">
        ${callBtn}
        <button type="button" class="btn btn-secondary js-details" data-id="${esc(place.id)}" aria-label="Szczegóły: ${esc(place.name)}">Szczegóły${icon('chevron-right')}</button>
      </div>
    </article>`;
  }

  function renderCards(filtered) {
    const shown = filtered.slice(0, visible);
    els.cardsEl.innerHTML = shown.map(cardHtml).join('');
    const rest = filtered.length - shown.length;
    if (rest > 0) {
      els.showMoreBtn.hidden = false;
      els.showMoreBtn.textContent = `Pokaż więcej (jeszcze ${rest} ${plural(rest, 'placówka', 'placówki', 'placówek')})`;
    } else {
      els.showMoreBtn.hidden = true;
    }
  }

  function updateEmpty(filtered) {
    const isEmpty = filtered.length === 0;
    els.emptyEl.hidden = !isEmpty;
    if (!isEmpty) return;
    let message;
    if (state.favOnly && favorites.size === 0) {
      message = 'Nie masz jeszcze ulubionych placówek. Kliknij serce na karcie placówki, aby zapisać ją na później.';
    } else if (state.favOnly) {
      message = 'Żadna z ulubionych placówek nie spełnia pozostałych filtrów. Zwiększ zasięg, zmień płatność lub wyczyść filtry.';
    } else if (state.query.trim()) {
      message = `Nie znaleziono placówek pasujących do „${state.query.trim()}”. Spróbuj innej frazy lub rozszerz zasięg wyszukiwania.`;
    } else {
      message = 'Spróbuj zwiększyć zasięg, zmienić sposób płatności lub wyłączyć dodatkowe filtry.';
    }
    els.emptyText.textContent = message;
  }

  // ─────────────────────────── mapa ───────────────────────────

  let map = null;
  let mapLayer = null;
  let mapFailed = false;

  function ensureMap() {
    if (map) return true;
    if (mapFailed || !window.L) {
      mapFailed = true;
      els.mapEl.innerHTML = '<div class="map-fallback">Nie udało się wczytać mapy. Przełącz się na widok listy, aby zobaczyć placówki.</div>';
      return false;
    }
    const L = window.L;
    map = L.map(els.mapEl, {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
      minZoom: 7,
      maxZoom: 15,
    });
    map.setView([origin.lat, origin.lon], 10);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(map);
    mapLayer = L.layerGroup().addTo(map);
    // Zoom kółkiem myszy dopiero po kliknięciu w mapę (żeby nie przechwytywać przewijania strony).
    map.on('click', () => map.scrollWheelZoom.enable());
    map.on('mouseout', () => map.scrollWheelZoom.disable());
    map.on('popupopen', (event) => {
      const popupEl = event.popup.getElement();
      if (!popupEl) return;
      popupEl.querySelectorAll('.js-popup-details').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.id;
          map.closePopup();
          openPlace(id);
        });
      });
    });
    return true;
  }

  function pinIcon(place) {
    const L = window.L;
    const kind = place.type === 'nfz' ? 'map-pin--nfz' : 'map-pin--private';
    return L.divIcon({
      className: 'map-marker',
      html: `<span class="map-pin ${kind}"><svg viewBox="0 0 34 44" aria-hidden="true"><path class="pin-body" d="M17 2C8.7 2 2 8.7 2 17c0 10.6 15 25 15 25s15-14.4 15-25C32 8.7 25.3 2 17 2z"/><circle class="pin-dot" cx="17" cy="17" r="6.6"/><path class="pin-plus" d="M15.6 12.6h2.8v3h3v2.8h-3v3h-2.8v-3h-3v-2.8h3z"/></svg></span>`,
      iconSize: [34, 44],
      iconAnchor: [17, 42],
      popupAnchor: [0, -38],
    });
  }

  function popupHtml(place) {
    const chips = [];
    if (place.distanceKm != null) chips.push(`<span class="mini-chip">${icon('navigation')}${esc(distanceShort(place))}</span>`);
    if (place.type === 'nfz') {
      const main = mainStats(place);
      chips.push(
        main
          ? `<span class="mini-chip">${icon('clock')}średnio ${esc(numDays(main.stats.averagePeriod))}</span>`
          : '<span class="mini-chip">brak danych o kolejce</span>',
      );
    } else if (place.priceFrom != null) {
      chips.push(`<span class="mini-chip">od ${numberFmt.format(place.priceFrom)} zł</span>`);
    }
    if (place.children) chips.push(`<span class="mini-chip">${icon('child')}dzieci</span>`);

    return `<div class="popup">
      <p class="popup-title">${esc(place.name)}</p>
      <p class="popup-sub">${esc(place.subtitle)}</p>
      <p class="popup-address">${esc(addressLine(place))}</p>
      <div class="popup-meta">${chips.join('')}</div>
      <div class="popup-actions">
        <button type="button" class="popup-btn popup-btn-primary js-popup-details" data-id="${esc(place.id)}">Szczegóły</button>
        ${place.phone ? `<a class="popup-btn" href="${esc(phoneHref(place.phone))}">${icon('phone')}Zadzwoń</a>` : ''}
      </div>
    </div>`;
  }

  function showMap(filtered) {
    if (!ensureMap()) return;
    const L = window.L;
    map.invalidateSize();
    mapLayer.clearLayers();
    const points = [];
    for (const place of filtered) {
      if (place.lat == null || place.lon == null) continue;
      const marker = L.marker([place.lat, place.lon], {
        icon: pinIcon(place),
        title: place.name,
        keyboard: true,
        riseOnHover: true,
      });
      marker.bindPopup(popupHtml(place), { maxWidth: 290, minWidth: 220, autoPanPadding: [24, 24] });
      marker.addTo(mapLayer);
      points.push([place.lat, place.lon]);
    }
    if (points.length === 1) {
      map.setView(points[0], 13, { animate: false });
    } else if (points.length > 1) {
      map.fitBounds(points, { padding: [34, 34], maxZoom: 12, animate: false });
    } else {
      map.setView([origin.lat, origin.lon], 9, { animate: false });
    }
  }

  // ─────────────────────────── render główny ───────────────────────────

  function render() {
    currentFiltered = getFiltered();
    renderSummary(currentFiltered);
    renderActiveFilters();
    syncControls();
    updateEmpty(currentFiltered);

    const listMode = state.view === 'list';
    els.cardsEl.hidden = !listMode;
    els.waitLegend.hidden = !listMode;
    els.mapPanel.hidden = listMode || currentFiltered.length === 0;

    if (listMode) {
      els.cardsEl.innerHTML = '';
      renderCards(currentFiltered);
    } else {
      els.cardsEl.innerHTML = '';
      els.showMoreBtn.hidden = true;
      if (currentFiltered.length) showMap(currentFiltered);
    }
  }

  // ─────────────────────────── szczegóły placówki ───────────────────────────

  function queueCardHtml(title, stats, kindLabel) {
    if (!stats || stats.averagePeriod == null) {
      return `<div class="queue-card is-empty">
        <p class="queue-title">${icon('clock')}${esc(title)}</p>
        <p class="queue-value is-text">Brak danych</p>
        <p class="queue-note">${esc(kindLabel)} Poradnia nie przekazała statystyk dla tej kolejki – zapytaj o termin w rejestracji.</p>
      </div>`;
    }
    const tone = toneClass(stats.averagePeriod);
    const facts = [];
    facts.push(['Oczekujący', stats.awaiting != null ? numPeople(stats.awaiting) : '–']);
    facts.push(['Skreśleni w miesiącu', stats.removed != null ? numberFmt.format(stats.removed) : '–']);
    facts.push(['Dane za', formatMonth(stats.dataMonth) || '–']);
    return `<div class="queue-card ${tone}">
      <p class="queue-title">${icon('clock')}${esc(title)}</p>
      <p class="queue-value">${numberFmt.format(stats.averagePeriod)} <small>${plural(stats.averagePeriod, 'dzień', 'dni', 'dni')}</small></p>
      <dl class="queue-facts">
        ${facts.map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join('')}
      </dl>
      ${stats.stale ? '<p class="queue-note">Dane z poprzedniej aktualizacji – mogą być nieaktualne.</p>' : ''}
    </div>`;
  }

  function queueSectionHtml(place) {
    if (place.type !== 'nfz' || !place.nfz) return '';
    const facilities = FACILITIES.filter(([key]) => place.nfz.facilities?.[key]).map(
      ([, label]) => `<span class="facility">${icon('check')}${esc(label)}</span>`,
    );
    const period = place.nfz.stable?.dataMonth || place.nfz.urgent?.dataMonth;
    return `<section class="sheet-section">
      <h3 class="section-label">Kolejka NFZ</h3>
      <div class="queue-grid">
        ${queueCardHtml('Przypadek stabilny', place.nfz.stable, '')}
        ${queueCardHtml('Przypadek pilny', place.nfz.urgent, 'Dotyczy skierowania oznaczonego przez lekarza jako pilne.')}
      </div>
      ${facilities.length ? `<div class="facility-list" aria-label="Udogodnienia w placówce">${facilities.join('')}</div>` : ''}
      <p class="queue-note">„Średni czas oczekiwania” to średnia liczba dni podana przez świadczeniodawcę${period ? ` za ${esc(formatMonth(period))}` : ''} – nie jest to gwarantowany termin. Wizyta w ramach NFZ jest bezpłatna dla osób ubezpieczonych. Aktualne terminy sprawdzisz w <a href="${esc(meta.nfz?.searchUrl || 'https://terminyleczenia.nfz.gov.pl/')}" target="_blank" rel="noopener">wyszukiwarce NFZ</a> lub telefonicznie w poradni.</p>
    </section>`;
  }

  function priceSectionHtml(place) {
    if (place.type !== 'private') return '';
    const rows = [];
    if (Array.isArray(place.prices)) {
      for (const item of place.prices) {
        if (item && item.label != null && item.value != null) rows.push([item.label, item.value]);
      }
    } else if (place.priceFrom != null) {
      rows.push(['Konsultacja alergologiczna', `od ${numberFmt.format(place.priceFrom)} zł`]);
    }
    const note = place.priceDisclaimer || place.priceNote || 'Ceny orientacyjne – potwierdź koszt w rejestracji.';
    return `<section class="sheet-section">
      <h3 class="section-label">Ceny prywatne</h3>
      ${rows.length ? `<div class="price-list">${rows.map(([label, value]) => `<div class="price-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('')}</div>` : ''}
      <p class="small-note">${esc(note)} Wizyta prywatna jest płatna w placówce.</p>
    </section>`;
  }

  function aboutSectionHtml(place) {
    if (!place.description && !place.childrenNote) return '';
    const forWhom = place.childrenNote || (place.children ? 'Dzieci i dorośli' : place.type === 'nfz' ? 'Dorośli (wg danych NFZ)' : 'Dorośli');
    return `<section class="sheet-section">
      <h3 class="section-label">O placówce</h3>
      ${place.description ? `<p class="text-block">${esc(place.description)}</p>` : ''}
      <p class="small-note"><strong>Dla kogo:</strong> ${esc(forWhom)}</p>
    </section>`;
  }

  function doctorsSectionHtml(place) {
    const doctors = place.doctors ?? [];
    if (!doctors.length) return '';
    return `<section class="sheet-section">
      <h3 class="section-label">Lekarze</h3>
      <ul class="doctor-list">
        ${doctors.map((doctor) => `<li class="doctor-item">
          <span class="doctor-ico" aria-hidden="true">${icon('user')}</span>
          <span><span class="doctor-name">${esc(doctor.name)}</span>${doctor.note ? `<span class="doctor-note">${esc(doctor.note)}</span>` : ''}</span>
        </li>`).join('')}
      </ul>
    </section>`;
  }

  function servicesSectionHtml(place) {
    const services = place.services ?? [];
    if (!services.length) return '';
    return `<section class="sheet-section">
      <h3 class="section-label">Zakres usług</h3>
      <div class="service-list">${services.map((service) => `<span class="service-chip">${esc(service)}</span>`).join('')}</div>
    </section>`;
  }

  function registrationSectionHtml(place) {
    const blocks = [];
    if (place.hours) blocks.push(`<div class="note-block"><strong>Godziny i rejestracja</strong>${esc(place.hours)}</div>`);
    if (place.registrationNote) blocks.push(`<div class="note-block"><strong>Warto wiedzieć</strong>${esc(place.registrationNote)}</div>`);
    if (place.note) blocks.push(`<div class="note-block"><strong>Uwaga</strong>${esc(place.note)}</div>`);
    if (!blocks.length) return '';
    return `<section class="sheet-section">
      <h3 class="section-label">Rejestracja</h3>
      <div class="note-stack">${blocks.join('')}</div>
    </section>`;
  }

  function sourcesSectionHtml(place) {
    const sources = (place.sources ?? []).filter((source) => source && source.url);
    if (!sources.length) return '';
    const verified = place.sourceCheckedAt
      ? `<p class="small-note">Informacje o placówce zweryfikowano: ${esc(formatDateOnly(place.sourceCheckedAt))}.</p>`
      : '';
    return `<section class="sheet-section">
      <h3 class="section-label">Źródła i weryfikacja</h3>
      <div class="source-list">
        ${sources.map((source) => `<a class="source-link" href="${esc(source.url)}" target="_blank" rel="noopener">${esc(source.label || source.url)}${icon('external')}</a>`).join('')}
      </div>
      ${verified}
    </section>`;
  }

  function renderSheet(place) {
    const contactLinks = [];
    if (place.phoneAlt) {
      contactLinks.push(`<a class="link-chip" href="${esc(phoneHref(place.phoneAlt))}">${icon('phone')}Zadzwoń: ${esc(place.phoneAltDisplay || place.phoneAlt)}</a>`);
    }
    if (place.email) {
      contactLinks.push(`<a class="link-chip" href="mailto:${esc(place.email)}">${icon('mail')}${esc(place.email)}</a>`);
    }
    if (place.website) {
      const siteLabel = place.bookingUrl && place.bookingUrl === place.website && place.bookingLabel ? place.bookingLabel : 'Strona internetowa';
      contactLinks.push(`<a class="link-chip" href="${esc(place.website)}" target="_blank" rel="noopener">${icon('globe')}${esc(siteLabel)}${icon('external', 'ic-xs')}</a>`);
    }
    if (place.bookingUrl && place.bookingUrl !== place.website) {
      contactLinks.push(`<a class="link-chip" href="${esc(place.bookingUrl)}" target="_blank" rel="noopener">${icon('calendar')}${esc(place.bookingLabel || 'Rejestracja online')}${icon('external', 'ic-xs')}</a>`);
    }
    contactLinks.push(`<a class="link-chip" href="${esc(mapSearchUrl(place))}" target="_blank" rel="noopener">${icon('pin')}Pokaż na mapie${icon('external', 'ic-xs')}</a>`);
    contactLinks.push(`<a class="link-chip" href="${esc(mapDirUrl(place))}" target="_blank" rel="noopener">${icon('navigation')}Wyznacz trasę${icon('external', 'ic-xs')}</a>`);

    const chips = [];
    if (place.distanceKm != null) chips.push(`<span class="mini-chip">${icon('navigation')}${esc(distanceLong(place))}</span>`);

    const primaryCall = place.phone
      ? `<a class="btn btn-primary btn-lg" href="${esc(phoneHref(place.phone))}">${icon('phone')}Zadzwoń: ${esc(place.phoneDisplay || place.phone)}</a>`
      : '';
    const secondary = place.bookingUrl
      ? `<a class="btn btn-secondary btn-lg" href="${esc(place.bookingUrl)}" target="_blank" rel="noopener">${icon('calendar')}${esc(place.bookingLabel || 'Rejestracja online')}</a>`
      : '';

    return `<div class="sheet-head">
        <div class="badges">${badgesHtml(place)}</div>
        <div class="sheet-head-actions">
          ${favButtonHtml(place)}
          <button type="button" class="sheet-close js-close-sheet" aria-label="Zamknij szczegóły">${icon('x')}</button>
        </div>
      </div>
      <div class="sheet-scroll">
        <div class="sheet-body">
          <div>
            <h2 class="sheet-title" id="sheetTitle">${esc(place.name)}</h2>
            <p class="sheet-sub">${esc(place.subtitle)}</p>
            <p class="sheet-address">${icon('pin')}<span>${esc(addressLine(place))}</span></p>
            ${chips.length ? `<div class="sheet-chips">${chips.join('')}</div>` : ''}
          </div>
          <section class="sheet-section">
            <h3 class="section-label">Kontakt i dojazd</h3>
            <div class="contact-links">${contactLinks.join('')}</div>
          </section>
          ${queueSectionHtml(place)}
          ${priceSectionHtml(place)}
          ${aboutSectionHtml(place)}
          ${doctorsSectionHtml(place)}
          ${servicesSectionHtml(place)}
          ${registrationSectionHtml(place)}
          ${sourcesSectionHtml(place)}
          <p class="sheet-disclaimer">Dane mają charakter informacyjny i mogą się zmienić. Aplikacja Alergo Limanowa nie jest oficjalną stroną NFZ ani placówek i nie zastępuje porady lekarza. Przed wizytą potwierdź termin, zakres usług i cenę telefonicznie. W nagłych przypadkach zagrożenia życia dzwoń pod 112.</p>
        </div>
      </div>
      <div class="sheet-actions">
        ${primaryCall}
        ${secondary}
        ${!primaryCall && !secondary ? `<button type="button" class="btn btn-secondary btn-lg js-close-sheet">Zamknij</button>` : ''}
      </div>`;
  }

  function setHashForPlace(id) {
    const hash = `#p=${encodeURIComponent(id)}`;
    try {
      history.replaceState(null, '', hash);
    } catch (error) {
      location.hash = hash;
    }
  }

  function clearHash() {
    if (!location.hash.startsWith('#p=')) return;
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch (error) {
      location.hash = '';
    }
  }

  function placeIdFromHash() {
    const match = /^#p=(.+)$/.exec(location.hash);
    if (!match) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch (error) {
      return null;
    }
  }

  function openPlace(id, { updateHash = true } = {}) {
    const place = placesById.get(id);
    if (!place) return;
    activePlaceId = id;
    els.sheetContent.innerHTML = renderSheet(place);
    if (!els.dialog.open) {
      if (typeof els.dialog.showModal === 'function') els.dialog.showModal();
      else els.dialog.setAttribute('open', '');
    }
    const scrollEl = els.sheetContent.querySelector('.sheet-scroll');
    if (scrollEl) scrollEl.scrollTop = 0;
    if (updateHash) setHashForPlace(id);
  }

  function closeSheet() {
    if (els.dialog.open) els.dialog.close();
  }

  // ─────────────────────────── ulubione, toast, motyw ───────────────────────────

  let toastTimer = null;

  function showToast(message) {
    const toast = els.toast;
    if (!toast) return;
    const host = document.querySelector('dialog[open]') || document.body;
    if (toast.parentElement !== host) host.appendChild(toast);
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2300);
  }

  function syncFavoriteButtons(id) {
    const isFav = favorites.has(id);
    const label = isFav ? 'Usuń z ulubionych' : 'Dodaj do ulubionych';
    $$('.js-fav').forEach((btn) => {
      if (btn.dataset.favId !== id) return;
      btn.classList.toggle('is-fav', isFav);
      btn.setAttribute('aria-label', label);
      btn.title = label;
    });
  }

  function toggleFavorite(id) {
    if (!placesById.has(id)) return;
    if (favorites.has(id)) {
      favorites.delete(id);
      showToast('Usunięto z ulubionych');
    } else {
      favorites.add(id);
      showToast('Dodano do ulubionych');
    }
    savePrefs();
    syncFavoriteButtons(id);
    if (els.favCount) els.favCount.textContent = String(favorites.size);
    if (state.favOnly) {
      render();
      if (activePlaceId === id) {
        // odśwież przycisk serca w otwartym oknie szczegółów (bez zamykania okna)
        const btn = els.sheetContent.querySelector('.js-fav');
        if (btn) syncFavoriteButtons(id);
      }
    }
  }

  function effectiveTheme() {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') return attr;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(theme, persist) {
    if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
    else document.documentElement.removeAttribute('data-theme');
    const dark = effectiveTheme() === 'dark';
    const label = dark ? 'Przełącz na tryb jasny' : 'Przełącz na tryb ciemny';
    if (els.themeBtn) {
      els.themeBtn.setAttribute('aria-label', label);
      els.themeBtn.title = label;
    }
    if (els.metaTheme) els.metaTheme.setAttribute('content', dark ? '#05100f' : '#0f766e');
    if (persist) {
      prefs.theme = theme;
      savePrefs();
    }
  }

  // ─────────────────────────── akcje filtrów ───────────────────────────

  function resetFilters() {
    state.query = '';
    state.type = 'all';
    state.range = DEFAULT_RANGE;
    state.children = false;
    state.favOnly = false;
    visible = PAGE_SIZE;
    render();
  }

  function clearFilter(key) {
    if (key === 'all') {
      resetFilters();
      return;
    }
    if (key === 'query') state.query = '';
    else if (key === 'type') state.type = 'all';
    else if (key === 'range') state.range = DEFAULT_RANGE;
    else if (key === 'children') state.children = false;
    else if (key === 'favOnly') state.favOnly = false;
    visible = PAGE_SIZE;
    render();
  }

  function setQuery(value) {
    state.query = value;
    visible = PAGE_SIZE;
    render();
  }

  function scrollToResults() {
    const target = document.getElementById('wyniki');
    if (!target) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  // ─────────────────────────── zdarzenia ───────────────────────────

  function bindEvents() {
    // wyszukiwanie
    els.searchInput.addEventListener('input', () => setQuery(els.searchInput.value));
    els.searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      setQuery(els.searchInput.value);
      els.searchInput.blur();
    });
    els.searchClear.addEventListener('click', () => {
      setQuery('');
      els.searchInput.focus();
    });
    $$('.hint-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const value = btn.dataset.query || '';
        setQuery(value);
        scrollToResults();
      });
    });

    // płatność
    els.typeFilter.addEventListener('click', (event) => {
      const btn = event.target.closest('.seg-btn');
      if (!btn || btn.dataset.type === state.type) return;
      state.type = btn.dataset.type;
      visible = PAGE_SIZE;
      render();
    });

    // zasięg
    els.rangeFilter.addEventListener('click', (event) => {
      const btn = event.target.closest('.chip-btn');
      if (!btn || btn.dataset.range === String(state.range)) return;
      state.range = btn.dataset.range;
      visible = PAGE_SIZE;
      render();
    });

    // przełączniki
    els.childrenToggle.addEventListener('change', () => {
      state.children = els.childrenToggle.checked;
      visible = PAGE_SIZE;
      render();
    });
    els.favToggle.addEventListener('change', () => {
      state.favOnly = els.favToggle.checked;
      visible = PAGE_SIZE;
      render();
    });

    // sortowanie
    els.sortSelect.addEventListener('change', () => {
      state.sort = SORTS.includes(els.sortSelect.value) ? els.sortSelect.value : 'distance';
      visible = PAGE_SIZE;
      savePrefs();
      render();
    });

    // widok lista / mapa
    els.viewToggle.addEventListener('click', (event) => {
      const btn = event.target.closest('.view-btn');
      if (!btn) return;
      const view = btn.dataset.view === 'map' ? 'map' : 'list';
      if (view === state.view) return;
      state.view = view;
      savePrefs();
      render();
      if (view === 'map' && map && currentFiltered.length) {
        window.requestAnimationFrame(() => {
          map.invalidateSize();
          showMap(currentFiltered);
        });
      }
    });

    // aktywne filtry
    els.activeFilters.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-clear]');
      if (btn) clearFilter(btn.dataset.clear);
    });
    els.resetFiltersBtn.addEventListener('click', resetFilters);

    // lack more
    els.showMoreBtn.addEventListener('click', () => {
      visible += PAGE_SIZE;
      renderCards(currentFiltered);
    });

    // kliknięcia w kartach (delegacja)
    els.cardsEl.addEventListener('click', (event) => {
      if (event.target.closest('a, button')) return;
      const card = event.target.closest('.place-card');
      if (card) openPlace(card.dataset.id);
    });

    // delegacja globalna: ulubione i przyciski "Szczegóły"
    document.addEventListener('click', (event) => {
      const favBtn = event.target.closest('.js-fav');
      if (favBtn) {
        event.preventDefault();
        toggleFavorite(favBtn.dataset.favId);
        return;
      }
      const detailsBtn = event.target.closest('.js-details');
      if (detailsBtn) {
        event.preventDefault();
        openPlace(detailsBtn.dataset.id);
        return;
      }
      const closeBtn = event.target.closest('.js-close-sheet');
      if (closeBtn) {
        event.preventDefault();
        closeSheet();
      }
    });

    // okno szczegółów
    els.dialog.addEventListener('click', (event) => {
      if (event.target === els.dialog) closeSheet();
    });
    els.dialog.addEventListener('close', () => {
      activePlaceId = null;
      clearHash();
      if (els.toast && els.toast.parentElement === els.dialog) document.body.appendChild(els.toast);
    });
    els.dialog.addEventListener('cancel', () => {
      // natywne zamknięcie klawiszem Esc – obsłuży zdarzenie "close"
    });

    // motyw
    els.themeBtn.addEventListener('click', () => {
      const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next, true);
    });
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onSchemeChange = () => {
      if (prefs.theme !== 'light' && prefs.theme !== 'dark') applyTheme(null, false);
    };
    if (typeof media.addEventListener === 'function') media.addEventListener('change', onSchemeChange);
    else if (typeof media.addListener === 'function') media.addListener(onSchemeChange);

    // hash (#p=id) – bezpośredni link do placówki
    window.addEventListener('hashchange', () => {
      const id = placeIdFromHash();
      if (id) {
        if (id !== activePlaceId) {
          if (placesById.has(id)) openPlace(id, { updateHash: false });
          else clearHash();
        }
      } else if (els.dialog.open) {
        els.dialog.close();
      }
    });

    // PWA – instalacja
    let deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredPrompt = event;
      if (els.installBtn) els.installBtn.hidden = false;
    });
    if (els.installBtn) {
      els.installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        const promptEvent = deferredPrompt;
        deferredPrompt = null;
        els.installBtn.hidden = true;
        promptEvent.prompt();
        try {
          await promptEvent.userChoice;
        } catch (error) {
          /* ignorujemy */
        }
      });
    }
    window.addEventListener('appinstalled', () => {
      if (els.installBtn) els.installBtn.hidden = true;
      showToast('Aplikacja została zainstalowana');
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isSecure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!isSecure) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        /* offline nie będzie dostępny, ale aplikacja działa dalej */
      });
    });
  }

  // ─────────────────────────── start ───────────────────────────

  function init() {
    renderHeroStats();
    bindStaticInfo();
    applyTheme(prefs.theme === 'light' || prefs.theme === 'dark' ? prefs.theme : null, false);
    bindEvents();
    render();
    registerServiceWorker();

    const initialId = placeIdFromHash();
    if (initialId) {
      if (placesById.has(initialId)) openPlace(initialId, { updateHash: false });
      else clearHash();
    }
  }

  init();
})();
