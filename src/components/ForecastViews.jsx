import React from 'react';
import {
  Sun,
  Moon,
  Cloud,
  CloudSun,
  CloudMoon,
  CloudRain,
  CloudLightning,
  CloudSnow,
  CloudFog,
  Droplets,
  Wind,
} from 'lucide-react';
import {
  formatDayLabel,
  formatHourLabel,
  formatTemp,
  formatTempValue,
  formatWind,
  getWeatherLabel,
  getWeatherShortKind,
} from '../utils/weatherCodes.js';

export function WeatherGlyph({ code, isDay = 1, size = 20 }) {
  const kind = getWeatherShortKind(code, isDay);
  switch (kind) {
    case 'storm':
      return <CloudLightning size={size} />;
    case 'snow':
      return <CloudSnow size={size} />;
    case 'rain':
      return <CloudRain size={size} />;
    case 'fog':
      return <CloudFog size={size} />;
    case 'cloud':
      return <Cloud size={size} />;
    case 'partly':
      return <CloudSun size={size} />;
    case 'cloud-night':
      return <CloudMoon size={size} />;
    case 'moon':
      return <Moon size={size} />;
    default:
      return <Sun size={size} />;
  }
}

export function HourlyForecastCard({ hourly = [], unit }) {
  if (!hourly.length) return null;

  const temps = hourly.map((h) => formatTempValue(h.temp, unit)).filter((v) => v != null);
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  const span = Math.max(1, maxT - minT);

  const svgW = Math.max(680, hourly.length * 46);
  const svgH = 74;
  const points = hourly.map((h, i) => {
    const x = 22 + (i / Math.max(1, hourly.length - 1)) * (svgW - 44);
    const val = formatTempValue(h.temp, unit) ?? minT;
    const y = 58 - ((val - minT) / span) * 40;
    return { x, y, val };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${points[0].x.toFixed(1)},${svgH} ${polyline} ${points[points.length - 1].x.toFixed(1)},${svgH}`;

  return (
    <section className="mono-card hourly-card" aria-label="24-hour forecast timeline">
      <div className="section-header">
        <h2 className="section-title">24-Hour Atmospheric Trajectory</h2>
        <span className="section-caption mono">
          {Math.round(minT)}° – {Math.round(maxT)}°{unit}
        </span>
      </div>

      <div className="hourly-spark-wrap">
        <svg viewBox={`0 0 ${svgW} ${svgH}`} width={svgW} height={svgH} style={{ display: 'block', minWidth: '100%' }}>
          <defs>
            <linearGradient id="tempArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--ink)" stopOpacity="0.0" />
            </linearGradient>
          </defs>
          <polygon points={area} fill="url(#tempArea)" />
          <polyline
            points={polyline}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {points.map((p, i) =>
            i % 2 === 0 ? (
              <circle key={i} cx={p.x} cy={p.y} r="3.2" fill="var(--bg)" stroke="var(--ink)" strokeWidth="2" />
            ) : null
          )}
        </svg>
      </div>

      <div className="hourly-rail">
        {hourly.map((h, i) => (
          <div className={`hour-item ${i === 0 ? 'is-now' : ''}`} key={h.time}>
            <span className="hour-label">{formatHourLabel(h.time, i === 0)}</span>
            <WeatherGlyph code={h.weatherCode} isDay={h.isDay} size={20} />
            <span className="hour-temp mono">{formatTemp(h.temp, unit)}</span>
            <span className="hour-meta mono">
              <Droplets size={11} />
              {h.precipProb ?? 0}%
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function DailyForecastCard({ daily = [], unit }) {
  if (!daily.length) return null;

  const mins = daily.map((d) => formatTempValue(d.tempMin, unit)).filter((v) => v != null);
  const maxs = daily.map((d) => formatTempValue(d.tempMax, unit)).filter((v) => v != null);
  const weekMin = Math.min(...mins);
  const weekMax = Math.max(...maxs);
  const weekSpan = Math.max(1, weekMax - weekMin);

  return (
    <section className="mono-card card-pad" style={{ marginBottom: 22 }} aria-label="7-day forecast">
      <div className="section-header">
        <h2 className="section-title">7-Day Extended Outlook</h2>
        <span className="section-caption">Thermal range &amp; precipitation</span>
      </div>

      <div className="daily-list">
        {daily.map((d, idx) => {
          const lo = formatTempValue(d.tempMin, unit) ?? weekMin;
          const hi = formatTempValue(d.tempMax, unit) ?? weekMax;
          const leftPct = ((lo - weekMin) / weekSpan) * 100;
          const widthPct = Math.max(8, ((hi - lo) / weekSpan) * 100);

          return (
            <div className="daily-row" key={d.date} title={getWeatherLabel(d.weatherCode)}>
              <span className="daily-day">{formatDayLabel(d.date, idx)}</span>
              <span style={{ display: 'grid', placeItems: 'center' }}>
                <WeatherGlyph code={d.weatherCode} isDay={1} size={19} />
              </span>
              <span className="daily-rain mono">
                <Droplets size={12} />
                {d.precipProbMax ?? 0}%
              </span>
              <div className="temp-range-bar">
                <div className="temp-range-fill" style={{ left: `${leftPct}%`, width: `${widthPct}%` }} />
              </div>
              <div className="daily-temps mono">
                <span className="daily-low">{formatTemp(d.tempMin, unit)}</span>
                <span className="daily-high">{formatTemp(d.tempMax, unit)}</span>
              </div>
              <span className="daily-wind mono">
                <Wind size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                {formatWind(d.windMax, unit)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
