import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {createServer} from 'vite';
import {
  DEFAULT_WEATHER_API_BASE_URL,
  WEATHER_RETRY_DELAY,
  WEATHER_TTL,
  WeatherFetchError,
  approximatePlace,
  fetchWeather,
  parseRetryAfterMs,
  readWeatherCache,
  resolveWeatherApiBaseUrl,
  saveWeatherPlace,
  searchWeatherPlaces,
  validateWeatherSnapshot,
  weatherErrorLabel,
  weatherRefreshDelay,
  writeWeatherCache,
} from '../src/lib/miaoWeather.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const validPayload = (now = Date.now()) => ({
  temperature: 17.4,
  code: 2,
  day: true,
  wind: 14.2,
  at: now,
  source: 'MET Norway',
  days: [
    {date: '2027-01-01', min: 10, max: 18, code: 2},
    {date: '2027-01-02', min: 9, max: 16, code: 61},
    {date: '2027-01-03', min: 8, max: 15, code: 0},
    {date: '2027-01-04', min: 11, max: 19, code: 3},
    {date: '2027-01-05', min: 12, max: 20, code: 0},
  ],
});

test('dedicated VITE_WEATHER_API_BASE_URL is isolated from VITE_API_BASE_URL and rejects credentials or HTTP', () => {
  assert.equal(DEFAULT_WEATHER_API_BASE_URL, 'https://feedmiao-meteo.feedmiao.workers.dev');
  assert.equal(resolveWeatherApiBaseUrl(), 'https://feedmiao-meteo.feedmiao.workers.dev');
  assert.equal(
    resolveWeatherApiBaseUrl('https://feedmiao-meteo.feedmiao.workers.dev///'),
    'https://feedmiao-meteo.feedmiao.workers.dev',
  );
  assert.throws(() => resolveWeatherApiBaseUrl('http://feedmiao-meteo.feedmiao.workers.dev'), WeatherFetchError);
  assert.throws(() => resolveWeatherApiBaseUrl('https://user:pass@feedmiao-meteo.feedmiao.workers.dev'), WeatherFetchError);
  assert.throws(() => resolveWeatherApiBaseUrl('https://feedmiao-meteo.feedmiao.workers.dev?token=1'), WeatherFetchError);

  const weatherSrc = readFileSync(new URL('../src/lib/miaoWeather.ts', import.meta.url), 'utf8');
  assert.match(weatherSrc, /VITE_WEATHER_API_BASE_URL/);
  assert.doesNotMatch(weatherSrc, /import\.meta\.env\??\.VITE_API_BASE_URL/);
  assert.doesNotMatch(weatherSrc, /api\.met\.no|open-meteo\.com/);

  const apiSrc = readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
  assert.match(apiSrc, /VITE_API_BASE_URL/);
  assert.doesNotMatch(apiSrc, /VITE_WEATHER_API_BASE_URL/);

  const buildApk = readFileSync(new URL('../.github/workflows/build-apk.yml', import.meta.url), 'utf8');
  assert.match(buildApk, /VITE_WEATHER_API_BASE_URL:\s*\$\{\{\s*vars\.VITE_WEATHER_API_BASE_URL \|\| 'https:\/\/feedmiao-meteo\.feedmiao\.workers\.dev'\s*\}\}/);
  const validate = readFileSync(new URL('../.github/workflows/validate-changes.yml', import.meta.url), 'utf8');
  assert.match(validate, /VITE_WEATHER_API_BASE_URL:\s*\$\{\{\s*vars\.VITE_WEATHER_API_BASE_URL \|\| 'https:\/\/feedmiao-meteo\.feedmiao\.workers\.dev'\s*\}\}/);
});

test('validateWeatherSnapshot accepts valid 5-day MET Norway payloads and strips unexpected fields', () => {
  const now = Date.UTC(2027, 0, 1, 12, 0);
  const clean = validateWeatherSnapshot({...validPayload(now), extraInjected: 'ignored'}, now);
  assert.equal(clean.source, 'MET Norway');
  assert.equal(clean.days?.length, 5);
  assert.equal('extraInjected' in clean, false);

  for (const bad of [
    null,
    {...validPayload(now), source: 'Open-Meteo'},
    {...validPayload(now), temperature: 999},
    {...validPayload(now), wind: -3},
    {...validPayload(now), at: now + 120_000},
    {...validPayload(now), days: []},
    {...validPayload(now), days: [...validPayload(now).days, {date: '2027-01-06', min: 1, max: 5, code: 0}]},
    {...validPayload(now), days: [{date: '2027-01-01', min: 20, max: 10, code: 0}]},
    {...validPayload(now), days: [{date: 'bad-date', min: 10, max: 15, code: 0}]},
  ]) {
    assert.throws(() => validateWeatherSnapshot(bad, now), WeatherFetchError);
  }
});

