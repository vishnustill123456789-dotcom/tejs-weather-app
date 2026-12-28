export const DEFAULT_LOCATIONS = [
  { name: 'Bengaluru', admin1: 'Karnataka', country: 'India', latitude: 12.9716, longitude: 77.5946 },
  { name: 'New Delhi', admin1: 'Delhi', country: 'India', latitude: 28.6139, longitude: 77.209 },
  { name: 'Mumbai', admin1: 'Maharashtra', country: 'India', latitude: 19.076, longitude: 72.8777 },
  { name: 'Tokyo', admin1: 'Tokyo', country: 'Japan', latitude: 35.6762, longitude: 139.6503 },
  { name: 'London', admin1: 'England', country: 'United Kingdom', latitude: 51.5072, longitude: -0.1276 },
  { name: 'New York', admin1: 'New York', country: 'United States', latitude: 40.7128, longitude: -74.006 },
];

export const WEATHER_SCENES = [
  { id: 'auto', label: 'Live Sync' },
  { id: 'sunny', label: 'Clear Sun' },
  { id: 'partly-cloudy', label: 'Partly Cloudy' },
  { id: 'overcast', label: 'Overcast' },
  { id: 'rain', label: 'Rain' },
  { id: 'thunderstorm', label: 'Storm' },
  { id: 'snow', label: 'Snow' },
  { id: 'windy', label: 'Wind' },
  { id: 'fog', label: 'Mist / Fog' },
  { id: 'night', label: 'Night Sky' },
  { id: 'globe', label: '3D Globe' },
];

export function resolveWeatherScene(code = 0, isDay = 1, windSpeed = 0) {
  if ([95, 96, 99].includes(code)) return 'thunderstorm';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  if ([45, 48].includes(code)) return 'fog';
  if (windSpeed >= 32 && code <= 3) return 'windy';
  if (!isDay && code <= 2) return 'night';
  if (code === 3) return 'overcast';
  if (code === 2) return 'partly-cloudy';
  return isDay ? 'sunny' : 'night';
}

export function getWeatherLabel(code = 0) {
  const map = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    56: 'Freezing drizzle',
    57: 'Heavy freezing drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    66: 'Freezing rain',
    67: 'Heavy freezing rain',
    71: 'Slight snow',
    73: 'Moderate snow',
    75: 'Heavy snow',
    77: 'Snow grains',
    80: 'Rain showers',
    81: 'Heavy showers',
    82: 'Violent showers',
    85: 'Snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorm',
    96: 'Storm & hail',
    99: 'Severe storm',
  };
  return map[code] || 'Variable';
}

export function getWeatherShortKind(code = 0, isDay = 1) {
  if ([95, 96, 99].includes(code)) return 'storm';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  if ([45, 48].includes(code)) return 'fog';
  if (code === 3) return 'cloud';
  if (code === 2) return isDay ? 'partly' : 'cloud-night';
  return isDay ? 'sun' : 'moon';
}

export function formatTemp(c, unit = 'C') {
  if (c == null || Number.isNaN(Number(c))) return '—';
  const val = unit === 'F' ? (Number(c) * 9) / 5 + 32 : Number(c);
  return `${Math.round(val)}°`;
}

export function formatTempValue(c, unit = 'C') {
  if (c == null || Number.isNaN(Number(c))) return null;
  return unit === 'F' ? (Number(c) * 9) / 5 + 32 : Number(c);
}

export function formatWind(kmh, unit = 'C') {
  if (kmh == null || Number.isNaN(Number(kmh))) return '—';
  if (unit === 'F') return `${Math.round(Number(kmh) * 0.621371)} mph`;
  return `${Math.round(Number(kmh))} km/h`;
}

export function formatPressure(hpa, unit = 'C') {
  if (hpa == null || Number.isNaN(Number(hpa))) return '—';
  if (unit === 'F') return `${(Number(hpa) * 0.02953).toFixed(2)} inHg`;
  return `${Math.round(Number(hpa))} hPa`;
}

export function formatVisibility(meters, unit = 'C') {
  if (meters == null || Number.isNaN(Number(meters))) return '—';
  const km = Number(meters) / 1000;
  if (unit === 'F') return `${(km * 0.621371).toFixed(1)} mi`;
  return km >= 10 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}

