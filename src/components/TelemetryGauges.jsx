import React from 'react';
import {
  Droplets,
  Wind,
  Sun,
  Gauge,
  Cloud,
  Sparkles,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import {
  formatClockTime,
  formatPressure,
  formatTemp,
  formatVisibility,
  formatWind,
  getAqiMeta,
  getBeaufortLabel,
  getCompassDir,
  getHumidityComfort,
  getUvMeta,
} from '../utils/weatherCodes.js';

export function HumidityComfortCard({ current, unit }) {
  const rh = Math.max(0, Math.min(100, Math.round(current?.humidity ?? 0)));
  const comfort = getHumidityComfort(rh, current?.dewPoint);
  const r = 58;
  const halfCirc = Math.PI * r;
  const offset = halfCirc * (1 - rh / 100);

  return (
    <article className="mono-card card-pad">
      <div className="section-header">
        <h2 className="section-title">
          <Droplets size={17} />
          Humidity &amp; Thermal Comfort
        </h2>
        <span className="status-tag">
          <span className="status-dot" style={{ background: rh > 75 ? 'var(--cool)' : 'var(--good)' }} />
          {comfort.label}
        </span>
      </div>

      <div className="gauge-split">
        <div className="gauge-center">
          <svg width="148" height="96" viewBox="0 0 148 96" aria-label={`Humidity ${rh}%`}>
            <path
              d="M 16 80 A 58 58 0 0 1 132 80"
              fill="none"
              stroke="var(--meter-track)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 16 80 A 58 58 0 0 1 132 80"
              fill="none"
              stroke="var(--ink)"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={halfCirc}
              strokeDashoffset={offset}
              style={{ transition: 'stroke-dashoffset 0.65s ease' }}
            />
            <text x="74" y="68" textAnchor="middle" fill="var(--ink)" fontSize="26" fontWeight="700" className="mono">
              {rh}%
            </text>
            <text x="74" y="86" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontWeight="600">
              RELATIVE HUMIDITY
            </text>
          </svg>
        </div>

        <div>
          <p style={{ margin: '0 0 10px', fontSize: '0.84rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
            {comfort.detail}
          </p>
          <div className="kv-grid">
            <div className="kv-item">
              <div className="kv-label">Dew Point</div>
              <div className="kv-value mono">{formatTemp(current?.dewPoint, unit)}</div>
            </div>
            <div className="kv-item">
              <div className="kv-label">Feels Like</div>
              <div className="kv-value mono">{formatTemp(current?.apparentTemp, unit)}</div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

export function AirQualityCard({ airQuality }) {
  const aqi = airQuality?.usAqi;
  const meta = getAqiMeta(aqi);
  const clamped = Math.max(0, Math.min(300, aqi ?? 0));
  const r = 56;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 300);

  const pollutants = [
    { key: 'PM2.5', val: airQuality?.pm25, max: 75, unit: 'µg/m³' },
    { key: 'PM10', val: airQuality?.pm10, max: 150, unit: 'µg/m³' },
    { key: 'Ozone (O₃)', val: airQuality?.ozone, max: 180, unit: 'µg/m³' },
    { key: 'NO₂', val: airQuality?.no2, max: 120, unit: 'µg/m³' },
    { key: 'SO₂', val: airQuality?.so2, max: 80, unit: 'µg/m³' },
    { key: 'CO', val: airQuality?.co, max: 1500, unit: 'µg/m³' },
  ];

  const pollenEntries = Object.entries(airQuality?.pollen || {}).filter(([, v]) => v != null);

  return (
    <article className="mono-card card-pad">
      <div className="section-header">
        <h2 className="section-title">
          <Sparkles size={17} />
          Air Quality Index
        </h2>
        <span className="status-tag">
          <span className="status-dot" style={{ background: meta.color }} />
          {meta.label}
        </span>
      </div>

      <div className="gauge-split">
        <div className="gauge-center">
          <svg width="144" height="144" viewBox="0 0 144 144" aria-label={`US AQI ${aqi ?? 'unavailable'}`}>
            <circle cx="72" cy="72" r={r} fill="none" stroke="var(--meter-track)" strokeWidth="11" />
            <circle
              cx="72"
              cy="72"
              r={r}
              fill="none"
              stroke={meta.color}
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={offset}
              transform="rotate(-90 72 72)"
              style={{ transition: 'stroke-dashoffset 0.7s ease' }}
            />
            <text x="72" y="69" textAnchor="middle" fill="var(--ink)" fontSize="30" fontWeight="800" className="mono">
              {aqi ?? '—'}
            </text>
            <text x="72" y="88" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontWeight="700">
              US AQI
            </text>
            {airQuality?.europeanAqi != null && (
              <text x="72" y="103" textAnchor="middle" fill="var(--ink-secondary)" fontSize="9.5" className="mono">
                EU {airQuality.europeanAqi}
              </text>
            )}
          </svg>
        </div>

        <div className="pollutant-list">
          {pollutants.map((p) => {
            const pct = p.val == null ? 0 : Math.min(100, Math.round((p.val / p.max) * 100));
            return (
              <div className="pollutant-row" key={p.key}>
                <div className="pollutant-head">
                  <span className="pollutant-name">{p.key}</span>
                  <span className="pollutant-val mono">
                    {p.val != null ? `${Number(p.val).toFixed(1)} ${p.unit}` : '—'}
                  </span>
                </div>
                <div className="meter-track">
                  <div
                    className="meter-fill"
                    style={{ width: `${Math.max(pct, p.val > 0 ? 4 : 0)}%`, background: pct > 70 ? 'var(--bad)' : pct > 40 ? 'var(--warn)' : 'var(--good)' }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p style={{ margin: '12px 0 0', fontSize: '0.79rem', color: 'var(--ink-secondary)' }}>
        {meta.advice}
      </p>

      {pollenEntries.length > 0 && (
        <div className="pollen-row">
          {pollenEntries.map(([name, val]) => (
            <span className="pollen-chip mono" key={name}>
              {name[0].toUpperCase() + name.slice(1)}: {Math.round(val)} gr/m³
            </span>
          ))}
        </div>
      )}
    </article>
  );
}

export function WindCompassCard({ current, unit }) {
  const dir = Math.round(current?.windDir ?? 0);
  const speed = current?.windSpeed ?? 0;
  const beaufort = getBeaufortLabel(speed);

  return (
    <article className="mono-card card-pad">
      <div className="section-header">
        <h2 className="section-title">
          <Wind size={17} />
          Wind Telemetry
        </h2>
        <span className="status-tag mono">Bft {beaufort.scale}</span>
      </div>

      <div className="gauge-center" style={{ marginBottom: 12 }}>
        <svg width="142" height="142" viewBox="0 0 142 142" aria-label={`Wind ${formatWind(speed, unit)} from ${getCompassDir(dir)}`}>
          <circle cx="71" cy="71" r="60" fill="var(--surface-inset)" stroke="var(--rim-subtle)" strokeWidth="1.5" />
          <circle cx="71" cy="71" r="46" fill="none" stroke="var(--meter-track)" strokeWidth="1" strokeDasharray="3 4" />
          <text x="71" y="23" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontWeight="700">N</text>
          <text x="122" y="74" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontWeight="700">E</text>
          <text x="71" y="126" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontWeight="700">S</text>
          <text x="20" y="74" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontWeight="700">W</text>
          <g transform={`rotate(${dir} 71 71)`} style={{ transition: 'transform 0.7s ease' }}>
            <polygon points="71,24 76,68 71,62 66,68" fill="var(--ink)" />
            <line x1="71" y1="68" x2="71" y2="112" stroke="var(--ink-muted)" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="71" cy="112" r="3.5" fill="var(--ink-muted)" />
          </g>
          <circle cx="71" cy="71" r="5" fill="var(--bg)" stroke="var(--ink)" strokeWidth="2" />
        </svg>
      </div>

      <div className="kv-grid">
        <div className="kv-item">
          <div className="kv-label">Sustained</div>
          <div className="kv-value mono">{formatWind(speed, unit)}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">Gusts</div>
          <div className="kv-value mono">{formatWind(current?.windGusts, unit)}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">Bearing</div>
          <div className="kv-value mono">{getCompassDir(dir)} ({dir}°)</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">Scale</div>
          <div className="kv-value">{beaufort.label}</div>
        </div>
      </div>
    </article>
  );
}

export function SolarUvCard({ current, today }) {
  const uv = Number((current?.uvIndex ?? 0).toFixed(1));
  const uvMeta = getUvMeta(uv);
  const sunrise = today?.sunrise;
  const sunset = today?.sunset;

  // Approximate current progress between sunrise and sunset
  let progress = 0.5;
  if (sunrise && sunset && current?.time) {
    const parseMin = (iso) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
    const sr = parseMin(sunrise);
    const ss = parseMin(sunset);
    const now = parseMin(current.time);
    progress = Math.max(0, Math.min(1, (now - sr) / Math.max(1, ss - sr)));
  }

  const sunX = 18 + progress * 204;
  const sunY = 74 - Math.sin(progress * Math.PI) * 52;

  return (
    <article className="mono-card card-pad">
      <div className="section-header">
        <h2 className="section-title">
          <Sun size={17} />
          Solar &amp; UV Flux
        </h2>
        <span className="status-tag">
          <span className="status-dot" style={{ background: uvMeta.color }} />
          UV {uv} · {uvMeta.label}
        </span>
      </div>

      <svg width="100%" viewBox="0 0 240 94" style={{ display: 'block', margin: '4px 0 8px' }} aria-label="Solar path arc">
        <line x1="12" y1="74" x2="228" y2="74" stroke="var(--meter-track)" strokeWidth="2" />
        <path
          d="M 18 74 Q 120 -30 222 74"
          fill="none"
          stroke="var(--meter-track)"
          strokeWidth="3"
          strokeDasharray="5 5"
        />
        <path
          d={`M 18 74 Q ${18 + progress * 102} ${74 - Math.sin(progress * Math.PI) * 104} ${sunX} ${sunY}`}
          fill="none"
          stroke={uvMeta.color}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx={sunX} cy={sunY} r="7" fill={uvMeta.color} stroke="var(--bg)" strokeWidth="2.5" />
      </svg>

      <div className="kv-grid">
        <div className="kv-item">
          <div className="kv-label">Sunrise</div>
          <div className="kv-value mono">{formatClockTime(sunrise)}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">Sunset</div>
          <div className="kv-value mono">{formatClockTime(sunset)}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">Solar Radiation</div>
          <div className="kv-value mono">{Math.round(current?.solarRadiation ?? 0)} W/m²</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">Daily UV Peak</div>
          <div className="kv-value mono">{today?.uvMax != null ? Number(today.uvMax).toFixed(1) : '—'}</div>
        </div>
      </div>
    </article>
  );
}

export function PressureAtmosphereCard({ current, unit }) {
  const pressure = current?.pressure ?? 1013;
  const pct = Math.max(0, Math.min(100, ((pressure - 970) / 80) * 100));
  const TrendIcon =
    current?.pressureTrend === 'Rising' ? TrendingUp : current?.pressureTrend === 'Falling' ? TrendingDown : Minus;

  const r = 50;
  const arcLen = Math.PI * 1.45 * r;
  const dashOffset = arcLen * (1 - pct / 100);

  return (
    <article className="mono-card card-pad">
      <div className="section-header">
        <h2 className="section-title">
          <Gauge size={17} />
          Barometer &amp; Storm Energy
        </h2>
        <span className="status-tag">
          <TrendIcon size={13} />
          {current?.pressureTrend || 'Steady'}
        </span>
      </div>

      <div className="gauge-center" style={{ marginBottom: 10 }}>
        <svg width="144" height="108" viewBox="0 0 144 108" aria-label={`Barometric pressure ${formatPressure(pressure, unit)}`}>
          <circle
            cx="72"
            cy="72"
            r={r}
            fill="none"
            stroke="var(--meter-track)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} 400`}
            transform="rotate(140 72 72)"
          />
          <circle
            cx="72"
            cy="72"
            r={r}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} 400`}
            strokeDashoffset={dashOffset}
            transform="rotate(140 72 72)"
            style={{ transition: 'stroke-dashoffset 0.7s ease' }}
          />
          <text x="72" y="70" textAnchor="middle" fill="var(--ink)" fontSize="20" fontWeight="800" className="mono">
            {unit === 'F' ? (pressure * 0.02953).toFixed(2) : Math.round(pressure)}
          </text>
          <text x="72" y="88" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontWeight="700">
            {unit === 'F' ? 'inHg' : 'hPa (MSL)'}
          </text>
        </svg>
      </div>

      <div className="kv-grid">
        <div className="kv-item">
          <div className="kv-label">3h Delta</div>
          <div className="kv-value mono">
            {current?.pressureDelta3h > 0 ? '+' : ''}
            {current?.pressureDelta3h ?? 0} hPa
          </div>
        </div>
        <div className="kv-item">
          <div className="kv-label">CAPE Index</div>
          <div className="kv-value mono">{Math.round(current?.cape ?? 0)} J/kg</div>
        </div>
      </div>
    </article>
  );
}

export function CloudLayersCard({ current, unit }) {
  const layers = [
    { label: 'High Altitude (Cirrus)', val: current?.cloudHigh ?? 0 },
    { label: 'Mid Altitude (Alto)', val: current?.cloudMid ?? 0 },
    { label: 'Low Altitude (Stratus)', val: current?.cloudLow ?? 0 },
  ];

  return (
    <article className="mono-card card-pad">
      <div className="section-header">
        <h2 className="section-title">
          <Cloud size={17} />
          Atmospheric Cloud Strata
        </h2>
        <span className="status-tag mono">{current?.cloudCover ?? 0}% Total</span>
      </div>

      <div className="pollutant-list" style={{ marginBottom: 14 }}>
        {layers.map((l) => (
          <div className="pollutant-row" key={l.label}>
            <div className="pollutant-head">
              <span className="pollutant-name">{l.label}</span>
              <span className="pollutant-val mono">{l.val}%</span>
            </div>
            <div className="meter-track">
              <div className="meter-fill" style={{ width: `${Math.max(l.val, l.val > 0 ? 4 : 0)}%` }} />
            </div>
          </div>
        ))}
      </div>

      <div className="kv-grid">
        <div className="kv-item">
          <div className="kv-label">Visibility</div>
          <div className="kv-value mono">{formatVisibility(current?.visibility, unit)}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">Precipitation</div>
          <div className="kv-value mono">{Number(current?.precipitation ?? 0).toFixed(1)} mm</div>
        </div>
      </div>
    </article>
  );
}
