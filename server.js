import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
try {
  process.loadEnvFile?.(path.join(__dirname, '.env'));
} catch (err) {
  if (err?.code !== 'ENOENT') throw err;
}

const app = express();
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Simple in-memory TTL cache to keep weather & web lookups snappy
const cache = new Map();
function getCache(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}
function setCache(key, value, ttlMs = 300_000) {
  if (cache.size > 200) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function fetchJson(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'TejsWeatherApp/1.0 (https://localhost)',
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const WMO_LABELS = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

function getAqiLabel(aqi) {
  if (aqi == null) return 'Unknown';
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Moderate';
  if (aqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (aqi <= 200) return 'Unhealthy';
  if (aqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

function getUvLabel(uv) {
  if (uv == null) return 'Low';
  if (uv < 3) return 'Low';
  if (uv < 6) return 'Moderate';
  if (uv < 8) return 'High';
  if (uv < 11) return 'Very High';
  return 'Extreme';
}

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: "Tej's Weather App",
    aiEnhanced: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

// Geocoding search endpoint
app.get('/api/geocode', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) {
    return res.json({ results: [] });
  }
  const cacheKey = `geo:${q.toLowerCase()}`;
  const cached = getCache(cacheKey);
  if (cached) return res.json(cached);

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      q
    )}&count=8&language=en&format=json`;
    const data = await fetchJson(url);
    const results = (data.results || []).map((r) => ({
      id: `${r.id || `${r.latitude},${r.longitude}`}`,
      name: r.name,
      country: r.country || '',
      countryCode: r.country_code || '',
      admin1: r.admin1 || '',
      latitude: r.latitude,
      longitude: r.longitude,
      timezone: r.timezone || 'auto',
      elevation: r.elevation ?? null,
      population: r.population ?? null,
    }));
    const payload = { results };
    setCache(cacheKey, payload, 15 * 60_000);
    res.json(payload);
  } catch (err) {
    res.status(502).json({
      error: 'Unable to reach location search service.',
      details: err.message,
      results: [],
    });
  }
});

// Reverse geocoding endpoint (Google Geocoding API v4 server proxy with Photon fallback)
function parseGoogleAddress(result, lat, lon) {
  const comps = result?.addressComponents || [];
  const pick = (...types) => {
    const found = comps.find((c) => types.some((t) => (c.types || []).includes(t)));
    return found?.longText || found?.shortText || '';
  };
  const locality =
    pick('sublocality_level_1', 'sublocality', 'neighborhood') ||
    pick('locality') ||
    pick('administrative_area_level_3', 'administrative_area_level_2');
  const city = pick('locality') || pick('administrative_area_level_2');
  const state = pick('administrative_area_level_1');
  const country = pick('country');
  const postcode = pick('postal_code');
  const name = locality || city || state || `${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}`;
  const admin1 = [city && city !== name ? city : '', state]
    .filter((v, i, arr) => v && arr.indexOf(v) === i)
    .join(', ');
  return {
    name,
    admin1,
    country,
    postcode,
    formattedAddress: result?.formattedAddress || [name, admin1, country].filter(Boolean).join(', '),
    latitude: Number(lat),
    longitude: Number(lon),
    placeId: result?.placeId || '',
    provider: 'google-maps',
  };
}

app.get('/api/reverse-geocode', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return res.status(400).json({ error: 'Valid lat and lon parameters are required.' });
  }
  const cacheKey = `rgeo:${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = getCache(cacheKey);
  if (cached) return res.json(cached);

  // Primary: Google Maps Geocoding API v4 (Server Key)
  const gKey = process.env.GOOGLE_MAPS_API_KEY;
  if (gKey) {
    try {
      const gUrl = `https://geocode.googleapis.com/v4/geocode/location?location.latitude=${encodeURIComponent(
        lat
      )}&location.longitude=${encodeURIComponent(lon)}`;
      const gData = await fetchJson(
        gUrl,
        {
          headers: {
            'X-Goog-Api-Key': gKey,
            'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents,results.types',
            'X-Goog-Maps-Solution-ID': 'gmp_git_agentskills_v1',
          },
        },
        7000
      );
      if (Array.isArray(gData?.results) && gData.results.length > 0) {
        const payload = parseGoogleAddress(gData.results[0], lat, lon);
        setCache(cacheKey, payload, 30 * 60_000);
        return res.json(payload);
      }
    } catch {
      // Gracefully fall through to Photon reverse geocoding
    }
  }

  // Fallback: Photon OSM reverse geocoder
  try {
    const pData = await fetchJson(
      `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&limit=1`,
      {},
      7000
    );
    const p = pData?.features?.[0]?.properties;
    if (p) {
      const primary = p.locality || p.city || p.town || p.village || p.name || p.district || p.county;
      const area = p.district && p.district !== primary ? p.district : p.county && p.county !== primary ? p.county : '';
      const admin1 = [p.city && p.city !== primary ? p.city : '', area, p.state || '']
        .filter((v, i, arr) => v && arr.indexOf(v) === i)
        .slice(0, 2)
        .join(', ');
      const parts = [p.name && p.name !== primary ? p.name : '', p.street, p.locality, p.city, p.district, p.state, p.postcode, p.country]
        .filter((v, i, arr) => v && arr.indexOf(v) === i);
      const payload = {
        name: primary || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        admin1,
        country: p.country || '',
        postcode: p.postcode || '',
        formattedAddress: parts.join(', '),
        latitude: lat,
        longitude: lon,
        provider: 'photon',
      };
      setCache(cacheKey, payload, 30 * 60_000);
      return res.json(payload);
    }
  } catch {
    // ignore
  }

  res.status(404).json({ error: 'Unable to resolve exact address for these coordinates.' });
});

// Reverse lookup helper for coordinates
async function fetchWeatherBundle(lat, lon, meta = {}) {
  const key = `wx:${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
  const cached = getCache(key);
  if (cached) {
    return {
      ...cached,
      location: { ...cached.location, ...meta },
      cached: true,
    };
  }

  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m` +
    `&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,pressure_msl,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,shortwave_radiation,cape,is_day` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant` +
    `&timezone=auto&forecast_days=7`;

  const aqUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
    `&current=us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,dust,aerosol_optical_depth,uv_index,uv_index_clear_sky,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen` +
    `&hourly=us_aqi,pm2_5,pm10,ozone` +
    `&timezone=auto&forecast_days=2`;

  const [wxRes, aqRes] = await Promise.allSettled([
    fetchJson(weatherUrl, {}, 9000),
    fetchJson(aqUrl, {}, 9000),
  ]);

  if (wxRes.status !== 'fulfilled') {
    throw new Error(wxRes.reason?.message || 'Weather feed unavailable');
  }
  const wx = wxRes.value;
  const aq = aqRes.status === 'fulfilled' ? aqRes.value : null;

  // Match current hour index in hourly series using timezone-local time prefix
  const currentTimeStr = wx.current?.time || '';
  const hourPrefix = currentTimeStr.slice(0, 13);
  let curHourIdx = (wx.hourly?.time || []).findIndex((t) => t.startsWith(hourPrefix));
  if (curHourIdx < 0) curHourIdx = 0;

  const h = wx.hourly || {};
  const hourly = [];
  const totalHours = Math.min((h.time || []).length, curHourIdx + 24);
  for (let i = curHourIdx; i < totalHours; i++) {
    hourly.push({
      time: h.time[i],
      temp: h.temperature_2m?.[i] ?? null,
      apparentTemp: h.apparent_temperature?.[i] ?? null,
      humidity: h.relative_humidity_2m?.[i] ?? null,
      dewPoint: h.dew_point_2m?.[i] ?? null,
      precipProb: h.precipitation_probability?.[i] ?? 0,
      precip: h.precipitation?.[i] ?? 0,
      weatherCode: h.weather_code?.[i] ?? 0,
      pressure: h.pressure_msl?.[i] ?? null,
      cloudCover: h.cloud_cover?.[i] ?? 0,
      cloudLow: h.cloud_cover_low?.[i] ?? 0,
      cloudMid: h.cloud_cover_mid?.[i] ?? 0,
      cloudHigh: h.cloud_cover_high?.[i] ?? 0,
      visibility: h.visibility?.[i] ?? null,
      windSpeed: h.wind_speed_10m?.[i] ?? null,
      windDir: h.wind_direction_10m?.[i] ?? 0,
      windGusts: h.wind_gusts_10m?.[i] ?? null,
      uvIndex: h.uv_index?.[i] ?? 0,
      solarRadiation: h.shortwave_radiation?.[i] ?? 0,
      cape: h.cape?.[i] ?? 0,
      isDay: h.is_day?.[i] ?? 1,
    });
  }

  // Compute pressure trend over next 3 hours vs current
  const pNow = wx.current?.pressure_msl ?? h.pressure_msl?.[curHourIdx] ?? 1013;
  const pAhead = h.pressure_msl?.[Math.min((h.pressure_msl?.length || 1) - 1, curHourIdx + 3)] ?? pNow;
  const pDiff = Number((pAhead - pNow).toFixed(1));
  const pressureTrend = pDiff > 0.6 ? 'Rising' : pDiff < -0.6 ? 'Falling' : 'Steady';

  const d = wx.daily || {};
  const daily = (d.time || []).map((date, i) => ({
    date,
    weatherCode: d.weather_code?.[i] ?? 0,
    tempMax: d.temperature_2m_max?.[i] ?? null,
    tempMin: d.temperature_2m_min?.[i] ?? null,
    apparentMax: d.apparent_temperature_max?.[i] ?? null,
    apparentMin: d.apparent_temperature_min?.[i] ?? null,
    sunrise: d.sunrise?.[i] ?? null,
    sunset: d.sunset?.[i] ?? null,
    daylightSeconds: d.daylight_duration?.[i] ?? null,
    sunshineSeconds: d.sunshine_duration?.[i] ?? null,
    uvMax: d.uv_index_max?.[i] ?? 0,
    precipSum: d.precipitation_sum?.[i] ?? 0,
    precipProbMax: d.precipitation_probability_max?.[i] ?? 0,
    windMax: d.wind_speed_10m_max?.[i] ?? 0,
    gustMax: d.wind_gusts_10m_max?.[i] ?? 0,
    windDirDominant: d.wind_direction_10m_dominant?.[i] ?? 0,
  }));

  const currentHourSample = hourly[0] || {};
  const aqCur = aq?.current || {};
  const aqHourly = [];
  if (aq?.hourly?.time) {
    let aqIdx = aq.hourly.time.findIndex((t) => t.startsWith(hourPrefix));
    if (aqIdx < 0) aqIdx = 0;
    const aqEnd = Math.min(aq.hourly.time.length, aqIdx + 24);
    for (let i = aqIdx; i < aqEnd; i++) {
      aqHourly.push({
        time: aq.hourly.time[i],
        usAqi: aq.hourly.us_aqi?.[i] ?? null,
        pm25: aq.hourly.pm2_5?.[i] ?? null,
        pm10: aq.hourly.pm10?.[i] ?? null,
        ozone: aq.hourly.ozone?.[i] ?? null,
      });
    }
  }

  const bundle = {
    location: {
      name: meta.name || `${Number(lat).toFixed(2)}, ${Number(lon).toFixed(2)}`,
      admin1: meta.admin1 || '',
      country: meta.country || '',
      latitude: wx.latitude ?? Number(lat),
      longitude: wx.longitude ?? Number(lon),
      elevation: wx.elevation ?? null,
      timezone: wx.timezone || 'UTC',
      timezoneAbbr: wx.timezone_abbreviation || '',
      utcOffsetSeconds: wx.utc_offset_seconds ?? 0,
    },
    current: {
      time: wx.current?.time || new Date().toISOString(),
      temp: wx.current?.temperature_2m ?? null,
      apparentTemp: wx.current?.apparent_temperature ?? null,
      humidity: wx.current?.relative_humidity_2m ?? null,
      dewPoint: currentHourSample.dewPoint ?? null,
      isDay: wx.current?.is_day ?? 1,
      precipitation: wx.current?.precipitation ?? 0,
      rain: wx.current?.rain ?? 0,
      showers: wx.current?.showers ?? 0,
      snowfall: wx.current?.snowfall ?? 0,
      weatherCode: wx.current?.weather_code ?? 0,
      condition: WMO_LABELS[wx.current?.weather_code ?? 0] || 'Variable conditions',
      cloudCover: wx.current?.cloud_cover ?? 0,
      cloudLow: currentHourSample.cloudLow ?? 0,
      cloudMid: currentHourSample.cloudMid ?? 0,
      cloudHigh: currentHourSample.cloudHigh ?? 0,
      pressure: wx.current?.pressure_msl ?? 1013,
      surfacePressure: wx.current?.surface_pressure ?? null,
      pressureTrend,
      pressureDelta3h: pDiff,
      visibility: currentHourSample.visibility ?? null,
      windSpeed: wx.current?.wind_speed_10m ?? 0,
      windDir: wx.current?.wind_direction_10m ?? 0,
      windGusts: wx.current?.wind_gusts_10m ?? 0,
      uvIndex: aqCur.uv_index ?? currentHourSample.uvIndex ?? 0,
      uvClearSky: aqCur.uv_index_clear_sky ?? currentHourSample.uvIndex ?? 0,
      solarRadiation: currentHourSample.solarRadiation ?? 0,
      cape: currentHourSample.cape ?? 0,
      precipProb: currentHourSample.precipProb ?? 0,
    },
    airQuality: {
      available: Boolean(aq?.current),
      usAqi: aqCur.us_aqi ?? null,
      europeanAqi: aqCur.european_aqi ?? null,
      label: getAqiLabel(aqCur.us_aqi),
      pm25: aqCur.pm2_5 ?? null,
      pm10: aqCur.pm10 ?? null,
      ozone: aqCur.ozone ?? null,
      no2: aqCur.nitrogen_dioxide ?? null,
      so2: aqCur.sulphur_dioxide ?? null,
      co: aqCur.carbon_monoxide ?? null,
      dust: aqCur.dust ?? null,
      aod: aqCur.aerosol_optical_depth ?? null,
      pollen: {
        alder: aqCur.alder_pollen ?? null,
        birch: aqCur.birch_pollen ?? null,
        grass: aqCur.grass_pollen ?? null,
        mugwort: aqCur.mugwort_pollen ?? null,
        olive: aqCur.olive_pollen ?? null,
        ragweed: aqCur.ragweed_pollen ?? null,
      },
      hourly: aqHourly,
    },
    hourly,
    daily,
    fetchedAt: new Date().toISOString(),
  };

  setCache(key, bundle, 5 * 60_000);
  return bundle;
}

// Combined Weather + Air Quality endpoint
app.get('/api/weather', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return res.status(400).json({ error: 'Valid latitude and longitude parameters are required.' });
  }
  const meta = {
    name: req.query.name ? String(req.query.name).slice(0, 80) : undefined,
    country: req.query.country ? String(req.query.country).slice(0, 80) : undefined,
    admin1: req.query.admin1 ? String(req.query.admin1).slice(0, 80) : undefined,
  };
  try {
    const bundle = await fetchWeatherBundle(lat, lon, meta);
    res.json(bundle);
  } catch (err) {
    res.status(502).json({
      error: 'Unable to fetch live weather telemetry.',
      details: err.message,
    });
  }
});

// =========================================================================
// Tej AI Agent — Live Web, Browser/Services & Weather Telemetry Assistant
// =========================================================================

const CURATED_WEB_GUIDES = [
  {
    match: /(clear|delete|remove).*(cache|cookie|browsing data|history).*(chrome|browser|edge|brave|firefox|safari)?/i,
    title: 'Clearing Cache & Cookies Across Major Browsers',
    answer: [
      'Here is the fastest way to clear cache and cookies in every major internet browser:',
      '',
      '- **Google Chrome / Brave / Edge:** Press `Ctrl + Shift + Delete` (Windows/Linux) or `Cmd + Shift + Delete` (macOS) → select **Cached images and files** and **Cookies** → click **Delete data**.',
      '- **Mozilla Firefox:** Press `Ctrl + Shift + Delete` / `Cmd + Shift + Delete` → pick time range → check **Cookies** and **Cache** → **Clear Now**.',
      '- **Safari (macOS):** `Safari → Settings → Privacy → Manage Website Data → Remove All`, or press `Option + Cmd + E` to empty caches (with Develop menu enabled).',
      '- **Quick Single-Site Hard Refresh:** Hold `Ctrl + Shift + R` (`Cmd + Shift + R` on macOS) to reload without wiping cookies for other sites.',
      '',
      '**Tip:** Clearing cookies signs you out of web services; clearing *only* cached images/files keeps you logged in while fixing broken layouts.',
    ].join('\n'),
    sources: [
      { title: 'MDN Web Docs — HTTP Caching', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching' },
      { title: 'Google Chrome Help — Clear Cache & Cookies', url: 'https://support.google.com/accounts/answer/32050' },
    ],
  },
  {
    match: /(dns|1\.1\.1\.1|8\.8\.8\.8|quad9|cloudflare dns|google dns)/i,
    title: 'Public DNS Services Comparison',
    answer: [
      'Public DNS resolvers translate domain names into IP addresses and strongly affect lookup speed, privacy, and filtering:',
      '',
      '- **Cloudflare (`1.1.1.1` / `1.0.0.1`):** Fastest average global latency, strong privacy commitments (no query logging for ads), supports DNS-over-HTTPS (DoH) & DNS-over-TLS (DoT). Variant `1.1.1.2` blocks malware.',
      '- **Google Public DNS (`8.8.8.8` / `8.8.4.4`):** Ultra-reliable global anycast network, DNSSEC validation, and DoH/DoT support. Ideal for broad compatibility.',
      '- **Quad9 (`9.9.9.9` / `149.112.112.112`):** Security-first nonprofit resolver that automatically blocks known phishing and malware domains using threat intelligence feeds.',
      '- **NextDNS / AdGuard DNS:** Customizable ad, tracker, and parental filtering profiles across phones, desktops, and browsers.',
      '',
      'In most browsers (Chrome, Firefox, Edge, Brave), enable **Secure DNS (DoH)** under **Settings → Privacy & Security** to encrypt lookups over HTTPS.',
    ].join('\n'),
    sources: [
      { title: 'Cloudflare 1.1.1.1 Learning Center', url: 'https://developers.cloudflare.com/1.1.1.1/' },
      { title: 'Google Public DNS Docs', url: 'https://developers.google.com/speed/public-dns' },
    ],
  },
  {
    match: /(webrtc|websocket|http\/3|quic|sse|server[- ]sent events)/i,
    title: 'Modern Browser Networking Protocols',
    answer: [
      'Here is how the core real-time internet browser protocols compare:',
      '',
      '- **WebSockets (`wss://`):** Full-duplex, persistent TCP connection ideal for live chat, trading tickers, multiplayer games, and bi-directional event feeds.',
      '- **WebRTC:** Peer-to-peer encrypted UDP/TCP transport built into browsers for ultra-low-latency audio, video calls, screen sharing, and direct data channels.',
      '- **Server-Sent Events (SSE):** Lightweight one-way HTTP stream from server to browser with automatic reconnection — great for live notifications and AI streaming responses.',
      '- **HTTP/3 (QUIC):** Runs over UDP instead of TCP, eliminating head-of-line blocking, enabling faster TLS handshakes (0-RTT), and keeping connections alive when switching Wi-Fi ↔ 5G.',
    ].join('\n'),
    sources: [
      { title: 'MDN — WebSockets API', url: 'https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API' },
      { title: 'MDN — WebRTC API', url: 'https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API' },
    ],
  },
  {
    match: /(pwa|progressive web app|install.*(app|website|browser))/i,
    title: 'Installing Tej’s Weather App & PWAs',
    answer: [
      'Progressive Web Apps (PWAs) work in any modern browser and can be installed like native apps:',
      '',
      '- **Chrome / Edge (Desktop):** Click the **Install** icon inside the right side of the address bar, or open the menu `⋮ → Cast, save, and share → Install page as app`.',
      '- **Android (Chrome):** Tap the browser menu `⋮ → Add to Home screen` or **Install app**.',
      '- **iPhone / iPad (Safari):** Tap the **Share** button → scroll down → **Add to Home Screen**.',
      '',
      'Once installed, Tej’s Weather App launches fullscreen with its service worker caching key interface files for faster startup and offline resilience.',
    ].join('\n'),
    sources: [
      { title: 'MDN — Progressive Web Apps', url: 'https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps' },
    ],
  },
  {
    match: /(incognito|private browsing|vpn|tracker|cookie banner|privacy)/i,
    title: 'Browser Privacy: Incognito vs. VPN vs. Extensions',
    answer: [
      'Different privacy tools protect different layers of your internet connection:',
      '',
      '- **Incognito / Private Mode:** Stops your *local device* from saving browsing history, cookies, and form data after closing the window. It does **not** hide your IP address from websites, your ISP, or your network admin.',
      '- **VPN (Virtual Private Network):** Encrypts traffic between your device and the VPN server and masks your IP address from destination sites.',
      '- **Content & Tracker Blockers:** Prevent third-party advertising scripts, fingerprinting probes, and known malicious domains inside the browser.',
      '- **HTTPS + Secure DNS (DoH):** Encrypts page contents and domain lookups so local Wi-Fi eavesdroppers cannot read what you browse.',
    ].join('\n'),
    sources: [
      { title: 'EFF — Surveillance Self-Defense', url: 'https://ssd.eff.org/' },
    ],
  },
];

