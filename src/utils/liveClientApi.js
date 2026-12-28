// Browser-direct live API client for GitHub Pages / static hosting.
// Uses CORS-enabled public endpoints (Open-Meteo Weather, Air Quality, Geocoding,
// and Wikipedia Search/Summary with origin=*) so Tej's Weather App works 100% live
// both with server.js and when hosted statically on GitHub Pages.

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

function isStaticHost() {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname || '';
  return h.endsWith('github.io') || h.endsWith('pages.dev') || h.endsWith('netlify.app');
}

async function fetchJsonWithTimeout(url, timeoutMs = 8500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function parsePhotonFeature(feat) {
  const p = feat?.properties || {};
  const [lon, lat] = feat?.geometry?.coordinates || [];
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const primaryName = p.locality || p.city || p.town || p.village || p.name || p.district || p.county;
  const area = p.district && p.district !== primaryName ? p.district : p.county && p.county !== primaryName ? p.county : '';
  const state = p.state || '';
  const country = p.country || '';
  const admin1 = [p.city && p.city !== primaryName ? p.city : '', area, state]
    .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
    .slice(0, 2)
    .join(', ');
  const parts = [p.name && p.name !== primaryName ? p.name : '', p.street, p.locality, p.city, p.district, p.state, p.postcode, p.country]
    .filter((v, idx, arr) => v && arr.indexOf(v) === idx);
  return {
    id: `ph-${p.osm_id || `${lat.toFixed(4)},${lon.toFixed(4)}`}`,
    name: primaryName || `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
    admin1,
    country,
    postcode: p.postcode || '',
    formattedAddress: parts.join(', '),
    latitude: lat,
    longitude: lon,
    timezone: 'auto',
    elevation: null,
  };
}

export async function reverseGeocodeDirect(lat, lon) {
  try {
    const data = await fetchJsonWithTimeout(
      `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&limit=1`,
      7000
    );
    const feat = data?.features?.[0];
    if (feat) {
      const parsed = parsePhotonFeature(feat);
      if (parsed) return { ...parsed, latitude: Number(lat), longitude: Number(lon), provider: 'photon' };
    }
  } catch {
    // ignore
  }
  return null;
}

export async function geocodeDirect(q) {
  const [omRes, phRes] = await Promise.allSettled([
    fetchJsonWithTimeout(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        q
      )}&count=6&language=en&format=json`
    ),
    fetchJsonWithTimeout(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=en`,
      7000
    ),
  ]);

  const results = [];
  const pushUnique = (item) => {
    if (!item) return;
    const dup = results.some(
      (r) => Math.abs(r.latitude - item.latitude) < 0.03 && Math.abs(r.longitude - item.longitude) < 0.03
    );
    if (!dup) results.push(item);
  };

  // Prefer Photon matches first when query looks like a specific street/area/village
  if (phRes.status === 'fulfilled' && Array.isArray(phRes.value?.features)) {
    for (const f of phRes.value.features) pushUnique(parsePhotonFeature(f));
  }
  if (omRes.status === 'fulfilled' && Array.isArray(omRes.value?.results)) {
    for (const r of omRes.value.results) {
      pushUnique({
        id: `om-${r.id || `${r.latitude},${r.longitude}`}`,
        name: r.name,
        country: r.country || '',
        countryCode: r.country_code || '',
        admin1: r.admin1 || '',
        latitude: r.latitude,
        longitude: r.longitude,
        timezone: r.timezone || 'auto',
        elevation: r.elevation ?? null,
        population: r.population ?? null,
      });
    }
  }

  return { results: results.slice(0, 8) };
}

export async function fetchWeatherDirect(lat, lon, meta = {}) {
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
    fetchJsonWithTimeout(weatherUrl, 9000),
    fetchJsonWithTimeout(aqUrl, 9000),
  ]);

  if (wxRes.status !== 'fulfilled') {
    throw new Error(wxRes.reason?.message || 'Weather feed unavailable');
  }
  const wx = wxRes.value;
  const aq = aqRes.status === 'fulfilled' ? aqRes.value : null;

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

  return {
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
}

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

  if (['C', 'F', 'K'].includes(from) && ['C', 'F', 'K'].includes(to)) {
    const c = from === 'C' ? val : from === 'F' ? ((val - 32) * 5) / 9 : val - 273.15;
    out = to === 'C' ? c : to === 'F' ? (c * 9) / 5 + 32 : c + 273.15;
  }
  const windFactor = { 'km/h': 1, mph: 1.609344, 'm/s': 3.6, knots: 1.852 };
  if (windFactor[from] && windFactor[to]) {
    out = (val * windFactor[from]) / windFactor[to];
  }
  const pFactor = { hPa: 1, inHg: 33.8638866667, mmHg: 1.33322387415 };
  if (pFactor[from] && pFactor[to]) {
    out = (val * pFactor[from]) / pFactor[to];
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
    return [
      `### Air Quality & Outdoor Readiness — ${loc.name}`,
      '',
      advice,
      '',
      `- **US AQI:** ${aqiText}`,
      aq.pm25 != null ? `- **PM2.5:** ${aq.pm25} µg/m³ · **PM10:** ${aq.pm10 ?? '—'} µg/m³` : '',
      aq.ozone != null ? `- **Ozone (O₃):** ${aq.ozone} µg/m³ · **NO₂:** ${aq.no2 ?? '—'} µg/m³` : '',
      `- **Humidity:** ${c.humidity}% · **UV Index:** ${c.uvIndex} (${uvLabel}) · **Wind:** ${Math.round(c.windSpeed || 0)} km/h`,
    ]
      .filter(Boolean)
      .join('\n');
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
    return [
      `### What to Wear in ${loc.name}`,
      '',
      `- **Conditions:** ${c.condition} · ${tempC} (feels like ${feelsC})`,
      `- **Suggested Outfit:** ${layers}`,
      `- **Rain Check:** ${rainNote}`,
      `- **Humidity & Wind:** ${c.humidity}% RH · ${Math.round(c.windSpeed || 0)} km/h winds`,
    ].join('\n');
  }

  if (/(humidity|dew|muggy|dry|comfort|pressure|barometer|uv|sun|wind|storm|cape|forecast|today|weather|temperature)/i.test(q)) {
    const dp = c.dewPoint != null ? `${Math.round(c.dewPoint)}°C` : '—';
    return [
      `### Live Atmospheric Report — ${loc.name}${loc.country ? `, ${loc.country}` : ''}`,
      '',
      `Currently **${c.condition}** at **${tempC}** (feels like **${feelsC}**).`,
      '',
      `- **Humidity & Dew Point:** ${c.humidity}% RH · Dew point ${dp}`,
      `- **Air Quality:** US AQI ${aqiText}`,
      `- **Wind:** ${Math.round(c.windSpeed || 0)} km/h (gusts ${Math.round(c.windGusts || 0)} km/h)`,
      `- **Pressure:** ${Math.round(c.pressure || 1013)} hPa (*${c.pressureTrend || 'Steady'}*)`,
      `- **UV & Solar Flux:** UV ${c.uvIndex} (${uvLabel}) · ${Math.round(c.solarRadiation || 0)} W/m²`,
    ].join('\n');
  }
  return null;
}

