import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  MapPin,
  LocateFixed,
  RefreshCw,
  Sparkles,
  Bookmark,
  BookmarkCheck,
  X,
  Droplets,
  Wind,
  Sun,
  LayoutGrid,
  Box,
  Activity,
  Calendar,
  Download,
  ChevronRight,
  AlertCircle,
  Map as MapIcon,
  ExternalLink,
} from 'lucide-react';
import ThemeMoonSwitch from './components/ThemeMoonSwitch.jsx';
import WeatherScene3D from './components/WeatherScene3D.jsx';
import GoogleMapLocationPicker from './components/GoogleMapLocationPicker.jsx';
import {
  AirQualityCard,
  CloudLayersCard,
  HumidityComfortCard,
  PressureAtmosphereCard,
  SolarUvCard,
  WindCompassCard,
} from './components/TelemetryGauges.jsx';
import { DailyForecastCard, HourlyForecastCard, WeatherGlyph } from './components/ForecastViews.jsx';
import AiAgentPanel from './components/AiAgentPanel.jsx';
import {
  DEFAULT_LOCATIONS,
  formatLocalDateTime,
  formatTemp,
  formatWind,
  getAqiMeta,
  getUvMeta,
  getWeatherLabel,
  resolveWeatherScene,
} from './utils/weatherCodes.js';
import { smartFetchWeather, smartGeocode, smartReverseGeocode } from './utils/liveClientApi.js';