function safeEvalMath(raw) {
  const expr = raw
    .replace(/^(what\s+is|calculate|compute|solve|eval|=)\s*/i, '')
    .replace(/[?=]/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\^/g, '**')
    .trim();
  if (!expr || !/^[\d\s+\-*/().%]+$/.test(expr) || expr.length > 60) return null;
  if (!/\d/.test(expr) || !/[+\-*/%]/.test(expr)) return null;
  try {
    // Strictly validated arithmetic characters only
    const result = Function(`"use strict"; return (${expr});`)();
    if (typeof result === 'number' && Number.isFinite(result)) {
      return { expr, result: Number(result.toPrecision(10)) };
    }
  } catch {
    return null;
  }
  return null;
}

function tryUnitConversion(q) {
  const m = q.match(
    /(-?\d+(?:\.\d+)?)\s*(°?\s*c|celsius|°?\s*f|fahrenheit|k|kelvin|km\/h|kmh|kph|mph|m\/s|knots?|hpa|mb|inhg|mmhg)\s+(?:to|in|into|=)\s+(°?\s*c|celsius|°?\s*f|fahrenheit|k|kelvin|km\/h|kmh|kph|mph|m\/s|knots?|hpa|mb|inhg|mmhg)/i
  );
  if (!m) return null;
  const val = parseFloat(m[1]);
  const norm = (u) => {
    const s = u.toLowerCase().replace(/[°\s]/g, '');
    if (s === 'c' || s === 'celsius') return 'C';
    if (s === 'f' || s === 'fahrenheit') return 'F';
    if (s === 'k' || s === 'kelvin') return 'K';
    if (s === 'km/h' || s === 'kmh' || s === 'kph') return 'km/h';
    if (s === 'mph') return 'mph';
    if (s === 'm/s') return 'm/s';
    if (s.startsWith('knot')) return 'knots';
    if (s === 'hpa' || s === 'mb') return 'hPa';
    if (s === 'inhg') return 'inHg';
    if (s === 'mmhg') return 'mmHg';
    return s;
  };
  const from = norm(m[2]);
  const to = norm(m[3]);
  let out = null;

  // Temperature
  if (['C', 'F', 'K'].includes(from) && ['C', 'F', 'K'].includes(to)) {
    let c = from === 'C' ? val : from === 'F' ? ((val - 32) * 5) / 9 : val - 273.15;
    out = to === 'C' ? c : to === 'F' ? (c * 9) / 5 + 32 : c + 273.15;
  }
  // Wind speed
  const windFactor = { 'km/h': 1, mph: 1.609344, 'm/s': 3.6, knots: 1.852 };
  if (windFactor[from] && windFactor[to]) {
    const kmh = val * windFactor[from];
    out = kmh / windFactor[to];
  }
  // Pressure
  const pFactor = { hPa: 1, inHg: 33.8638866667, mmHg: 1.33322387415 };
  if (pFactor[from] && pFactor[to]) {
    const hpa = val * pFactor[from];
    out = hpa / pFactor[to];
  }
  if (out == null) return null;
  return `**${val} ${from}** equals **${Number(out.toFixed(2))} ${to}**.`;
}