function extractCityWeatherQuery(q) {
  const m = q.match(
    /(?:weather|temperature|temp|forecast|humidity|air quality|aqi|rain|wind|climate)\s+(?:in|at|for|of)\s+([a-zA-Z][a-zA-Z\s,.-]{1,40}?)(?:\s+(?:right now|now|today|tonight|currently|tomorrow|please)|\?|$)/i
  );
  if (!m) return null;
  const candidate = m[1].trim().replace(/[?.!,]+$/, '');
  if (/^(my location|here|this city|today|the world|india|europe|general)$/i.test(candidate)) return null;
  return candidate;
}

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

export async function askAiDirect(query, weatherContext = null) {
  const toolsUsed = [];
  const sources = [];
  const sections = [];
  let matchedCuratedGuide = false;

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

  const otherCity = extractCityWeatherQuery(query);
  if (otherCity) {
    try {
      const geo = await geocodeDirect(otherCity);
      const hit = geo?.results?.[0];
      if (hit) {
        const bundle = await fetchWeatherDirect(hit.latitude, hit.longitude, {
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
            `- **Humidity:** ${bundle.current.humidity}% RH · **Dew Point:** ${bundle.current.dewPoint != null ? Math.round(bundle.current.dewPoint) : '—'}°C`,
            `- **Air Quality:** US AQI ${bundle.airQuality.usAqi ?? '—'} (${bundle.airQuality.label}) · PM2.5 ${bundle.airQuality.pm25 ?? '—'} µg/m³`,
            `- **Wind:** ${Math.round(bundle.current.windSpeed)} km/h (gusts ${Math.round(bundle.current.windGusts)} km/h)`,
            `- **Pressure:** ${Math.round(bundle.current.pressure)} hPa (*${bundle.current.pressureTrend}*) · UV ${bundle.current.uvIndex}`,
          ].join('\n')
        );
        sources.push({ title: 'Open-Meteo Live Forecast', url: 'https://open-meteo.com/' });
      }
    } catch {
      // ignore
    }
  }

  if (!otherCity && sections.length === 0) {
    const localWx = buildWeatherAdvisory(query, weatherContext);
    if (localWx) {
      toolsUsed.push('Weather Telemetry');
      sections.push(localWx);
      sources.push({ title: 'Open-Meteo Weather & Air Quality', url: 'https://open-meteo.com/' });
    }
  }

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

  if (!matchedCuratedGuide && (sections.length === 0 || /(who|what is|what are|explain|history|compare|search|define|tell me)/i.test(query))) {
    const cleanQ = query
      .replace(/^(what is|what are|who is|who was|tell me about|explain|define|search for|look up|how does|why is|info on|information about)\s+/i, '')
      .replace(/[?]+$/, '')
      .trim();
    try {
      const searchData = await fetchJsonWithTimeout(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          cleanQ || query
        )}&srlimit=3&utf8=1&format=json&origin=*`,
        6500
      );
      const hits = searchData?.query?.search || [];
      if (hits.length > 0) {
        const sum = await fetchJsonWithTimeout(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hits[0].title.replace(/ /g, '_'))}`,
          6000
        );
        if (sum?.extract) {
          toolsUsed.push('Live Web Search');
          const subtitle = sum.description ? `*${sum.description}*\n\n` : '';
          sections.push(`### ${sum.title}\n\n${subtitle}${sum.extract}`);
          const pageUrl = sum.content_urls?.desktop?.page;
          if (pageUrl) sources.unshift({ title: `${sum.title} — Wikipedia`, url: pageUrl });
          for (const h of hits.slice(1, 3)) {
            const u = `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}`;
            if (!sources.some((x) => x.url === u) && sources.length < 5) {
              sources.push({ title: `${h.title} — Wikipedia`, url: u });
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  if (sections.length === 0) {
    toolsUsed.push('Tej AI Guide');
    sections.push(
      [
        `I searched live knowledge sources for **"${query}"** and did not receive a direct summary.`,
        '',
        'You can open live web results directly below, or try asking:',
        '- *"What\'s the weather and air quality in Tokyo right now?"*',
        '- *"How do I clear cache and cookies in Chrome?"*',
        '- *"Compare Cloudflare 1.1.1.1 vs Google 8.8.8.8 DNS"*',
        '- *"Convert 75 F to C"*',
      ].join('\n')
    );
    sources.push({
      title: `Search the web for "${query}"`,
      url: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
    });
  }

  return {
    answer: sections.join('\n\n---\n\n'),
    sources: sources.slice(0, 5),
    toolsUsed: [...new Set(toolsUsed)],
    engine: 'live-browser-agent',
    suggestions: buildFollowUps(query, weatherContext),
  };
}

export async function smartGeocode(q) {
  if (!isStaticHost()) {
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        return await res.json();
      }
    } catch {
      // Fall through to direct Open-Meteo call
    }
  }
  return geocodeDirect(q);
}

export async function smartFetchWeather(loc) {
  if (!isStaticHost()) {
    try {
      const qs = new URLSearchParams({
        lat: String(loc.latitude),
        lon: String(loc.longitude),
        name: loc.name || '',
        country: loc.country || '',
        admin1: loc.admin1 || '',
      });
      const res = await fetch(`/api/weather?${qs.toString()}`);
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        return await res.json();
      }
    } catch {
      // Fall through to direct Open-Meteo call
    }
  }
  return fetchWeatherDirect(loc.latitude, loc.longitude, {
    name: loc.name,
    country: loc.country,
    admin1: loc.admin1,
  });
}

export async function smartAskAi({ query, weatherContext, history }) {
  if (!isStaticHost()) {
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, weatherContext, history }),
      });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        return await res.json();
      }
    } catch {
      // Fall through
    }
    try {
      const qs = new URLSearchParams({ q: query });
      if (weatherContext?.location?.latitude != null && weatherContext?.location?.longitude != null) {
        qs.set('lat', String(weatherContext.location.latitude));
        qs.set('lon', String(weatherContext.location.longitude));
        if (weatherContext.location.name) qs.set('city', weatherContext.location.name);
      }
      const res = await fetch(`/api/ai?${qs.toString()}`);
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        return await res.json();
      }
    } catch {
      // Fall through to direct live browser engine
    }
  }
  return askAiDirect(query, weatherContext);
}

export async function smartReverseGeocode(lat, lon) {
  if (!isStaticHost()) {
    try {
      const res = await fetch(
        `/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`
      );
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        if (data?.name) return data;
      }
    } catch {
      // Fall through to direct CORS reverse geocoder
    }
  }
  return reverseGeocodeDirect(lat, lon);
}
