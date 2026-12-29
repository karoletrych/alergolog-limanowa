# Alergo Limanowa

Statyczna aplikacja PWA (HTML + CSS + waniliowy JavaScript, bez frameworka i backendu) do szukania alergologa w Limanowej i okolicy: poradnie NFZ z kolejkami, placówki prywatne z cenami, kontaktem i mapą.

**Strona:** https://karoletrych.github.io/alergolog-limanowa/

## Co potrafi

- Lista placówek NFZ (Małopolska, świadczenie `PORADNIA ALERGOLOGICZNA`) z średnim czasem oczekiwania, liczbą oczekujących i danych za miesiąc sprawozdawczy – osobno dla przypadku stabilnego i pilnego.
- Placówki prywatne w Limanowej (orientacyjne ceny, lekarze, godziny, rejestracja online) – zweryfikowane ręcznie.
- Filtry: płatność (wszystkie / NFZ / prywatnie), odległość od centrum Limanowej (Limanowa, do 30 km, do 60 km, cała Małopolska), „przyjmuje dzieci”, „tylko ulubione”.
- Wyszukiwanie bez polskich znaków (nazwa, ulica, lekarz, usługa), sortowanie (odległość, czas oczekiwania, liczba oczekujących, nazwa), paginacja „Pokaż więcej”.
- Ulubione zapisywane w `localStorage` (przycisk serca na karcie i w szczegółach).
- Szczegóły placówki w oknie dialogowym z bezpośrednim linkiem `#p=<id>`, przyciskiem „Zadzwoń”, mapą, źródłami i datą weryfikacji.
- Mapa Leaflet + OpenStreetMap z markerami kolorowanymi według typu placówki (NFZ – niebieski, prywatnie – fioletowy).
- Tryb jasny / ciemny (z uwzględnieniem `prefers-color-scheme`), instalacja jako PWA (`beforeinstallprompt`), praca offline dzięki service workerowi.
- Zastrzeżenia: „średni czas oczekiwania” to średnia podana przez świadczeniodawcę, a nie gwarantowany termin; w nagłych przypadkach 112 / SOR.

## Struktura projektu

```
index.html                  szkielet strony, sprite SVG, sekcje
css/style.css               style (jasny/ciemny motyw, layout, karty, dialog, mapa)
js/app.js                   logika: filtry, wyszukiwanie, render, mapa, ulubione, PWA
data/data.json              wygenerowane dane (meta + placówki)
data/data.js                te same dane jako window.ALERGO_DATA (działa też z file://)
scripts/update.mjs          pobiera API NFZ, scala z curated.mjs, zapisuje dane
scripts/check.mjs           walidacja danych i plików aplikacji
scripts/serve.mjs           lokalny serwer statyczny do testów
scripts/curated.mjs         ręcznie zweryfikowane placówki (NFZ + prywatne) i źródła
scripts/geocode.json        cache geokodowania adresów (klucz: providerCode|teryt|adres)
vendor/leaflet/             Leaflet 1.9.4 (MIT) + obrazy
icons/                      ikony PWA (SVG + PNG, w tym maskable i apple-touch)
manifest.webmanifest        manifest PWA
sw.js                       service worker (app shell z cache, dane sieć→cache)
.github/workflows/update.yml  aktualizacja 2×/dzień + przebudowa Pages
```

## Dane

- **NFZ:** oficjalne API [Terminy Leczenia](https://api.nfz.gov.pl/app-itl-api/) (`https://api.nfz.gov.pl/app-itl-api`), województwo małopolskie (`province=06`), benefit `PORADNIA ALERGOLOGICZNA`, przypadki `1` (stabilny) i `2` (pilny). Statystyki kolejek (`average-period`, `awaiting`, `removed`, `update`) są tylko w szczegółach `/queues/{id}`, dlatego `update.mjs` pobiera je dla każdej kolejki (z limitem ~6 zapytań/s i ponowieniami przy 429). API nie udostępnia prognozy terminu ani „pierwszego wolnego terminu”.
- **Prywatne:** `scripts/curated.mjs` – zweryfikowane 29.12.2026 na stronach placówek i ZnanyLekarz; ceny są orientacyjne.
- **Odległości:** w linii prostej (haversine) od centrum Limanowej (`49.7019, 20.4223`). Dla adresów bez współrzędnych w API używany jest `scripts/geocode.json` (oznaczone jako przybliżone).
- **Awaryjność:** jeśli pojedyncza kolejka nie ma statystyk, używane są dane z poprzedniej publikacji (`stale: true`). Jeśli API nie zwróci żadnych statystyk lub zniknie poradnia NFZ w Limanowej, aktualizacja przerywa się bez nadpisania danych.

## Lokalnie

Wymagany Node.js ≥ 20 (zalecany 24). Brak zależności npm.

```bash
npm run serve      # http://localhost:5173/ (PWA i service worker działają na localhost)
npm run check      # walidacja danych i plików
npm run update     # pobranie danych z API NFZ i regeneracja data/data.{json,js} (~35 s)
```

Plik `index.html` można też otworzyć bezpośrednio z dysku (`file://`) – dane są wtedy ładowane z `data/data.js`, a service worker nie jest rejestrowany.

## Publikacja

GitHub Pages (źródło: gałąź `main`, katalog `/`). Workflow `Aktualizacja danych NFZ` uruchamia się codziennie ok. 06:23 i 16:23 czasu warszawskiego oraz ręcznie (`workflow_dispatch`): pobiera dane, waliduje, commituje zmiany w `data/` i zleca przebudowę Pages.

## Zastrzeżenia

To nieoficjalna aplikacja informacyjna, niezwiązana z NFZ ani placówkami. Nie stanowi porady medycznej. Terminy, zakres usług i ceny potwierdź telefonicznie. W nagłych przypadkach (duszność, obrzęk gardła, omdlenie) dzwoń pod **112** lub jedź na SOR.

Mapa: © OpenStreetMap contributors, kafelki na licencji ODbL. Leaflet © Volodymyr Agafonkin, licencja BSD-2-Clause.