function buildWeatherAdvisory(query, ctx) {
  if (!ctx?.current || !ctx?.location) return null;
  const c = ctx.current;
  const aq = ctx.airQuality || {};
  const loc = ctx.location;
  const q = query.toLowerCase();

  const tempC = c.temp != null ? `${Math.round(c.temp)}°C` : 'N/A';
  const feelsC = c.apparentTemp != null ? `${Math.round(c.apparentTemp)}°C` : 'N/A';
  const aqiText = aq.usAqi != null ? `${aq.usAqi} (${aq.label || getAqiLabel(aq.usAqi)})` : 'unavailable';
  const uvLabel = getUvLabel(c.uvIndex);

  const lines = [];
  if (/(air|aqi|pollut|pm2|pm10|breath|run|jog|exercise|mask|outdoor)/i.test(q)) {
    const aqi = aq.usAqi ?? 0;
    const advice =
      aqi <= 50
        ? 'Air quality is **Good** — ideal for outdoor workouts, running, and open windows.'
        : aqi <= 100
        ? 'Air quality is **Moderate** — fine for most people; unusually sensitive individuals should pace prolonged outdoor exertion.'
        : aqi <= 150
        ? 'Air quality is **Unhealthy for Sensitive Groups** — consider moving intense cardio indoors or reducing outdoor exposure.'
        : 'Air quality is **Unhealthy** — minimize prolonged outdoor exertion, keep windows closed, and consider a well-fitted N95/KN95 mask outside.';
    lines.push(`### Air Quality & Outdoor Readiness — ${loc.name}`);
    lines.push('');
    lines.push(advice);
    lines.push('');
    lines.push(`- **US AQI:** ${aqiText}`);
    if (aq.pm25 != null) lines.push(`- **PM2.5:** ${aq.pm25} µg/m³  ·  **PM10:** ${aq.pm10 ?? '—'} µg/m³`);
    if (aq.ozone != null) lines.push(`- **Ozone (O₃):** ${aq.ozone} µg/m³  ·  **NO₂:** ${aq.no2 ?? '—'} µg/m³`);
    lines.push(`- **Humidity:** ${c.humidity}%  ·  **UV Index:** ${c.uvIndex} (${uvLabel})  ·  **Wind:** ${Math.round(c.windSpeed || 0)} km/h`);
    return lines.join('\n');
  }

  if (/(wear|cloth|outfit|umbrella|rain|jacket|pack|dress)/i.test(q)) {
    const t = c.temp ?? 22;
    const rainRisk = c.precipProb ?? 0;
    const layers =
      t >= 30
        ? 'Lightweight breathable cotton or linen, sunglasses, and SPF 30+ sunscreen.'
        : t >= 22
        ? 'Light T-shirt or breathable shirt; carry a thin layer if staying out past sunset.'
        : t >= 15
        ? 'Light jacket, overshirt, or hoodie paired with comfortable pants.'
        : t >= 8
        ? 'Layered sweater or insulated jacket; wind-resistant outer shell recommended.'
        : 'Warm coat, thermal base layer, scarf, and insulated footwear.';
    const rainNote =
      rainRisk >= 45 || (c.precipitation || 0) > 0
        ? `Bring an **umbrella or waterproof shell** — precipitation probability is **${rainRisk}%**.`
        : `Rain looks unlikely right now (**${rainRisk}%** probability).`;
    lines.push(`### What to Wear in ${loc.name}`);
    lines.push('');
    lines.push(`- **Conditions:** ${c.condition} · ${tempC} (feels like ${feelsC})`);
    lines.push(`- **Suggested Outfit:** ${layers}`);
    lines.push(`- **Rain Check:** ${rainNote}`);
    lines.push(`- **Humidity & Wind:** ${c.humidity}% RH · ${Math.round(c.windSpeed || 0)} km/h winds (gusts ${Math.round(c.windGusts || 0)} km/h)`);
    return lines.join('\n');
  }

  if (/(humidity|dew|muggy|dry|comfort|pressure|barometer|uv|sun|wind|storm|cape|forecast|today|weather|temperature)/i.test(q)) {
    const dp = c.dewPoint != null ? `${Math.round(c.dewPoint)}°C` : '—';
    const comfort =
      c.dewPoint == null
        ? 'Moderate'
        : c.dewPoint < 10
        ? 'Crisp & dry'
        : c.dewPoint < 16
        ? 'Very comfortable'
        : c.dewPoint < 20
        ? 'Slightly humid'
        : c.dewPoint < 24
        ? 'Muggy'
        : 'Oppressive humidity';
    lines.push(`### Live Atmospheric Report — ${loc.name}${loc.country ? `, ${loc.country}` : ''}`);
    lines.push('');
    lines.push(`Currently **${c.condition}** at **${tempC}** (feels like **${feelsC}**).`);
    lines.push('');
    lines.push(`- **Humidity & Comfort:** ${c.humidity}% RH · Dew point ${dp} (*${comfort}*)`);
    lines.push(`- **Air Quality:** US AQI ${aqiText}${aq.pm25 != null ? ` · PM2.5 ${aq.pm25} µg/m³` : ''}`);
    lines.push(`- **Wind:** ${Math.round(c.windSpeed || 0)} km/h (gusts ${Math.round(c.windGusts || 0)} km/h)`);
    lines.push(`- **Barometric Pressure:** ${Math.round(c.pressure || 1013)} hPa (*${c.pressureTrend || 'Steady'}*)`);
    lines.push(`- **UV & Solar Flux:** UV ${c.uvIndex} (${uvLabel}) · ${Math.round(c.solarRadiation || 0)} W/m²`);
    lines.push(`- **Cloud Cover:** ${c.cloudCover}% · Rain Chance: ${c.precipProb ?? 0}%`);
    return lines.join('\n');
  }
  return null;
}