test('fetchWeather deduplicates concurrent calls, sends only 1-decimal coords without PII, and classifies 403/429/503/timeout/offline', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const place = approximatePlace('Sassari', 40.7259, 8.5557);
    assert.deepEqual(place, {name: 'Sassari', latitude: 40.7, longitude: 8.6});

    let calls = 0;
    let release;
    const gate = new Promise((r) => {release = r;});
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(url, 'https://feedmiao-meteo.feedmiao.workers.dev/api/weather-lite?lat=40.7&lon=8.6');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.referrerPolicy, 'no-referrer');
      assert.equal(options.headers, undefined);
      await gate;
      return Response.json(validPayload());
    };

    const p1 = fetchWeather(place, new AbortController().signal);
    const p2 = fetchWeather(approximatePlace('Altra etichetta', 40.74, 8.56), new AbortController().signal);
    assert.equal(calls, 1);
    release();
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.deepEqual(r1, r2);
    assert.equal(calls, 1);

    globalThis.fetch = async () => new Response(JSON.stringify({error: 'Origin non autorizzato'}), {status: 403});
    await assert.rejects(
      fetchWeather(place, new AbortController().signal),
      (err) => err instanceof WeatherFetchError && err.kind === 'forbidden' && err.status === 403 && err.retryAfterMs === WEATHER_TTL,
    );

    globalThis.fetch = async () => new Response(JSON.stringify({error: 'Riprova più tardi'}), {
      status: 429,
      headers: {'Retry-After': '1800'},
    });
    await assert.rejects(
      fetchWeather(place, new AbortController().signal),
      (err) => err instanceof WeatherFetchError && err.kind === 'rate_limited' && err.status === 429 && err.retryAfterMs === 1_800_000,
    );

    globalThis.fetch = async () => new Response(JSON.stringify({error: 'Meteo non disponibile'}), {
      status: 503,
      headers: {'Retry-After': '900'},
    });
    await assert.rejects(
      fetchWeather(place, new AbortController().signal),
      (err) => err instanceof WeatherFetchError && err.kind === 'unavailable' && err.status === 503 && err.retryAfterMs === 900_000,
    );

    globalThis.fetch = async () => {throw new TypeError('Failed to fetch');};
    await assert.rejects(
      fetchWeather(place, new AbortController().signal),
      (err) => err instanceof WeatherFetchError && err.kind === 'offline',
    );

    const aborted = new AbortController();
    aborted.abort();
    globalThis.fetch = async (_u, opt) => {
      if (opt.signal.aborted) {
        const e = new Error('Aborted');
        e.name = 'AbortError';
        throw e;
      }
      return Response.json(validPayload());
    };
    await assert.rejects(
      fetchWeather(place, aborted.signal),
      (err) => err instanceof WeatherFetchError && err.kind === 'timeout',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('city switch clears cache, expired cache remains readable for offline fallback, and 12h refresh triggers after expiry', () => {
  const storage = createMemoryStorage();
  globalThis.localStorage = storage;
  try {
    const sassari = approximatePlace('Sassari', 40.72, 8.56);
    const milano = approximatePlace('Milano', 45.46, 9.19);
    const oldAt = Date.now() - WEATHER_TTL - 5_000;
    const stale = validateWeatherSnapshot(validPayload(oldAt), Date.now());

    saveWeatherPlace(sassari);
    writeWeatherCache(sassari, stale);
    assert.deepEqual(readWeatherCache(sassari), stale);
    assert.equal(weatherRefreshDelay(Date.now(), stale.at, null), 0);

    saveWeatherPlace(milano);
    assert.equal(readWeatherCache(sassari), null);
    assert.equal(readWeatherCache(milano), null);
    assert.equal(parseRetryAfterMs('900'), 900_000);
    assert.equal(parseRetryAfterMs('10'), 60_000);
    assert.equal(parseRetryAfterMs('999999'), WEATHER_TTL);
    assert.equal(WEATHER_RETRY_DELAY, 3_600_000);
    assert.equal(weatherErrorLabel('offline'), 'Offline');
  } finally {
    delete globalThis.localStorage;
  }
});

test('WeatherLiteDays renders temperature, condition, wind, 5-day MiaoIcons, Light/Dark/AMOLED classes, attribution and stale fallback', async () => {
  const server = await createServer({server: {middlewareMode: true, hmr: false}, appType: 'custom'});
  try {
    const {WeatherLiteDays, WeatherInfo, WeatherLiteDialog, MiaoWeatherIcon} = await server.ssrLoadModule('/src/components/MiaoWeather.tsx');
    const place = approximatePlace('Sassari', 40.7, 8.6);
    const snap = validPayload(Date.now() - WEATHER_TTL - 10_000);
    const now=new Date();
    const date=(i)=>{const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
    snap.days=snap.days.map((d,i)=>({...d,date:date(i)}));

    const cardHtml = renderToStaticMarkup(
      React.createElement(WeatherLiteDays, {
        weather: {place, snapshot: snap, error: true, errorKind: 'unavailable', choose() {}},
      }),
    );
    assert.match(cardHtml, /17°/);
    assert.match(cardHtml, /Sassari/);
    assert.match(cardHtml, /Parzialmente nuvoloso/);
    assert.match(cardHtml, /Vento 14 km\/h/);
    assert.match(cardHtml, /Non aggiornato \(Servizio non disponibile\)/);
    assert.match(cardHtml, /\/miaometeo\/partly\.webp/);
    assert.match(cardHtml, /\/miaometeo\/rain\.webp/);
    assert.match(cardHtml, /\/miaometeo\/sun\.webp/);
    assert.match(cardHtml, /MET Norway · CC BY 4\.0/);
    assert.match(cardHtml, /dark:bg-pal-dark-card/);
    assert.match(cardHtml, /dark:text-pal-lilac/);
    assert.match(cardHtml, /Dati in cache/);
    assert.equal((cardHtml.match(/<img [^>]*width="192" height="192"/g)||[]).length,5);
    const yesterday={...snap,days:snap.days.map((d,i)=>({...d,date:date(i-1)}))};
    const shifted=renderToStaticMarkup(React.createElement(WeatherLiteDays,{weather:{place,snapshot:yesterday,error:false,errorKind:null,choose(){}}}));
    assert.equal((shifted.match(/<img [^>]*width="192" height="192"/g)||[]).length,4);
    assert.doesNotMatch(shifted,/miaometeo\/partly\.webp/);
    const dialogHtml = renderToStaticMarkup(React.createElement(WeatherLiteDialog, {
      weather: {place,snapshot:snap,error:false,errorKind:null,choose(){}},onClose(){}
    }));
    assert.match(dialogHtml,/aria-label="MiaoMeteo"/);
    assert.match(dialogHtml,/>MiaoMeteo<\/h2>/);
    assert.doesNotMatch(dialogHtml,/MiaoMeteo Lite/);
    const iconHtml=renderToStaticMarkup(React.createElement(MiaoWeatherIcon,{mascot:{id:'cloudy',label:'Nuvoloso'},decorative:true}));
    assert.match(iconHtml,/src="\/miaometeo\/cloudy\.webp" alt=""/);
    assert.match(iconHtml,/width="192" height="192"/);

    const infoHtml = renderToStaticMarkup(
      React.createElement(WeatherInfo, {
        weather: {place, snapshot: snap, error: true, errorKind: 'rate_limited', choose() {}},
      }),
    );
    assert.match(infoHtml, /17°/);
    assert.match(infoHtml, /Non aggiornato/);

    const {WeatherSettings} = await server.ssrLoadModule('/src/components/MiaoWeather.tsx');
    const settingsHtml = renderToStaticMarkup(
      React.createElement(WeatherSettings, {embedded: true, place: null, onChoose() {}, onClose() {}}),
    );
    assert.match(settingsHtml, /aria-label="Città"/);
    assert.match(settingsHtml, /Cerca città/);
    assert.match(settingsHtml, /Usa posizione approssimativa/);
    assert.doesNotMatch(settingsHtml, /Inserisci coordinate manualmente|aria-label="Latitudine"|aria-label="Longitudine"/);
  } finally {
    await server.close();
  }
});

test('searchWeatherPlaces works on web via Photon fallback, prioritizes Italy, cleans slash names and rounds coordinates', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, options) => {
      assert.match(url, /^https:\/\/photon\.komoot\.io\/api\/\?/);
      assert.equal(options.credentials, 'omit');
      assert.equal(options.referrerPolicy, 'no-referrer');
      return Response.json({
        features: [
          {
            geometry: {coordinates: [-3.5697, 14.3097]},
            properties: {name: 'Sassari', state: 'Mopti', country: 'Mali', countrycode: 'ML'},
          },
          {
            geometry: {coordinates: [8.5612, 40.7234]},
            properties: {name: 'Tàttari/Sassari', state: 'Sardigna/Sardegna', country: 'Italia', countrycode: 'IT'},
          },
          {
            geometry: {coordinates: [8.5619, 40.7432]},
            properties: {name: 'Sassari 2', state: 'Sardegna', country: 'Italia', countrycode: 'IT'},
          },
        ],
      });
    };
    const results = await searchWeatherPlaces('Sassari', new AbortController().signal);
    assert.equal(results.length, 2);
    assert.deepEqual(results[0], {name: 'Sassari, Sardegna, Italia', latitude: 40.7, longitude: 8.6});
    assert.deepEqual(results[1], {name: 'Sassari, Mopti, Mali', latitude: 14.3, longitude: -3.6});
  } finally {
    globalThis.fetch = originalFetch;
  }
});

