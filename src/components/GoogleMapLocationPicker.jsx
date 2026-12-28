import React, { useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin, InfoWindow, useMap } from '@vis.gl/react-google-maps';
import { X, LocateFixed, Search, Check, ExternalLink, AlertCircle, MapPin } from 'lucide-react';
import { smartGeocode, smartReverseGeocode } from '../utils/liveClientApi.js';

function MapCameraController({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !center) return;
    map.panTo(center);
    if (zoom != null) map.setZoom(zoom);
  }, [map, center?.lat, center?.lng, zoom]);
  return null;
}

export default function GoogleMapLocationPicker({ initialLocation, onSelect, onClose, theme }) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID';

  const startPos = {
    lat: Number.isFinite(Number(initialLocation?.latitude)) ? Number(initialLocation.latitude) : 17.385,
    lng: Number.isFinite(Number(initialLocation?.longitude)) ? Number(initialLocation.longitude) : 78.4867,
  };

  const [pinPos, setPinPos] = useState(startPos);
  const [cameraTarget, setCameraTarget] = useState({ center: startPos, zoom: 13 });
  const [resolved, setResolved] = useState({
    name: initialLocation?.name || 'Selected Location',
    admin1: initialLocation?.admin1 || '',
    country: initialLocation?.country || '',
    formattedAddress: [initialLocation?.name, initialLocation?.admin1, initialLocation?.country].filter(Boolean).join(', '),
    postcode: '',
    provider: '',
  });
  const [resolving, setResolving] = useState(false);
  const [infoOpen, setInfoOpen] = useState(true);
  const [authError, setAuthError] = useState('');
  const [gpsStatus, setGpsStatus] = useState('');
  const [locating, setLocating] = useState(false);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const prev = window.gm_authFailure;
    window.gm_authFailure = () => {
      setAuthError('Google Maps failed to authenticate for this domain or quota limit was reached. You can still search or use exact GPS below.');
    };
    return () => {
      window.gm_authFailure = prev;
    };
  }, []);

  const reverseLookup = useCallback(async (lat, lng) => {
    const myReq = ++reqIdRef.current;
    setResolving(true);
    try {
      const info = await smartReverseGeocode(lat, lng);
      if (myReq !== reqIdRef.current) return;
      if (info) {
        setResolved(info);
      } else {
        setResolved({
          name: `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
          admin1: '',
          country: '',
          formattedAddress: `Coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          postcode: '',
          provider: 'gps',
        });
      }
    } catch {
      if (myReq !== reqIdRef.current) return;
      setResolved({
        name: `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
        admin1: '',
        country: '',
        formattedAddress: `Coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        postcode: '',
        provider: 'gps',
      });
    } finally {
      if (myReq === reqIdRef.current) setResolving(false);
    }
  }, []);

  useEffect(() => {
    reverseLookup(startPos.lat, startPos.lng);
  }, []);

  // Debounced place search inside the picker
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await smartGeocode(q);
        setResults(data.results || []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [query]);

  const movePin = (lat, lng, zoom = null) => {
    const next = { lat: Number(lat), lng: Number(lng) };
    setPinPos(next);
    setInfoOpen(true);
    if (zoom != null) setCameraTarget({ center: next, zoom });
    reverseLookup(next.lat, next.lng);
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setGpsStatus('Acquiring high-accuracy GPS fix...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const acc = Math.round(pos.coords.accuracy || 0);
        setGpsStatus(acc ? `Exact GPS fix acquired (±${acc} m accuracy).` : 'Exact GPS fix acquired.');
        movePin(pos.coords.latitude, pos.coords.longitude, 16);
      },
      (err) => {
        setLocating(false);
        setGpsStatus(
          err.code === 1
            ? 'Location permission denied. Click directly on Google Maps to drop your pin.'
            : 'Could not acquire GPS fix. Click directly on Google Maps or search your area.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  };

  const handleConfirm = () => {
    onSelect({
      name: resolved.name || `${pinPos.lat.toFixed(3)}, ${pinPos.lng.toFixed(3)}`,
      admin1: resolved.admin1 || '',
      country: resolved.country || '',
      formattedAddress: resolved.formattedAddress || '',
      latitude: pinPos.lat,
      longitude: pinPos.lng,
    });
  };

  const gmapsExternalUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${pinPos.lat.toFixed(6)},${pinPos.lng.toFixed(6)}`
  )}`;

  return (
    <div
      className="map-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Pick exact location on Google Maps"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mono-card map-modal">
        <div className="map-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="ai-avatar">
              <MapPin size={18} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800 }}>
                Exact Location — Google Maps
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                Click anywhere on the map, drag the pin, or tap GPS for exact weather telemetry
              </p>
            </div>
          </div>
          <button
            type="button"
            className="mono-btn is-icon"
            style={{ width: 36, height: 36, borderRadius: 11 }}
            onClick={onClose}
            aria-label="Close map picker"
          >
            <X size={17} />
          </button>
        </div>

        <div className="map-modal-toolbar">
          <div className="map-search-box">
            <Search size={15} />
            <input
              type="text"
              className="search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search village, area, street, landmark, or city..."
              aria-label="Search exact place on Google Maps"
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                onClick={() => {
                  setQuery('');
                  setResults([]);
                }}
                aria-label="Clear map search"
              >
                <X size={14} />
              </button>
            )}
            {(searching || results.length > 0) && (
              <div className="map-search-dropdown">
                {searching && (
                  <div style={{ padding: '8px 12px', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                    Searching places...
                  </div>
                )}
                {results.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="search-option"
                    onClick={() => {
                      setQuery('');
                      setResults([]);
                      movePin(r.latitude, r.longitude, 14);
                    }}
                  >
                    <div>
                      <div className="search-option-name">{r.name}</div>
                      <div className="search-option-meta">
                        {[r.admin1, r.country].filter(Boolean).join(', ')}
                      </div>
                    </div>
                    <span className="mono search-option-meta">
                      {r.latitude.toFixed(2)}°, {r.longitude.toFixed(2)}°
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="mono-btn is-sm"
            onClick={handleUseGps}
            disabled={locating}
            style={{ height: 40, borderRadius: 12 }}
          >
            <LocateFixed size={15} className={locating ? 'skeleton-pulse' : ''} />
            <span>{locating ? 'Locating...' : 'My Exact GPS'}</span>
          </button>
        </div>

        {(authError || !apiKey) && (
          <div className="mono-well map-alert" role="alert">
            <AlertCircle size={16} style={{ color: 'var(--warn)', flexShrink: 0 }} />
            <span>
              {authError || 'Google Maps key is not configured in this build. Use search or exact GPS above.'}
            </span>
          </div>
        )}

        {gpsStatus && (
          <div style={{ padding: '0 20px 8px', fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
            {gpsStatus}
          </div>
        )}

        <div className="map-canvas-wrap">
          {apiKey && !authError ? (
            <APIProvider apiKey={apiKey} language="en" region="IN">
              <Map
                defaultCenter={startPos}
                defaultZoom={13}
                mapId={mapId}
                internalUsageAttributionIds={['gmp_git_agentskills_v1']}
                colorScheme={theme === 'dark' ? 'DARK' : 'LIGHT'}
                gestureHandling="greedy"
                mapTypeControl
                streetViewControl={false}
                fullscreenControl={false}
                style={{ width: '100%', height: '100%' }}
                onClick={(ev) => {
                  const ll = ev?.detail?.latLng;
                  if (ll && Number.isFinite(ll.lat) && Number.isFinite(ll.lng)) {
                    movePin(ll.lat, ll.lng);
                  }
                }}
              >
                <MapCameraController center={cameraTarget.center} zoom={cameraTarget.zoom} />
                <AdvancedMarker
                  position={pinPos}
                  draggable
                  title={resolved.name || 'Exact weather location'}
                  onClick={() => setInfoOpen((v) => !v)}
                  onDragEnd={(ev) => {
                    const lat = typeof ev.latLng?.lat === 'function' ? ev.latLng.lat() : ev.latLng?.lat;
                    const lng = typeof ev.latLng?.lng === 'function' ? ev.latLng.lng() : ev.latLng?.lng;
                    if (Number.isFinite(lat) && Number.isFinite(lng)) {
                      movePin(lat, lng);
                    }
                  }}
                >
                  <Pin background="#18202c" borderColor="#ffffff" glyphColor="#f2a93b" />
                </AdvancedMarker>
                {infoOpen && (
                  <InfoWindow position={pinPos} onCloseClick={() => setInfoOpen(false)}>
                    <div style={{ color: '#141921', minWidth: 160, padding: '2px 0' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                        {resolving ? 'Resolving address...' : resolved.name}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: '#4e596a', marginTop: 2 }}>
                        {resolved.formattedAddress || `${pinPos.lat.toFixed(5)}, ${pinPos.lng.toFixed(5)}`}
                      </div>
                    </div>
                  </InfoWindow>
                )}
              </Map>
            </APIProvider>
          ) : (
            <div className="map-fallback-box">
              <MapPin size={32} style={{ opacity: 0.55 }} />
              <div style={{ fontWeight: 700 }}>{resolved.name}</div>
              <div className="mono" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                {pinPos.lat.toFixed(5)}, {pinPos.lng.toFixed(5)}
              </div>
              <a
                href={gmapsExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mono-btn is-sm"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={14} /> Open in Google Maps
              </a>
            </div>
          )}
        </div>

        <div className="map-modal-footer">
          <div className="map-selected-info">
            <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
              {resolving ? 'Finding exact place name...' : resolved.name}
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
              {resolved.formattedAddress || [resolved.admin1, resolved.country].filter(Boolean).join(', ')}
            </div>
            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: 2 }}>
              {pinPos.lat.toFixed(5)}°, {pinPos.lng.toFixed(5)}°
              {resolved.postcode ? ` · PIN ${resolved.postcode}` : ''}
              {' · '}
              <a
                href={gmapsExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'inherit', textDecoration: 'underline' }}
              >
                Google Maps ↗
              </a>
            </div>
          </div>

          <button type="button" className="mono-btn is-primary" onClick={handleConfirm} disabled={resolving}>
            <Check size={16} />
            <span>Use Exact Location</span>
          </button>
        </div>
      </div>
    </div>
  );
}