const STORAGE_THEME = 'tejs_weather_theme';
const STORAGE_UNIT = 'tejs_weather_unit';
const STORAGE_SAVED = 'tejs_weather_saved';
const STORAGE_ACTIVE = 'tejs_weather_active';
const STORAGE_EXACT_SET = 'tejs_weather_exact_set';

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem(STORAGE_THEME) || 'light');
  const [unit, setUnit] = useState(() => localStorage.getItem(STORAGE_UNIT) || 'C');
  const [savedLocations, setSavedLocations] = useState(() => loadJson(STORAGE_SAVED, DEFAULT_LOCATIONS));
  const [selectedLoc, setSelectedLoc] = useState(() => loadJson(STORAGE_ACTIVE, DEFAULT_LOCATIONS[0]));

  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState('overview');
  const [sceneMode, setSceneMode] = useState('auto');
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);

  const [installPrompt, setInstallPrompt] = useState(null);
  const searchInputRef = useRef(null);
  const searchWrapRef = useRef(null);

  // Sync theme to document root & PWA status bar
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_THEME, theme);
    const meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#151920' : '#e8ecf2');
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(STORAGE_UNIT, unit);
  }, [unit]);

  useEffect(() => {
    localStorage.setItem(STORAGE_SAVED, JSON.stringify(savedLocations));
  }, [savedLocations]);

  useEffect(() => {
    localStorage.setItem(STORAGE_ACTIVE, JSON.stringify(selectedLoc));
  }, [selectedLoc]);

  // PWA install prompt listener
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setAiDrawerOpen(false);
        setMapPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Close search dropdown on outside click
  useEffect(() => {
    const onDown = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  // Fetch live weather & air quality for selected location
  const fetchWeather = useCallback(async (loc, isManualRefresh = false) => {
    if (!loc) return;
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const data = await smartFetchWeather(loc);
      setWeather(data);
    } catch (err) {
      setError(err.message || 'Could not load live weather data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchWeather(selectedLoc);
  }, [selectedLoc, fetchWeather]);

  // Debounced geocoding autocomplete
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await smartGeocode(q);
        setSearchResults(data.results || []);
        setSearchOpen(true);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSelectLocation = useCallback((loc, markExact = true) => {
    const next = {
      name: loc.name,
      admin1: loc.admin1 || '',
      country: loc.country || '',
      formattedAddress: loc.formattedAddress || '',
      latitude: Number(loc.latitude),
      longitude: Number(loc.longitude),
    };
    setSelectedLoc(next);
    if (markExact) {
      try {
        localStorage.setItem(STORAGE_EXACT_SET, '1');
      } catch {
        // ignore
      }
    }
    setSearchQuery('');
    setSearchResults([]);
    setSearchOpen(false);
    setSceneMode('auto');
    setError('');
  }, []);

  const handleLocateMe = useCallback((silent = false) => {
    if (!navigator.geolocation) {
      if (!silent) setError('Location services are not supported in this browser. Use the Google Maps picker instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let place = null;
        try {
          place = await smartReverseGeocode(lat, lng);
        } catch {
          place = null;
        }
        setLocating(false);
        handleSelectLocation(
          {
            name: place?.name || 'My Exact Location',
            admin1: place?.admin1 || '',
            country: place?.country || `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(3)}°${lng >= 0 ? 'E' : 'W'}`,
            formattedAddress: place?.formattedAddress || '',
            latitude: lat,
            longitude: lng,
          },
          true
        );
      },
      () => {
        setLocating(false);
        if (!silent) {
          setError('Unable to access exact GPS location. Allow location permission or tap "Google Maps" to drop your pin.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }, [handleSelectLocation]);

  // Auto-detect exact GPS location once on first visit if user has never picked a location
  useEffect(() => {
    let alreadySet = false;
    try {
      alreadySet = localStorage.getItem(STORAGE_EXACT_SET) === '1';
    } catch {
      alreadySet = false;
    }
    if (!alreadySet) {
      handleLocateMe(true);
    }
  }, [handleLocateMe]);

  const isSaved = useMemo(
    () =>
      savedLocations.some(
        (l) =>
          Math.abs(l.latitude - selectedLoc.latitude) < 0.05 &&
          Math.abs(l.longitude - selectedLoc.longitude) < 0.05
      ),
    [savedLocations, selectedLoc]
  );

  const toggleSaveLocation = () => {
    if (isSaved) {
      setSavedLocations((prev) =>
        prev.filter(
          (l) =>
            !(
              Math.abs(l.latitude - selectedLoc.latitude) < 0.05 &&
              Math.abs(l.longitude - selectedLoc.longitude) < 0.05
            )
        )
      );
    } else {
      setSavedLocations((prev) => [selectedLoc, ...prev].slice(0, 10));
    }
  };

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try {
      await installPrompt.userChoice;
    } catch {
      // ignore
    }
    setInstallPrompt(null);
  };

  const current = weather?.current || {};
  const today = weather?.daily?.[0] || {};
  const airQuality = weather?.airQuality || {};
  const activeLocation = weather?.location || selectedLoc;
  const aqiMeta = getAqiMeta(airQuality.usAqi);
  const uvMeta = getUvMeta(current.uvIndex);
  const latVal = Number(activeLocation.latitude || 0);
  const lonVal = Number(activeLocation.longitude || 0);
  const coordsLabel = `${Math.abs(latVal).toFixed(4)}°${latVal >= 0 ? 'N' : 'S'}, ${Math.abs(lonVal).toFixed(4)}°${lonVal >= 0 ? 'E' : 'W'}`;
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${latVal.toFixed(6)},${lonVal.toFixed(6)}`
  )}`;

  const activeScene =
    sceneMode === 'auto'
      ? resolveWeatherScene(current.weatherCode, current.isDay, current.windSpeed)
      : sceneMode;

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'studio', label: '3D Lab', icon: Box },
    { id: 'air', label: 'Air & Tech', icon: Activity },
    { id: 'forecast', label: 'Forecast', icon: Calendar },
    { id: 'ai', label: 'Tej AI', icon: Sparkles },
  ];

  const renderHeroSummary = () => (
    <section className="mono-card hero-summary" aria-label="Current weather summary">
      <div>
        <div className="location-row">
          <div>
            <h2 className="location-title">{activeLocation.name}</h2>
            <p className="location-sub">
              {[activeLocation.admin1, activeLocation.country].filter(Boolean).join(', ') || 'Live Weather Station'}
              {' · '}
              {formatLocalDateTime(activeLocation.timezone)}
            </p>
            <p className="location-coords mono">
              {coordsLabel}
              {activeLocation.elevation != null ? ` · Elev ${Math.round(activeLocation.elevation)} m` : ''}
              {' · '}
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'inherit', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: 3 }}
              >
                Google Maps <ExternalLink size={10} />
              </a>
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <button
                id="open-map-picker-hero"
                type="button"
                className="mono-btn is-sm"
                onClick={() => setMapPickerOpen(true)}
              >
                <MapIcon size={13} />
                <span>Pick Exact Location on Map</span>
              </button>
              <button
                type="button"
                className="mono-btn is-sm"
                onClick={() => handleLocateMe(false)}
                disabled={locating}
              >
                <LocateFixed size={13} className={locating ? 'skeleton-pulse' : ''} />
                <span>{locating ? 'Locating...' : 'Detect GPS'}</span>
              </button>
            </div>
          </div>
          <button
            type="button"
            className="mono-btn is-icon"
            onClick={toggleSaveLocation}
            title={isSaved ? 'Remove from pinned cities' : 'Pin this location'}
            aria-label={isSaved ? 'Remove from pinned cities' : 'Pin this location'}
          >
            {isSaved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
          </button>
        </div>

        <div className="temp-hero-row" style={{ marginTop: 22 }}>
          <div className={`temp-display mono ${loading ? 'skeleton-pulse' : ''}`}>
            {formatTemp(current.temp, unit)}
          </div>
          <div className="condition-stack">
            <WeatherGlyph code={current.weatherCode} isDay={current.isDay} size={28} />
            <span className="condition-label">{current.condition || getWeatherLabel(current.weatherCode)}</span>
            <span className="condition-meta mono">
              Feels {formatTemp(current.apparentTemp, unit)} · H {formatTemp(today.tempMax, unit)} L{' '}
              {formatTemp(today.tempMin, unit)}
            </span>
          </div>
        </div>
      </div>

      <div className="hero-mini-grid">
        <div className="mono-well mini-metric">
          <span className="mini-metric-label">
            <Droplets size={13} /> Humidity
          </span>
          <span className="mini-metric-value mono">{current.humidity ?? '—'}%</span>
          <span className="mini-metric-hint">Dew {formatTemp(current.dewPoint, unit)}</span>
        </div>

        <div className="mono-well mini-metric">
          <span className="mini-metric-label">
            <Sparkles size={13} /> Air Quality
          </span>
          <span className="mini-metric-value mono" style={{ color: aqiMeta.color }}>
            {airQuality.usAqi ?? '—'}
          </span>
          <span className="mini-metric-hint">{aqiMeta.label}</span>
        </div>

        <div className="mono-well mini-metric">
          <span className="mini-metric-label">
            <Wind size={13} /> Wind Speed
          </span>
          <span className="mini-metric-value mono">{formatWind(current.windSpeed, unit)}</span>
          <span className="mini-metric-hint">Gusts {formatWind(current.windGusts, unit)}</span>
        </div>

        <div className="mono-well mini-metric">
          <span className="mini-metric-label">
            <Sun size={13} /> UV Index
          </span>
          <span className="mini-metric-value mono">{current.uvIndex != null ? Number(current.uvIndex).toFixed(1) : '—'}</span>
          <span className="mini-metric-hint">{uvMeta.label}</span>
        </div>
      </div>

      <button
        type="button"
        className="mono-btn hero-ai-cta"
        onClick={() => (activeTab === 'ai' ? null : setAiDrawerOpen(true))}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
          <Sparkles size={17} />
          <span>Ask Tej AI anything about weather or the web</span>
        </span>
        <ChevronRight size={17} />
      </button>
    </section>
  );

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="app-header">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            <img src="./icon.svg" alt="" width="30" height="30" style={{ borderRadius: 8 }} />
          </div>
          <div>
            <h1 className="brand-title">Tej&apos;s Weather App</h1>
            <p className="brand-subtitle">3D Atmospheric Interface &amp; AI Assistant</p>
          </div>
        </div>

        <div className="header-controls">
          <div className="search-wrap" ref={searchWrapRef}>
            <div className="search-input-box">
              <Search size={16} />
              <input
                ref={searchInputRef}
                id="location-search-input"
                type="text"
                className="search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
                placeholder="Search any city... (Ctrl+K)"
                aria-label="Search city or location"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                    setSearchOpen(false);
                  }}
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {searchOpen && (
              <div className="search-dropdown" role="listbox" aria-label="Location suggestions">
                {searching && (
                  <div style={{ padding: '10px 12px', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                    Searching locations...
                  </div>
                )}
                {!searching && searchResults.length === 0 && (
                  <div style={{ padding: '10px 12px', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                    No matching cities found.
                  </div>
                )}
                {searchResults.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    role="option"
                    aria-selected="false"
                    className="search-option"
                    onClick={() => handleSelectLocation(r)}
                  >
                    <div>
                      <div className="search-option-name">{r.name}</div>
                      <div className="search-option-meta">
                        {[r.admin1, r.country].filter(Boolean).join(', ')}
                      </div>
                    </div>
                    <span className="mono search-option-meta">
                      {r.latitude.toFixed(1)}°, {r.longitude.toFixed(1)}°
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            id="open-map-picker-btn"
            type="button"
            className="mono-btn is-icon"
            onClick={() => setMapPickerOpen(true)}
            title="Pick exact location on Google Maps"
            aria-label="Pick exact location on Google Maps"
          >
            <MapIcon size={17} />
          </button>

          <button
            id="gps-locate-btn"
            type="button"
            className="mono-btn is-icon"
            onClick={() => handleLocateMe(false)}
            title="Detect exact GPS location"
            aria-label="Detect exact GPS location"
          >
            <LocateFixed size={17} className={locating ? 'skeleton-pulse' : ''} />
          </button>

          <button
            id="unit-toggle-btn"
            type="button"
            className="mono-btn is-sm mono"
            style={{ height: 42, minWidth: 50, borderRadius: 14 }}
            onClick={() => setUnit((u) => (u === 'C' ? 'F' : 'C'))}
            title="Toggle Celsius / Fahrenheit"
            aria-label={`Switch temperature unit to ${unit === 'C' ? 'Fahrenheit' : 'Celsius'}`}
          >
            °{unit}
          </button>

          <button
            type="button"
            className="mono-btn is-icon"
            onClick={() => fetchWeather(selectedLoc, true)}
            title="Refresh live telemetry"
            aria-label="Refresh weather data"
          >
            <RefreshCw size={16} style={{ animation: refreshing ? 'spin 0.9s linear infinite' : 'none' }} />
          </button>

          <ThemeMoonSwitch theme={theme} onToggle={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))} />
        </div>
      </header>

      {/* PWA install banner */}
      {installPrompt && (
        <div className="mono-card pwa-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Download size={17} />
            <span>Install <strong>Tej&apos;s Weather App</strong> for instant app-window access on your device.</span>
          </div>
          <button type="button" className="mono-btn is-primary is-sm" onClick={handleInstallApp}>
            Install App
          </button>
        </div>
      )}

      {/* Navigation & Saved Cities */}
      <div className="nav-row">
        <nav className="nav-bar-desktop" aria-label="Primary views">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-tab ${activeTab === item.id ? 'is-active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="saved-locations" aria-label="Pinned locations">
          {savedLocations.map((loc) => {
            const isActive =
              Math.abs(loc.latitude - selectedLoc.latitude) < 0.05 &&
              Math.abs(loc.longitude - selectedLoc.longitude) < 0.05;
            return (
              <button
                key={`${loc.name}-${loc.latitude}`}
                type="button"
                className={`loc-chip ${isActive ? 'is-active' : ''}`}
                onClick={() => handleSelectLocation(loc)}
              >
                <MapPin size={12} />
                <span>{loc.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="mono-card error-banner" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={17} style={{ color: 'var(--bad)' }} />
            <span>{error}</span>
          </span>
          <button type="button" className="mono-btn is-sm" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      {/* Main Views */}
      <main>
        {activeTab === 'overview' && (
          <>
            <div className="hero-grid">
              <WeatherScene3D
                weather={weather}
                sceneMode={sceneMode}
                onSceneModeChange={setSceneMode}
                activeScene={activeScene}
                theme={theme}
                unit={unit}
              />
              {renderHeroSummary()}
            </div>

            <div className="telemetry-grid">
              <HumidityComfortCard current={current} unit={unit} />
              <AirQualityCard airQuality={airQuality} />
            </div>

            <HourlyForecastCard hourly={weather?.hourly} unit={unit} />

            <div className="telemetry-grid-3">
              <WindCompassCard current={current} unit={unit} />
              <SolarUvCard current={current} today={today} />
              <PressureAtmosphereCard current={current} unit={unit} />
            </div>

            <DailyForecastCard daily={weather?.daily} unit={unit} />
          </>
        )}

        {activeTab === 'studio' && (
          <>
            <div style={{ marginBottom: 22 }}>
              <WeatherScene3D
                weather={weather}
                sceneMode={sceneMode}
                onSceneModeChange={setSceneMode}
                activeScene={activeScene}
                theme={theme}
                unit={unit}
                expanded
              />
            </div>
            <div className="telemetry-grid-3">
              <CloudLayersCard current={current} unit={unit} />
              <WindCompassCard current={current} unit={unit} />
              <PressureAtmosphereCard current={current} unit={unit} />
            </div>
          </>
        )}

        {activeTab === 'air' && (
          <>
            <div className="telemetry-grid">
              <AirQualityCard airQuality={airQuality} />
              <HumidityComfortCard current={current} unit={unit} />
            </div>
            <div className="telemetry-grid-3">
              <SolarUvCard current={current} today={today} />
              <PressureAtmosphereCard current={current} unit={unit} />
              <CloudLayersCard current={current} unit={unit} />
            </div>
          </>
        )}

        {activeTab === 'forecast' && (
          <>
            <HourlyForecastCard hourly={weather?.hourly} unit={unit} />
            <DailyForecastCard daily={weather?.daily} unit={unit} />
            <div className="telemetry-grid">
              <WindCompassCard current={current} unit={unit} />
              <SolarUvCard current={current} today={today} />
            </div>
          </>
        )}

        {activeTab === 'ai' && (
          <AiAgentPanel weather={weather} fullPage />
        )}
      </main>

      {/* Footer */}
      <footer className="app-footer">
        <span>
          <strong>Tej&apos;s Weather App</strong> · Live atmospheric telemetry, 3D models &amp; web assistant
        </span>
        <span className="mono">
          {weather?.fetchedAt ? `Updated ${new Date(weather.fetchedAt).toLocaleTimeString()}` : 'Syncing...'}
        </span>
      </footer>

      {/* Desktop Floating AI Trigger */}
      {activeTab !== 'ai' && !aiDrawerOpen && (
        <button
          id="open-ai-fab"
          type="button"
          className="ai-fab"
          onClick={() => setAiDrawerOpen(true)}
          aria-label="Open Tej AI Assistant"
        >
          <Sparkles size={18} />
          <span>Tej AI</span>
        </button>
      )}

      {/* AI Drawer */}
      {aiDrawerOpen && <AiAgentPanel weather={weather} onClose={() => setAiDrawerOpen(false)} />}

      {/* Google Maps Exact Location Picker Modal */}
      {mapPickerOpen && (
        <GoogleMapLocationPicker
          initialLocation={activeLocation}
          theme={theme}
          onClose={() => setMapPickerOpen(false)}
          onSelect={(loc) => {
            handleSelectLocation(loc, true);
            setMapPickerOpen(false);
          }}
        />
      )}

      {/* Mobile Bottom App Bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-nav-btn ${activeTab === item.id ? 'is-active' : ''}`}
              onClick={() => setActiveTab(item.id)}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