function extractCityWeatherQuery(q) {
  const m = q.match(
    /(?:weather|temperature|temp|forecast|humidity|air quality|aqi|rain|wind|climate)\s+(?:in|at|for|of)\s+([a-zA-Z][a-zA-Z\s,.-]{1,40}?)(?:\s+(?:right now|now|today|tonight|currently|tomorrow|please)|\?|$)/i
  );
  if (!m) return null;
  const candidate = m[1].trim().replace(/[?.!,]+$/, '');
  if (/^(my location|here|this city|today|the world|india|europe|general)$/i.test(candidate)) {
    return null;
  }
  return candidate;
}

async function searchWebKnowledge(query) {
  const sources = [];
  const cleanQ = query
    .replace(/^(what is|what are|who is|who was|tell me about|explain|define|search for|look up|how does|why is|info on|information about)\s+/i, '')
    .replace(/[?]+$/, '')
    .trim();

  const [ddgRes, wikiSearchRes] = await Promise.allSettled([
    fetchJson(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQ || query)}&format=json&no_html=1&skip_disambig=1`,
      {},
      6500
    ),
    fetchJson(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        cleanQ || query
      )}&srlimit=3&utf8=1&format=json`,
      {},
      6500
    ),
  ]);

  let snippet = '';
  let heading = '';

  if (ddgRes.status === 'fulfilled' && ddgRes.value) {
    const d = ddgRes.value;
    if (d.AbstractText) {
      snippet = d.AbstractText;
      heading = d.Heading || cleanQ;
      if (d.AbstractURL) {
        sources.push({
          title: d.AbstractSource ? `${d.Heading || cleanQ} — ${d.AbstractSource}` : d.Heading || cleanQ,
          url: d.AbstractURL,
        });
      }
    } else if (d.Answer && typeof d.Answer === 'string') {
      snippet = d.Answer;
      heading = 'Instant Answer';
    }
    if (Array.isArray(d.RelatedTopics)) {
      for (const rt of d.RelatedTopics.slice(0, 3)) {
        if (rt.FirstURL && rt.Text && sources.length < 4) {
          sources.push({
            title: rt.Text.split(' - ')[0].slice(0, 72),
            url: rt.FirstURL,
          });
        }
      }
    }
  }

  let wikiSummary = null;
  if (wikiSearchRes.status === 'fulfilled' && wikiSearchRes.value?.query?.search?.length) {
    const hits = wikiSearchRes.value.query.search;
    const topTitle = hits[0].title;
    try {
      const sum = await fetchJson(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle.replace(/ /g, '_'))}`,
        {},
        6000
      );
      if (sum?.extract) {
        wikiSummary = sum;
        const pageUrl = sum.content_urls?.desktop?.page;
        if (pageUrl && !sources.some((s) => s.url === pageUrl)) {
          sources.unshift({ title: `${sum.title} — Wikipedia`, url: pageUrl });
        }
      }
    } catch {
      // Fallback to search snippet
    }
    for (const h of hits.slice(1, 3)) {
      const u = `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}`;
      if (!sources.some((s) => s.url === u) && sources.length < 5) {
        sources.push({ title: `${h.title} — Wikipedia`, url: u });
      }
    }
  }

  return {
    heading: wikiSummary?.title || heading || cleanQ,
    abstract: snippet,
    wikiExtract: wikiSummary?.extract || '',
    wikiDesc: wikiSummary?.description || '',
    sources: sources.slice(0, 5),
  };
}

async function callGeminiIfConfigured(query, weatherContext, history = []) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const locSummary = weatherContext?.location
    ? `Active location in Tej's Weather App: ${weatherContext.location.name}, ${weatherContext.location.country || ''} (${weatherContext.location.latitude}, ${weatherContext.location.longitude}). Live temp: ${weatherContext.current?.temp}°C (feels like ${weatherContext.current?.apparentTemp}°C), Condition: ${weatherContext.current?.condition}, Humidity: ${weatherContext.current?.humidity}%, Dew point: ${weatherContext.current?.dewPoint}°C, US AQI: ${weatherContext.airQuality?.usAqi} (${weatherContext.airQuality?.label}), PM2.5: ${weatherContext.airQuality?.pm25}, Wind: ${weatherContext.current?.windSpeed} km/h, UV: ${weatherContext.current?.uvIndex}, Pressure: ${weatherContext.current?.pressure} hPa (${weatherContext.current?.pressureTrend}).`
    : 'No active location loaded yet.';

  const systemText =
    `You are Tej AI, the intelligent assistant built into Tej's Weather App. ` +
    `You answer questions about live weather, air quality, atmospheric science, internet browsers, web technologies, cloud/internet services, and general knowledge clearly and concisely using clean markdown. ` +
    `Use live search grounding when helpful. Always cite concrete numbers when discussing weather. ${locSummary}`;

  const contents = [];
  for (const m of history.slice(-6)) {
    if (!m?.text) continue;
    contents.push({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.text).slice(0, 1500) }],
    });
  }
  contents.push({ role: 'user', parts: [{ text: query }] });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;
  const data = await fetchJson(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemText }] },
        contents,
        tools: [{ google_search: {} }],
      }),
    },
    14000
  );

  const candidate = data?.candidates?.[0];
  const answer = candidate?.content?.parts?.map((p) => p.text || '').join('\n').trim();
  if (!answer) return null;

  const chunks = candidate?.groundingMetadata?.groundingChunks || [];
  const sources = [];
  for (const ch of chunks) {
    if (ch.web?.uri && sources.length < 5) {
      sources.push({
        title: ch.web.title || new URL(ch.web.uri).hostname,
        url: ch.web.uri,
      });
    }
  }
  return { answer, sources, toolsUsed: ['Live Web Grounding', 'Weather Telemetry'], engine: 'gemini-live' };
}

