// Ręcznie zweryfikowane informacje o placówkach w Limanowej.
// Dane NFZ (kolejki, telefon, adres) są pobierane automatycznie z API,
// a wpisy oznaczone jako "nfz" tylko wzbogacają rekord z API.
// Ostatnia weryfikacja: 2026-12-29.

export const checkedAt = '2026-12-29';

export const curated = [
  // ───────────────────────── NFZ ─────────────────────────
  {
    id: 'szpital-powiatowy-limanowa',
    type: 'nfz',
    matchNfz: { providerCode: '063/100006' },
    name: 'Szpital Powiatowy w Limanowej im. Miłosierdzia Bożego',
    subtitle: 'Poradnia Alergologiczna',
    locality: 'Limanowa',
    address: 'ul. Józefa Piłsudskiego 61',
    postalCode: '34-600',
    lat: 49.7160365,
    lon: 20.4136574,
    website: 'https://szpitallimanowa.pl/poradnie/alergologiczna',
    children: true,
    childrenNote: 'Dzieci i dorośli (wg strony szpitala)',
    description:
      'Poradnia alergologiczna działająca w ramach NFZ przy Szpitalu Powiatowym w Limanowej. Diagnostyka i leczenie chorób alergicznych u dzieci i dorosłych, m.in. astmy, alergicznego nieżytu nosa, pokrzywki, atopowego zapalenia skóry i alergii pokarmowych.',
    doctors: [
      { name: 'lek. Adam Pajor', note: 'specjalista chorób wewnętrznych, chorób płuc i alergologii' },
      { name: 'lek. Joanna Górecka', note: 'lekarz' },
    ],
    services: [
      'diagnostyka i leczenie astmy oskrzelowej',
      'testy skórne',
      'badania czynnościowe układu oddechowego',
      'diagnostyka i leczenie AZS oraz pokrzywki',
      'alergiczny nieżyt nosa i spojówek',
      'immunoterapia swoista (odczulanie)',
      'diagnostyka i leczenie alergii pokarmowej',
      'aerozoloterapia i profilaktyka alergii',
    ],
    hours:
      'Rejestracja ogólna: pon.–czw. 7:00–19:00, pt. 7:00–16:00 (parter, budynek Przychodni Specjalistycznej).',
    nfzNote:
      'Wymagane skierowanie (kod resortowy 1010). Wizyta bezpłatna dla osób ubezpieczonych. W trybie pilnym potrzebne jest skierowanie oznaczone przez lekarza jako pilne.',
    sources: [
      {
        label: 'Szpital Powiatowy w Limanowej – Poradnia Alergologiczna',
        url: 'https://szpitallimanowa.pl/poradnie/alergologiczna',
      },
      {
        label: 'NFZ – API Terminy Leczenia (dane o kolejce)',
        url: 'https://api.nfz.gov.pl/app-itl-api/',
      },
    ],
  },

  // ─────────────────────── PRYWATNIE ───────────────────────
  {
    id: 'ultima-clinic',
    type: 'private',
    name: 'Ultima Clinic – Specjalistyczne Centrum Medyczne',
    subtitle: 'Alergologia • lek. Marcelina Żola',
    locality: 'Limanowa',
    address: 'ul. Kościuszki 50',
    postalCode: '34-600',
    lat: 49.7003822,
    lon: 20.4251633,
    phone: '+48 18 449 18 24',
    email: 'rejestracja@ultimaclinic.pl',
    website: 'https://www.ultimaclinic.pl/',
    bookingUrl: 'https://www.znanylekarz.pl/profil/marcelina-zola',
    bookingLabel: 'Umów online',
    children: true,
    childrenNote: 'Dzieci i dorośli',
    audience: 'Dzieci i dorośli',
    priceFrom: 270,
    priceNote: 'Konsultacja alergologiczna • cena wg ZnanyLekarz (29.12.2026)',
    description:
      'Specjalistyczne centrum medyczne w Limanowej. Alergologia dla dzieci i dorosłych – diagnostyka i leczenie alergii, m.in. astmy, alergicznego nieżytu nosa, atopowego zapalenia skóry i pokrzywki.',
    doctors: [
      { name: 'lek. Marcelina Żola', note: 'specjalistka alergologii i pediatrii' },
    ],
    services: [
      'konsultacja alergologiczna',
      'diagnostyka i leczenie alergii u dzieci i dorosłych',
      'rejestracja telefoniczna i online',
    ],
    hours: 'Rejestracja telefoniczna w godzinach pracy placówki. Wizyty także przez ZnanyLekarz.',
    prices: [
      { label: 'Konsultacja alergologiczna', value: '270 zł' },
    ],
    priceDisclaimer: 'Ceny orientacyjne (ZnanyLekarz, 29.12.2026) – potwierdź w rejestracji.',
    sources: [
      { label: 'Ultima Clinic – Alergologia', url: 'https://www.ultimaclinic.pl/specjalizacje/alergologia/' },
      { label: 'Ultima Clinic – lek. Marcelina Żola', url: 'https://www.ultimaclinic.pl/lekarze/marcelina-zola/' },
      { label: 'ZnanyLekarz – alergolodzy w Limanowej', url: 'https://www.znanylekarz.pl/alergolog/limanowa' },
    ],
  },
  {
    id: 'krakowskamed',
    type: 'private',
    name: 'KrakowskaMED sp. z o.o.',
    subtitle: 'Prywatna przychodnia specjalistyczna • alergologia',
    locality: 'Limanowa',
    address: 'ul. Krakowska 1',
    postalCode: '34-600',
    lat: 49.7218323,
    lon: 20.403841,
    phone: '+48 600 502 771',
    phoneAlt: '+48 600 502 772',
    email: 'info@krakowskamed.pl',
    website: 'https://krakowskamed.pl/',
    bookingUrl: 'https://krakowskamed.pl/',
    bookingLabel: 'Rejestracja online',
    children: true,
    childrenNote: 'Dzieci i dorośli – lek. Joanna Górecka; lek. Marcelina Żola przyjmuje do 30. r.ż.',
    audience: 'Dzieci i dorośli',
    description:
      'Prywatna przychodnia specjalistyczna przy ul. Krakowskiej w Limanowej. Poradnia alergologiczna, rejestracja telefoniczna oraz online (całą dobę).',
    doctors: [
      {
        name: 'lek. Joanna Górecka',
        note: 'alergolog (w trakcie specjalizacji); przyjmuje dzieci i dorosłych. W trakcie wizyty możliwe testy skórne i płatkowe oraz odczulanie.',
      },
      {
        name: 'lek. Marcelina Żola',
        note: 'pediatra i alergolog; przyjmuje do 30. r.ż.',
      },
    ],
    services: [
      'konsultacja alergologiczna',
      'testy alergiczne skórne (wziewne, pokarmowe)',
      'testy płatkowe',
      'odczulanie',
    ],
    hours:
      'Rejestracja telefoniczna: pon.–pt. 7:00–17:00, sob. 7:00–11:00. Rejestracja online: całą dobę.',
    registrationNote:
      'Zakres usług oraz godziny przyjęć poszczególnych lekarzy potwierdź w rejestracji.',
    priceDisclaimer: 'Ceny konsultacji nie są publikowane – potwierdź w rejestracji.',
    sources: [
      { label: 'KrakowskaMED – kontakt', url: 'https://www.krakowskamed.pl/kontakt.html' },
      { label: 'KrakowskaMED – alergolog', url: 'https://krakowskamed.pl/pl/alergolog-limanowa.html' },
      {
        label: 'Limanowa.in – nowi lekarze w KrakowskaMED (11.07.2025)',
        url: 'https://limanowa.in/aktualnosci/nowi-lekarze-w-krakowska-med-laryngolog-diabetolog-reumatolog-i-alergolog/77813',
      },
      { label: 'ZnanyLekarz – lek. Joanna Górecka', url: 'https://www.znanylekarz.pl/joanna-gorecka-5/alergolog/limanowa' },
    ],
  },
  {
    id: 'medyk',
    type: 'private',
    name: 'Zespół Poradni Specjalistycznych MEDYK',
    subtitle: 'Poradnia alergologiczna',
    locality: 'Limanowa',
    address: 'ul. Żwirki i Wigury 3',
    postalCode: '34-600',
    lat: 49.6993455,
    lon: 20.4178958,
    phone: '+48 18 337 26 87',
    email: 'medyk.limanowa@op.pl',
    website: 'https://medyk.limanowa.pl/',
    children: true,
    childrenNote: 'Dzieci i dorośli',
    audience: 'Dzieci i dorośli',
    priceFrom: 250,
    priceNote: 'Konsultacja alergologiczna • cena wg strony placówki (29.12.2026)',
    description:
      'Prywatna poradnia alergologiczna dla dorosłych i dzieci. Diagnostyka i leczenie alergii pokarmowych, oddechowych i skórnych, testy skórne punktowe, testy płatkowe T.R.U.E. TEST oraz odczulanie.',
    doctors: [
      { name: 'lek. med. Kazimierz Trojnarski', note: 'specjalista alergolog' },
    ],
    services: [
      'leczenie astmy oskrzelowej',
      'leczenie alergicznego nieżytu nosa',
      'leczenie alergicznych chorób skóry',
      'leczenie alergii pokarmowych',
      'testy skórne punktowe (wziewne i pokarmowe)',
      'testy płatkowe T.R.U.E. TEST',
      'odczulanie',
    ],
    hours:
      'Rejestracja telefoniczna lub osobista: pon.–pt. 8:00–15:00. Terminy przyjęć potwierdź w rejestracji.',
    registrationNote:
      'Poradnia alergologiczna świadczy usługi wyłącznie prywatnie (płatne przez pacjenta).',
    prices: [
      { label: 'Konsultacja alergologiczna', value: '250 zł' },
      { label: 'Testy skórne punktowe – panel wziewny', value: '300 zł' },
      { label: 'Naskórkowy test płatkowy T.R.U.E. TEST', value: '400 zł' },
    ],
    priceDisclaimer: 'Ceny wg strony placówki (29.12.2026) – potwierdź w rejestracji.',
    sources: [
      { label: 'ZPS MEDYK – poradnia alergologiczna', url: 'https://medyk.limanowa.pl/poradnia-alergologiczna' },
      { label: 'ZPS MEDYK – kontakt', url: 'https://medyk.limanowa.pl/kontakt' },
    ],
  },
];
