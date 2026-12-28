# Tej's Weather App

A monomorphic **3D Weathering Interface**, live **Atmospheric & Air Quality Telemetry** dashboard, installable **Progressive Web App (PWA)**, and **Tej AI** live web assistant — built with React, Vite, Three.js, and Node.js/Express, with direct browser live-API support for GitHub Pages.

## Live Demo

- **GitHub Pages:** https://vishnustill123456789-dotcom.github.io/tejs-weather-app/

## Features

- **Interactive 3D Weather Models (`Three.js` + Canvas 2D Fallback)**
  - Drag-to-orbit, zoom, auto-rotation toggle, camera reset, and 11 live/selectable scenes: `Live Sync`, `Clear Sun`, `Partly Cloudy`, `Overcast`, `Rain`, `Storm`, `Snow`, `Wind`, `Mist / Fog`, `Night Sky`, and an interactive **`3D Globe`** pinned at the active city's exact coordinates.
- **Real-Time Location, Humidity, Air Quality & Advanced Telemetry**
  - Global location search (`Ctrl+K`), GPS geolocation, pinned favorite locations, `°C / °F` switch.
  - Humidity & Thermal Comfort gauge with Dew Point, US & EU AQI ring with `PM2.5`, `PM10`, `O₃`, `NO₂`, `SO₂`, `CO` pollutant bars and pollen metrics, Wind Compass Dial (Beaufort scale), Solar & UV Flux arc, Barometric Pressure & CAPE storm energy dial, Cloud Strata layers, 24-hour trajectory curve, and 7-day outlook.
- **Monomorphism UI/UX + Light / Dark Moon Switch**
  - Sculpted Alabaster Light Mode and Obsidian Dark Mode with tactile dual shadows, recessed inset wells, and an animated Sun / Moon switch that transforms both the interface and the 3D scene lighting.
- **Tej AI Live Web Assistant**
  - Answers live weather, humidity, air quality, and outfit questions for the active city or any city worldwide, converts units/math, shares curated browser & internet service guides (Chrome/Firefox/Safari cache, Cloudflare `1.1.1.1` vs Google `8.8.8.8` vs Quad9 DNS, WebRTC/WebSockets/HTTP/3, privacy/VPN, PWA install), and searches live encyclopedic web sources.
  - Supports optional `GEMINI_API_KEY` server grounding when running the Express backend.
- **Web App & Installable PWA**
  - Responsive desktop navigation rail, mobile bottom app bar, service worker offline shell, and web app manifest.

## Local Development

```bash
npm install
npm run build
npm start
```

Or run Vite dev mode alongside the Express server:

```bash
npm run dev
```

## GitHub Pages Deployment

Pushes to `main` automatically build `./dist` and deploy live to GitHub Pages via `.github/workflows/deploy-pages.yml`. On static hosts, the app automatically switches to CORS-enabled live public APIs (Open-Meteo Weather, Air Quality, Geocoding, and Wikipedia Search/Summary).