export function getCompassDir(deg = 0) {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

export function getBeaufortLabel(kmh = 0) {
  if (kmh < 1) return { scale: 0, label: 'Calm' };
  if (kmh < 6) return { scale: 1, label: 'Light air' };
  if (kmh < 12) return { scale: 2, label: 'Light breeze' };
  if (kmh < 20) return { scale: 3, label: 'Gentle breeze' };
  if (kmh < 29) return { scale: 4, label: 'Moderate breeze' };
  if (kmh < 39) return { scale: 5, label: 'Fresh breeze' };
  if (kmh < 50) return { scale: 6, label: 'Strong breeze' };
  if (kmh < 62) return { scale: 7, label: 'Near gale' };
  return { scale: 8, label: 'Gale force' };
}

export function getAqiMeta(aqi) {
  if (aqi == null) return { label: 'N/A', color: '#8c96a6', advice: 'Air quality stream pending.' };
  if (aqi <= 50) return { label: 'Good', color: '#2b9c71', advice: 'Clean air — ideal for outdoor activity and ventilation.' };
  if (aqi <= 100) return { label: 'Moderate', color: '#c88d22', advice: 'Acceptable air quality; sensitive groups should pace exertion.' };
  if (aqi <= 150) return { label: 'Sensitive', color: '#d46b2b', advice: 'Limit prolonged outdoor exertion if you have respiratory sensitivity.' };
  if (aqi <= 200) return { label: 'Unhealthy', color: '#c64642', advice: 'Reduce outdoor exercise and consider indoor air filtration.' };
  if (aqi <= 300) return { label: 'Very Unhealthy', color: '#9c3a54', advice: 'Avoid outdoor exertion and keep windows sealed.' };
  return { label: 'Hazardous', color: '#7a2538', advice: 'Stay indoors with purified air when possible.' };
}

export function getHumidityComfort(humidity, dewPoint) {
  if (dewPoint != null) {
    if (dewPoint < 10) return { label: 'Crisp & Dry', detail: 'Low moisture load; hydrating air.' };
    if (dewPoint < 16) return { label: 'Optimal', detail: 'Balanced, comfortable breathing air.' };
    if (dewPoint < 20) return { label: 'Mildly Humid', detail: 'Noticeable moisture during warm hours.' };
    if (dewPoint < 24) return { label: 'Muggy', detail: 'Elevated moisture slows evaporative cooling.' };
    return { label: 'Oppressive', detail: 'Heavy moisture — pace outdoor activity.' };
  }
  if (humidity < 30) return { label: 'Dry', detail: 'Low relative humidity.' };
  if (humidity <= 60) return { label: 'Balanced', detail: 'Comfortable ambient humidity.' };
  if (humidity <= 78) return { label: 'Humid', detail: 'Moderately damp air.' };
  return { label: 'Very Humid', detail: 'High atmospheric saturation.' };
}

export function getUvMeta(uv = 0) {
  if (uv < 3) return { label: 'Low', color: '#2b9c71', tip: 'Minimal protection required.' };
  if (uv < 6) return { label: 'Moderate', color: '#c88d22', tip: 'Sunglasses and SPF 30 recommended midday.' };
  if (uv < 8) return { label: 'High', color: '#d46b2b', tip: 'Seek shade between 11:00 and 15:00.' };
  if (uv < 11) return { label: 'Very High', color: '#c64642', tip: 'Extra UV protection and hat advised.' };
  return { label: 'Extreme', color: '#9c3a54', tip: 'Avoid direct sun exposure if possible.' };
}

export function formatHourLabel(isoStr, isFirst = false) {
  if (isFirst) return 'Now';
  if (!isoStr) return '';
  const hh = Number(isoStr.slice(11, 13));
  const suffix = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 || 12;
  return `${h12} ${suffix}`;
}

export function formatClockTime(isoStr) {
  if (!isoStr || isoStr.length < 16) return '—';
  const hh = Number(isoStr.slice(11, 13));
  const mm = isoStr.slice(14, 16);
  const suffix = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 || 12;
  return `${h12}:${mm} ${suffix}`;
}

export function formatDayLabel(dateStr, idx) {
  if (idx === 0) return 'Today';
  if (idx === 1) return 'Tomorrow';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

export function formatLocalDateTime(timezone) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timezone || undefined,
    }).format(new Date());
  } catch {
    return new Date().toLocaleString();
  }
}