async function handleAiQuery({ query, weatherContext = null, history = [] }) {
  // 1. Optional Gemini Live Web Grounding path if key is configured in environment
  try {
    const geminiResult = await callGeminiIfConfigured(query, weatherContext, history);
    if (geminiResult) {
      return {
        ...geminiResult,
        suggestions: buildFollowUps(query, weatherContext),
      };
    }
  } catch {
    // Gracefully fall through to built-in multi-source live web agent
  }

  const toolsUsed = [];
  const sources = [];
  const sections = [];
  let matchedCuratedGuide = false;

  // 2. Unit conversion or math
  const conversion = tryUnitConversion(query);
  if (conversion) {
    toolsUsed.push('Unit Converter');
    sections.push(`### Unit Conversion\n\n${conversion}`);
  } else {
    const math = safeEvalMath(query);
    if (math) {
      toolsUsed.push('Calculator');
      sections.push(`### Calculation\n\n\`${math.expr}\` = **${math.result}**`);
    }
  }

  // 3. Cross-city live weather lookup inside chat
  const otherCity = extractCityWeatherQuery(query);
  if (otherCity) {
    try {
      const geoData = await fetchJson(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(otherCity)}&count=1&language=en&format=json`,
        {},
        5000
      );
      const hit = geoData?.results?.[0];
      if (hit) {
        const bundle = await fetchWeatherBundle(hit.latitude, hit.longitude, {
          name: hit.name,
          admin1: hit.admin1,
          country: hit.country,
        });
        toolsUsed.push('Live City Weather');
        sections.push(
          [
            `### Live Weather — ${hit.name}${hit.country ? `, ${hit.country}` : ''}`,
            '',
            `Currently **${bundle.current.condition}** at **${Math.round(bundle.current.temp)}°C** (feels like **${Math.round(bundle.current.apparentTemp)}°C**).`,
            '',
            `- **Humidity:** ${bundle.current.humidity}% RH  ·  **Dew Point:** ${bundle.current.dewPoint != null ? Math.round(bundle.current.dewPoint) : '—'}°C`,
            `- **Air Quality:** US AQI ${bundle.airQuality.usAqi ?? '—'} (${bundle.airQuality.label}) · PM2.5 ${bundle.airQuality.pm25 ?? '—'} µg/m³`,
            `- **Wind:** ${Math.round(bundle.current.windSpeed)} km/h (gusts ${Math.round(bundle.current.windGusts)} km/h)`,
            `- **Pressure:** ${Math.round(bundle.current.pressure)} hPa (*${bundle.current.pressureTrend}*) · UV ${bundle.current.uvIndex}`,
          ].join('\n')
        );
        sources.push({ title: 'Open-Meteo Live Forecast', url: 'https://open-meteo.com/' });
      }
    } catch {
      // ignore if lookup fails
    }
  }

  // 4. Current location weather advisory (if query isn't exclusively about another city)
  if (!otherCity && sections.length === 0) {
    const localWx = buildWeatherAdvisory(query, weatherContext);
    if (localWx) {
      toolsUsed.push('Weather Telemetry');
      sections.push(localWx);
      sources.push({ title: 'Open-Meteo Weather & Air Quality', url: 'https://open-meteo.com/' });
    }
  }

  // 5. Curated browser & internet services guides
  for (const guide of CURATED_WEB_GUIDES) {
    if (guide.match.test(query)) {
      matchedCuratedGuide = true;
      toolsUsed.push('Browser & Web Guide');
      sections.push(`### ${guide.title}\n\n${guide.answer}`);
      for (const s of guide.sources) {
        if (!sources.some((x) => x.url === s.url)) sources.push(s);
      }
      break;
    }
  }

  // 6. Live Internet Knowledge Search (DuckDuckGo Instant Answer + Wikipedia)
  if (!matchedCuratedGuide && (sections.length === 0 || /(who|what is|what are|explain|history|compare|search|define|tell me)/i.test(query))) {
    try {
      const web = await searchWebKnowledge(query);
      if (web.wikiExtract || web.abstract) {
        toolsUsed.push('Live Web Search');
        const primary = web.wikiExtract || web.abstract;
        const secondary =
          web.abstract && web.wikiExtract && web.abstract !== web.wikiExtract && web.abstract.length > 40
            ? `\n\n> ${web.abstract}`
            : '';
        const subtitle = web.wikiDesc ? `*${web.wikiDesc}*\n\n` : '';
        sections.push(`### ${web.heading}\n\n${subtitle}${primary}${secondary}`);
        for (const s of web.sources) {
          if (!sources.some((x) => x.url === s.url) && sources.length < 5) {
            sources.push(s);
          }
        }
      }
    } catch {
      // ignore
    }
  }

  // 7. Polite capability response if nothing matched
  if (sections.length === 0) {
    toolsUsed.push('Tej AI Guide');
    const searchUrl = `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;
    sections.push(
      [
        `I searched live knowledge sources for **"${query}"** and did not receive a concise direct summary.`,
        '',
        'You can open live web results directly below, or try asking:',
        '- *"What\'s the weather and air quality in Tokyo right now?"*',
        '- *"How do I clear cache and cookies in Chrome?"*',
        '- *"Compare Cloudflare 1.1.1.1 vs Google 8.8.8.8 DNS"*',
        '- *"Is today\'s air quality safe for an outdoor run?"*',
        '- *"Convert 75 F to C"*',
      ].join('\n')
    );
    sources.push({ title: `Search the web for "${query}"`, url: searchUrl });
  }

  return {
    answer: sections.join('\n\n---\n\n'),
    sources: sources.slice(0, 5),
    toolsUsed: [...new Set(toolsUsed)],
    engine: 'live-web-agent',
    suggestions: buildFollowUps(query, weatherContext),
  };
}

app.post('/api/ai', async (req, res) => {
  const query = String(req.body?.query || '').trim();
  if (!query) {
    return res.status(400).json({ error: 'Please enter a question for Tej AI.' });
  }
  const weatherContext = req.body?.weatherContext || null;
  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  const payload = await handleAiQuery({ query, weatherContext, history });
  res.json(payload);
});

app.get('/api/ai', async (req, res) => {
  const query = String(req.query.q || '').trim();
  if (!query) {
    return res.status(400).json({ error: 'Please enter a question for Tej AI.' });
  }
  let weatherContext = null;
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    try {
      weatherContext = await fetchWeatherBundle(lat, lon, {
        name: req.query.city ? String(req.query.city).slice(0, 80) : undefined,
      });
    } catch {
      weatherContext = null;
    }
  }
  const payload = await handleAiQuery({ query, weatherContext, history: [] });
  res.json(payload);
});

function buildFollowUps(query, ctx) {
  const city = ctx?.location?.name || 'Bengaluru';
  if (/air|aqi|pollut|run/i.test(query)) {
    return [
      `What should I wear in ${city} today?`,
      `Show humidity and UV details for ${city}`,
      'Compare Cloudflare 1.1.1.1 vs Google 8.8.8.8',
    ];
  }
  if (/chrome|browser|cache|dns|webrtc|vpn|pwa/i.test(query)) {
    return [
      'How does HTTP/3 QUIC work?',
      'Incognito mode vs VPN privacy',
      `What's the weather in ${city} right now?`,
    ];
  }
  return [
    `Is today's air quality in ${city} safe for running?`,
    'What is the weather in Tokyo right now?',
    'How do I clear cache & cookies in Chrome?',
  ];
}

// Serve built Vite SPA
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('Tej\'s Weather App server is running. Build frontend with `npm run build` or run `npm run dev`.');
  });
}

app.listen(PORT, HOST, () => {
  console.log(`Tej's Weather App listening at http://localhost:${PORT}`);
});
