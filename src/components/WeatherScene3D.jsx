import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Pause, Play, RotateCcw, Globe, Compass } from 'lucide-react';
import { WEATHER_SCENES, formatPressure, formatVisibility, formatWind, getCompassDir } from '../utils/weatherCodes.js';

function createCloudCluster(scale = 1, color = 0xf4f7fb, undersideColor = 0xc5cedb) {
  const group = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.78,
    metalness: 0.04,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: undersideColor,
    roughness: 0.85,
    metalness: 0.02,
  });
  const puffs = [
    { x: -0.95, y: 0.0, z: 0.1, r: 0.56, mat: baseMat },
    { x: -0.35, y: 0.34, z: -0.05, r: 0.72, mat: topMat },
    { x: 0.35, y: 0.28, z: 0.08, r: 0.68, mat: topMat },
    { x: 0.96, y: -0.02, z: -0.06, r: 0.52, mat: baseMat },
    { x: 0.0, y: -0.08, z: 0.32, r: 0.54, mat: topMat },
    { x: -0.1, y: -0.08, z: -0.32, r: 0.52, mat: baseMat },
  ];
  const geo = new THREE.SphereGeometry(1, 24, 20);
  for (const p of puffs) {
    const m = new THREE.Mesh(geo, p.mat);
    m.scale.set(p.r * 1.12, p.r * 0.88, p.r);
    m.position.set(p.x, p.y, p.z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }
  group.scale.setScalar(scale);
  return group;
}

function latLonToVec3(latDeg, lonDeg, radius) {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

function buildGlobeGroup(lat, lon, isDark) {
  const group = new THREE.Group();
  const radius = 1.85;

  // Inner sculpted ocean core
  const coreGeo = new THREE.SphereGeometry(radius, 48, 36);
  const coreMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x1b2330 : 0xd5dee9,
    roughness: 0.52,
    metalness: 0.16,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  group.add(core);

  // Subtle lat/long wireframe shell
  const wireGeo = new THREE.WireframeGeometry(new THREE.SphereGeometry(radius + 0.015, 22, 14));
  const wireMat = new THREE.LineBasicMaterial({
    color: isDark ? 0x73849e : 0x56677e,
    transparent: true,
    opacity: isDark ? 0.28 : 0.22,
  });
  group.add(new THREE.LineSegments(wireGeo, wireMat));

  // Atmospheric translucent cloud shell
  const atmoGeo = new THREE.SphereGeometry(radius + 0.14, 36, 28);
  const atmoMat = new THREE.MeshPhongMaterial({
    color: isDark ? 0x7ca2cc : 0xffffff,
    transparent: true,
    opacity: isDark ? 0.14 : 0.24,
    side: THREE.FrontSide,
    depthWrite: false,
  });
  const atmo = new THREE.Mesh(atmoGeo, atmoMat);
  atmo.name = 'atmo';
  group.add(atmo);

  // Sculpted continental-like low-relief dots via Fibonacci sphere noise
  const dotPositions = [];
  const count = 900;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = golden * i;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const wave =
      Math.sin(x * 3.1 + 0.4) * Math.cos(z * 2.7 - 0.3) +
      0.5 * Math.sin(y * 4.5 + z * 2.1) +
      0.35 * Math.cos(x * 5.2 - y * 3.4);
    if (wave > 0.26) {
      dotPositions.push(x * (radius + 0.03), y * (radius + 0.03), z * (radius + 0.03));
    }
  }
  const landGeo = new THREE.BufferGeometry();
  landGeo.setAttribute('position', new THREE.Float32BufferAttribute(dotPositions, 3));
  const landMat = new THREE.PointsMaterial({
    color: isDark ? 0xd2dce8 : 0x2c384a,
    size: 0.075,
    transparent: true,
    opacity: 0.78,
  });
  group.add(new THREE.Points(landGeo, landMat));

  // Orbital telemetry rings
  const ringMat = new THREE.MeshBasicMaterial({
    color: isDark ? 0x8ea4c2 : 0x45556c,
    transparent: true,
    opacity: 0.32,
  });
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.56, 0.01, 10, 96), ringMat);
  ring1.rotation.x = Math.PI / 2.25;
  ring1.rotation.y = 0.25;
  group.add(ring1);

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.78, 0.007, 10, 96), ringMat);
  ring2.rotation.x = Math.PI / 2.8;
  ring2.rotation.z = -0.35;
  group.add(ring2);

  // Pin marker at active city's latitude/longitude
  const pinPos = latLonToVec3(lat, lon, radius + 0.08);
  const pinGroup = new THREE.Group();
  pinGroup.position.copy(pinPos);
  pinGroup.lookAt(pinPos.clone().multiplyScalar(2));

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xf2a93b })
  );
  beacon.position.z = 0.14;
  pinGroup.add(beacon);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.22, 10),
    new THREE.MeshBasicMaterial({ color: isDark ? 0xffffff : 0x18202c })
  );
  stem.rotation.x = Math.PI / 2;
  stem.position.z = 0.04;
  pinGroup.add(stem);

  const pulseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.14, 0.21, 32),
    new THREE.MeshBasicMaterial({
      color: 0xf2a93b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    })
  );
  pulseRing.name = 'pinPulse';
  pulseRing.position.z = 0.03;
  pinGroup.add(pulseRing);

  group.add(pinGroup);
  // Rotate globe so the city faces nicely toward the viewer initially
  group.rotation.y = -((lon + 90) * Math.PI) / 180;
  return group;
}

function buildDioramaPedestal(isDark, isSnow) {
  const group = new THREE.Group();
  const baseColor = isDark ? 0x1d232d : 0xe3e8f0;
  const trimColor = isDark ? 0x2a3342 : 0xcbd4e2;
  const topColor = isSnow ? (isDark ? 0xcfd9e6 : 0xf7fafe) : isDark ? 0x262f3e : 0xedf1f7;

  // Sculpted matte monomorphic island disk
  const disk = new THREE.Mesh(
    new THREE.CylinderGeometry(2.35, 2.02, 0.42, 48),
    new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: 0.62,
      metalness: 0.14,
    })
  );
  disk.position.y = -1.25;
  disk.receiveShadow = true;
  group.add(disk);

  // Subtle recessed top platter
  const top = new THREE.Mesh(
    new THREE.CylinderGeometry(2.14, 2.18, 0.12, 48),
    new THREE.MeshStandardMaterial({
      color: topColor,
      roughness: 0.55,
      metalness: 0.08,
    })
  );
  top.position.y = -1.02;
  top.receiveShadow = true;
  group.add(top);

  // Under-bevel architectural ring
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.16, 0.032, 16, 72),
    new THREE.MeshStandardMaterial({
      color: trimColor,
      roughness: 0.35,
      metalness: 0.45,
    })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -1.05;
  group.add(ring);

  // Minimalist architectural terrain contours (monomorphic miniature hills)
  const hillMat = new THREE.MeshStandardMaterial({
    color: isSnow ? (isDark ? 0xbfcbe0 : 0xf2f6fb) : isDark ? 0x2c3647 : 0xd9e0eb,
    roughness: 0.72,
    metalness: 0.06,
  });
  const hill1 = new THREE.Mesh(new THREE.SphereGeometry(0.85, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
  hill1.scale.set(1.25, 0.52, 0.95);
  hill1.position.set(-0.75, -0.97, -0.45);
  group.add(hill1);

  const hill2 = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
  hill2.scale.set(1.3, 0.44, 0.9);
  hill2.position.set(0.82, -0.97, -0.35);
  group.add(hill2);

  // Small sculpted modernist radar/weather mast on the island
  const mastMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0xaab7ca : 0x2d3748,
    roughness: 0.35,
    metalness: 0.65,
  });
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.68, 12), mastMat);
  mast.position.set(0.76, -0.42, -0.25);
  group.add(mast);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshStandardMaterial({
    color: isDark ? 0xe5ebf4 : 0xffffff,
    roughness: 0.25,
    metalness: 0.15,
  }));
  dome.position.set(0.76, -0.05, -0.25);
  group.add(dome);

  // Delicate outer altitude compass halo
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(2.68, 0.011, 10, 96),
    new THREE.MeshBasicMaterial({
      color: isDark ? 0x7b8da6 : 0x4c5d73,
      transparent: true,
      opacity: isDark ? 0.26 : 0.2,
    })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -1.24;
  group.add(halo);

  return group;
}

function buildLightningBolt() {
  const pts = [
    new THREE.Vector3(0, 0.85, 0),
    new THREE.Vector3(-0.22, 0.3, 0.08),
    new THREE.Vector3(0.16, 0.08, -0.06),
    new THREE.Vector3(-0.18, -0.45, 0.04),
    new THREE.Vector3(0.08, -0.95, 0),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05);
  const geo = new THREE.TubeGeometry(curve, 16, 0.042, 6, false);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfff0a8,
    transparent: true,
    opacity: 0,
  });
  return new THREE.Mesh(geo, mat);
}

// Graceful 2D Canvas 3D-projected fallback when WebGL is unavailable (e.g. headless browser)
function FallbackCanvasScene({ sceneType, isDark, autoRotate, windSpeed }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf = 0;
    let t = 0;

    const drops = Array.from({ length: 70 }, () => ({
      x: Math.random(),
      y: Math.random(),
      len: 10 + Math.random() * 16,
      s: 0.6 + Math.random() * 0.9,
    }));
    const stars = Array.from({ length: 55 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.72,
      r: 0.8 + Math.random() * 1.4,
      p: Math.random() * Math.PI * 2,
    }));

    function draw() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 640;
      const h = canvas.clientHeight || 360;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      t += autoRotate ? 0.016 : 0.008;
      const cx = w / 2;
      const cy = h * 0.54;

      // Stars in night/dark scenes
      if (isDark || sceneType === 'night' || sceneType === 'globe') {
        for (const st of stars) {
          const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2 + st.p));
          ctx.fillStyle = `rgba(235, 242, 255, ${alpha})`;
          ctx.beginPath();
          ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (sceneType === 'globe') {
        const r = Math.min(w, h) * 0.27;
        const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.12, cx, cy, r);
        if (isDark) {
          g.addColorStop(0, '#3a4a63');
          g.addColorStop(1, '#121822');
        } else {
          g.addColorStop(0, '#f5f8fc');
          g.addColorStop(1, '#a9b8cc');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy - 10, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isDark ? 'rgba(180,200,230,0.28)' : 'rgba(40,56,78,0.2)';
        ctx.lineWidth = 1;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.ellipse(cx, cy - 10, r * Math.abs(Math.cos(i * 0.45 + t * 0.6)), r, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.ellipse(cx, cy - 10, r * 1.4, r * 0.32, -0.22, 0, Math.PI * 2);
        ctx.stroke();

        // City beacon
        const bx = cx + Math.sin(t * 0.6) * r * 0.42;
        const by = cy - 10 - r * 0.2;
        ctx.fillStyle = '#f2a93b';
        ctx.beginPath();
        ctx.arc(bx, by, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(242,169,59,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, 10 + Math.sin(t * 4) * 5, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Sculpted floating monomorphic island
        const hover = Math.sin(t * 1.6) * 6;
        ctx.fillStyle = isDark ? 'rgba(0,0,0,0.38)' : 'rgba(90,104,126,0.2)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 92, 130, 26, 0, 0, Math.PI * 2);
        ctx.fill();

        // Base disk
        const baseGrad = ctx.createLinearGradient(cx - 120, cy + 36, cx + 120, cy + 88);
        if (isDark) {
          baseGrad.addColorStop(0, '#2a3240');
          baseGrad.addColorStop(1, '#12161d');
        } else {
          baseGrad.addColorStop(0, '#f4f7fb');
          baseGrad.addColorStop(1, '#c3ccd9');
        }
        ctx.fillStyle = baseGrad;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 56 + hover, 135, 34, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = sceneType === 'snow' ? (isDark ? '#c9d5e6' : '#f7fafe') : isDark ? '#1e2430' : '#e8edf4';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 46 + hover, 128, 30, 0, 0, Math.PI * 2);
        ctx.fill();

        // Sun or Moon orb
        if (sceneType === 'night' || (isDark && sceneType !== 'sunny')) {
          const mx = cx + 48;
          const my = cy - 64 + hover * 0.6;
          const mg = ctx.createRadialGradient(mx - 8, my - 8, 6, mx, my, 42);
          mg.addColorStop(0, '#ffffff');
          mg.addColorStop(1, '#98a6ba');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.arc(mx, my, 38, 0, Math.PI * 2);
          ctx.fill();
        } else if (['sunny', 'partly-cloudy', 'windy'].includes(sceneType)) {
          const sx = cx + (sceneType === 'sunny' ? 0 : 46);
          const sy = cy - 62 + hover * 0.6;
          const halo = ctx.createRadialGradient(sx, sy, 22, sx, sy, 86);
          halo.addColorStop(0, 'rgba(246, 189, 77, 0.55)');
          halo.addColorStop(1, 'rgba(246, 189, 77, 0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(sx, sy, 86, 0, Math.PI * 2);
          ctx.fill();

          const sg = ctx.createRadialGradient(sx - 12, sy - 12, 8, sx, sy, 46);
          sg.addColorStop(0, '#fff2ba');
          sg.addColorStop(0.65, '#f2a93b');
          sg.addColorStop(1, '#d97d1e');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(sx, sy, 44, 0, Math.PI * 2);
          ctx.fill();
        }

        // Cloud cluster
        if (sceneType !== 'sunny' && sceneType !== 'night') {
          const drift = Math.sin(t * 1.1) * 14;
          const darkCloud = sceneType === 'thunderstorm' || sceneType === 'overcast' || sceneType === 'rain';
          const cg = ctx.createLinearGradient(cx, cy - 82, cx, cy - 2);
          if (darkCloud) {
            cg.addColorStop(0, isDark ? '#5a6678' : '#8a98ab');
            cg.addColorStop(1, isDark ? '#272f3b' : '#536073');
          } else {
            cg.addColorStop(0, isDark ? '#d9e1ec' : '#ffffff');
            cg.addColorStop(1, isDark ? '#768499' : '#c0cad8');
          }
          ctx.fillStyle = cg;
          const puffs = [
            [-54, -22, 34],
            [-14, -46, 44],
            [32, -40, 38],
            [68, -20, 28],
            [6, -18, 36],
          ];
          for (const [px, py, pr] of puffs) {
            ctx.beginPath();
            ctx.arc(cx + px + drift, cy + py + hover * 0.7, pr, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Rain / Snow particles
        if (sceneType === 'rain' || sceneType === 'thunderstorm') {
          ctx.strokeStyle = isDark ? 'rgba(170,205,245,0.62)' : 'rgba(62,102,150,0.52)';
          ctx.lineWidth = 1.6;
          for (const d of drops) {
            const dy = ((d.y + t * d.s * 0.9) % 0.55) + 0.34;
            const dx = cx - 95 + d.x * 190 - ((dy - 0.34) * 28);
            ctx.beginPath();
            ctx.moveTo(dx, dy * h);
            ctx.lineTo(dx - 3, dy * h + d.len);
            ctx.stroke();
          }
        } else if (sceneType === 'snow') {
          ctx.fillStyle = isDark ? 'rgba(240,246,255,0.85)' : 'rgba(255,255,255,0.9)';
          for (const d of drops) {
            const dy = ((d.y + t * d.s * 0.25) % 0.58) + 0.3;
            const dx = cx - 105 + d.x * 210 + Math.sin(t * 2 + d.x * 10) * 14;
            ctx.beginPath();
            ctx.arc(dx, dy * h, 2.4 + (d.s * 1.4), 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Wind ribbons
        if (sceneType === 'windy' || (windSpeed || 0) >= 22) {
          ctx.strokeStyle = isDark ? 'rgba(210,225,245,0.4)' : 'rgba(40,56,78,0.28)';
          ctx.lineWidth = 2;
          for (let i = 0; i < 3; i++) {
            const wy = cy - 10 + i * 24 + hover;
            ctx.beginPath();
            for (let x = -140; x <= 140; x += 8) {
              const px = cx + x;
              const py = wy + Math.sin(x * 0.04 + t * 4 + i * 1.5) * 9;
              if (x === -140) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
        }

        // Lightning flash
        if (sceneType === 'thunderstorm' && Math.sin(t * 7.5) > 0.92) {
          ctx.strokeStyle = '#fff3b0';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 18 + hover);
          ctx.lineTo(cx - 16, cy + 12 + hover);
          ctx.lineTo(cx + 10, cy + 20 + hover);
          ctx.lineTo(cx - 10, cy + 48 + hover);
          ctx.stroke();
        }
      }

      raf = requestAnimationFrame(draw);
    }

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sceneType, isDark, autoRotate, windSpeed]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} aria-label={`Interactive ${sceneType} weather model`} />;
}

export default function WeatherScene3D({
  weather,
  sceneMode,
  onSceneModeChange,
  activeScene,
  theme,
  unit,
  expanded = false,
}) {
  const hostRef = useRef(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const autoRotateRef = useRef(true);
  const orbitRef = useRef({ yaw: 0.22, pitch: 0.14, zoom: 6.4, dragging: false, lastX: 0, lastY: 0 });
  const isDark = theme === 'dark';

  const current = weather?.current || {};
  const location = weather?.location || { name: 'Bengaluru', latitude: 12.9716, longitude: 77.5946 };

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  const handleResetView = () => {
    orbitRef.current.yaw = 0.22;
    orbitRef.current.pitch = 0.14;
    orbitRef.current.zoom = 6.4;
  };

  useEffect(() => {
    if (webglFailed) return;
    const host = hostRef.current;
    if (!host) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = host.clientWidth || 640;
    const height = host.clientHeight || 360;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isDark ? 1.1 : 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    if (activeScene === 'fog') {
      scene.fog = new THREE.FogExp2(isDark ? 0x1a202a : 0xdce3ed, 0.11);
    }

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 1.4, orbitRef.current.zoom);

    // Sculpted lighting rig
    const hemi = new THREE.HemisphereLight(
      isDark ? 0x9cb4d6 : 0xffffff,
      isDark ? 0x1a1f28 : 0x98a6b8,
      isDark ? 0.95 : 1.35
    );
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(
      activeScene === 'sunny' ? 0xfff0d0 : isDark ? 0xdbe7fa : 0xffffff,
      isDark ? 1.65 : 1.9
    );
    keyLight.position.set(5, 7, 5);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(isDark ? 0x6c8cb8 : 0xc6d5e8, isDark ? 0.85 : 0.65);
    rimLight.position.set(-5, 2, -4);
    scene.add(rimLight);

    const flashLight = new THREE.PointLight(0xfff4bd, 0, 12);
    flashLight.position.set(0, 0.6, 0.5);
    scene.add(flashLight);

    const root = new THREE.Group();
    scene.add(root);

    // Scene elements tracked for animation
    const clouds = [];
    const windRibbons = [];
    const ripples = [];
    let sunGroup = null;
    let moonGroup = null;
    let starPoints = null;
    let rainPoints = null;
    let snowPoints = null;
    let bolt = null;
    let globeGroup = null;

    // Starfield for dark mode / night / globe
    if (isDark || activeScene === 'night' || activeScene === 'globe') {
      const starGeo = new THREE.BufferGeometry();
      const sPos = [];
      for (let i = 0; i < 180; i++) {
        const r = 8 + Math.random() * 8;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        sPos.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
      }
      starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
      starPoints = new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({
          color: 0xe6eefc,
          size: 0.06,
          transparent: true,
          opacity: 0.72,
        })
      );
      scene.add(starPoints);
    }

    if (activeScene === 'globe') {
      globeGroup = buildGlobeGroup(location.latitude ?? 12.97, location.longitude ?? 77.59, isDark);
      root.add(globeGroup);
    } else {
      // Sculpted floating monomorphic diorama pedestal
      const pedestal = buildDioramaPedestal(isDark, activeScene === 'snow');
      root.add(pedestal);

      // Sun model
      if (['sunny', 'partly-cloudy', 'windy'].includes(activeScene) && !(isDark && activeScene === 'partly-cloudy')) {
        sunGroup = new THREE.Group();
        sunGroup.position.set(activeScene === 'sunny' ? 0 : 1.05, 0.92, activeScene === 'sunny' ? 0 : -0.55);

        const core = new THREE.Mesh(
          new THREE.SphereGeometry(activeScene === 'sunny' ? 0.88 : 0.62, 36, 28),
          new THREE.MeshStandardMaterial({
            color: 0xf7b945,
            emissive: 0xe89020,
            emissiveIntensity: isDark ? 0.65 : 0.42,
            roughness: 0.28,
            metalness: 0.1,
          })
        );
        sunGroup.add(core);

        // Sculpted rotating corona rings
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xf5c45e,
          transparent: true,
          opacity: 0.42,
        });
        const r1 = new THREE.Mesh(
          new THREE.TorusGeometry(activeScene === 'sunny' ? 1.24 : 0.88, 0.018, 12, 72),
          ringMat
        );
        r1.rotation.x = Math.PI / 2.2;
        sunGroup.add(r1);

        const r2 = new THREE.Mesh(
          new THREE.TorusGeometry(activeScene === 'sunny' ? 1.48 : 1.06, 0.012, 12, 72),
          ringMat
        );
        r2.rotation.x = Math.PI / 3.4;
        r2.rotation.y = 0.6;
        sunGroup.add(r2);

        root.add(sunGroup);
      }

      // Moon model
      if (activeScene === 'night' || (isDark && activeScene === 'partly-cloudy')) {
        moonGroup = new THREE.Group();
        moonGroup.position.set(activeScene === 'night' ? 0 : 1.02, 0.95, -0.3);
        const moonMesh = new THREE.Mesh(
          new THREE.SphereGeometry(activeScene === 'night' ? 0.8 : 0.56, 36, 28),
          new THREE.MeshStandardMaterial({
            color: 0xe6ecf5,
            emissive: 0x6f829e,
            emissiveIntensity: 0.28,
            roughness: 0.82,
            metalness: 0.05,
          })
        );
        moonGroup.add(moonMesh);

        // Subtle sculpted craters
        const craterMat = new THREE.MeshStandardMaterial({ color: 0xb5c0d0, roughness: 0.92 });
        const cr = activeScene === 'night' ? 1 : 0.7;
        for (const [cx, cy, cz, cs] of [
          [0.24, 0.2, 0.72, 0.14],
          [-0.28, -0.1, 0.7, 0.18],
          [0.08, -0.32, 0.68, 0.1],
        ]) {
          const c = new THREE.Mesh(new THREE.SphereGeometry(cs * cr, 14, 12), craterMat);
          c.position.set(cx * cr, cy * cr, cz * cr);
          c.scale.z = 0.35;
          moonGroup.add(c);
        }

        const orbit = new THREE.Mesh(
          new THREE.TorusGeometry(activeScene === 'night' ? 1.28 : 0.9, 0.012, 10, 72),
          new THREE.MeshBasicMaterial({ color: 0xb8c8de, transparent: true, opacity: 0.32 })
        );
        orbit.rotation.x = Math.PI / 2.6;
        moonGroup.add(orbit);
        root.add(moonGroup);
      }

      // Clouds
      const cloudConfig = {
        'partly-cloudy': [{ pos: [-0.45, 0.72, 0.25], scale: 0.85, top: 0xf9fbfd, bot: 0xc2ccd9 }],
        overcast: [
          { pos: [-0.7, 0.85, 0.1], scale: 0.92, top: isDark ? 0x626f82 : 0xbfc9d6, bot: isDark ? 0x323b49 : 0x8795a8 },
          { pos: [0.68, 0.68, -0.35], scale: 0.78, top: isDark ? 0x566275 : 0xb2bdc9, bot: isDark ? 0x2c3442 : 0x7a889b },
        ],
        rain: [
          { pos: [-0.25, 0.98, 0.1], scale: 1.04, top: isDark ? 0x566376 : 0x9aa8ba, bot: isDark ? 0x252d3a : 0x5d6b7f },
          { pos: [0.75, 0.78, -0.45], scale: 0.7, top: isDark ? 0x4b5669 : 0x8997aa, bot: isDark ? 0x202733 : 0x505e70 },
        ],
        thunderstorm: [
          { pos: [-0.1, 1.05, 0.08], scale: 1.15, top: isDark ? 0x3d4654 : 0x667487, bot: isDark ? 0x1a2029 : 0x384354 },
          { pos: [0.8, 0.84, -0.38], scale: 0.72, top: isDark ? 0x363e4b : 0x5c697b, bot: isDark ? 0x161b22 : 0x313b4a },
        ],
        snow: [
          { pos: [-0.18, 0.98, 0.05], scale: 1.0, top: isDark ? 0xd2dce8 : 0xf4f7fc, bot: isDark ? 0x7a8799 : 0xc0cad8 },
        ],
        windy: [
          { pos: [-0.6, 0.86, 0.2], scale: 0.68, top: 0xf0f4f9, bot: 0xbec9d8 },
        ],
        fog: [
          { pos: [-0.55, 0.15, 0.45], scale: 0.88, top: isDark ? 0x7a879b : 0xdfe5ee, bot: isDark ? 0x4e596b : 0xc2cbd7 },
          { pos: [0.6, -0.02, -0.2], scale: 0.96, top: isDark ? 0x728094 : 0xe5ebf2, bot: isDark ? 0x465062 : 0xc6cfd9 },
        ],
      };

      for (const cfg of cloudConfig[activeScene] || []) {
        const c = createCloudCluster(
          cfg.scale,
          isDark && activeScene === 'partly-cloudy' ? 0xbec9d8 : cfg.top,
          isDark && activeScene === 'partly-cloudy' ? 0x69768a : cfg.bot
        );
        c.position.set(...cfg.pos);
        c.userData = { baseX: cfg.pos[0], baseY: cfg.pos[1], phase: Math.random() * Math.PI * 2 };
        clouds.push(c);
        root.add(c);
      }

      // 3D Rain streaks + expanding ripples
      if (activeScene === 'rain' || activeScene === 'thunderstorm') {
        const count = activeScene === 'thunderstorm' ? 420 : 280;
        const pos = [];
        for (let i = 0; i < count; i++) {
          const x = (Math.random() - 0.5) * 3.1;
          const y = -0.95 + Math.random() * 1.9;
          const z = (Math.random() - 0.5) * 2.4;
          pos.push(x, y, z, x - 0.04, y - 0.22, z);
        }
        const rainGeo = new THREE.BufferGeometry();
        rainGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        const rainMat = new THREE.LineBasicMaterial({
          color: isDark ? 0xaad0f5 : 0x3b6ca1,
          transparent: true,
          opacity: 0.62,
        });
        rainPoints = new THREE.LineSegments(rainGeo, rainMat);
        root.add(rainPoints);

        // Expanding water ripples on island surface
        for (let i = 0; i < 6; i++) {
          const rMesh = new THREE.Mesh(
            new THREE.RingGeometry(0.12, 0.16, 28),
            new THREE.MeshBasicMaterial({
              color: isDark ? 0x9ec5ee : 0x4575a8,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.5,
            })
          );
          rMesh.rotation.x = -Math.PI / 2;
          rMesh.position.set((Math.random() - 0.5) * 2.2, -0.94, (Math.random() - 0.5) * 2.0);
          rMesh.userData = { phase: Math.random() };
          ripples.push(rMesh);
          root.add(rMesh);
        }
      }

      // 3D Lightning bolt
      if (activeScene === 'thunderstorm') {
        bolt = buildLightningBolt();
        bolt.position.set(-0.1, 0.0, 0.2);
        root.add(bolt);
      }

      // 3D Snowflakes
      if (activeScene === 'snow') {
        const sPos = [];
        for (let i = 0; i < 240; i++) {
          sPos.push((Math.random() - 0.5) * 3.4, -0.95 + Math.random() * 2.1, (Math.random() - 0.5) * 2.8);
        }
        const sGeo = new THREE.BufferGeometry();
        sGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
        snowPoints = new THREE.Points(
          sGeo,
          new THREE.PointsMaterial({
            color: 0xffffff,
            size: 0.075,
            transparent: true,
            opacity: 0.9,
          })
        );
        root.add(snowPoints);
      }

      // 3D Swirling Wind Ribbons
      if (activeScene === 'windy' || (current.windSpeed || 0) >= 20) {
        const ribbonCount = activeScene === 'windy' ? 4 : 2;
        for (let i = 0; i < ribbonCount; i++) {
          const curvePts = [];
          for (let s = 0; s <= 18; s++) {
            const p = s / 18;
            const angle = p * Math.PI * 1.4 + i * 1.4;
            const rad = 1.65 + (i % 2) * 0.45 + Math.sin(p * Math.PI) * 0.25;
            curvePts.push(new THREE.Vector3(Math.cos(angle) * rad, -0.35 + i * 0.36 + Math.sin(p * Math.PI * 2) * 0.16, Math.sin(angle) * rad));
          }
          const tube = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 40, 0.022, 8, false),
            new THREE.MeshBasicMaterial({
              color: isDark ? 0xbfd1e8 : 0x3b4d63,
              transparent: true,
              opacity: activeScene === 'windy' ? 0.52 : 0.28,
            })
          );
          tube.userData = { speed: 0.55 + i * 0.18 };
          windRibbons.push(tube);
          root.add(tube);
        }
      }
    }

    // Pointer orbit interactions
    const dom = renderer.domElement;
    const onPointerDown = (e) => {
      orbitRef.current.dragging = true;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
    };
    const onPointerMove = (e) => {
      if (!orbitRef.current.dragging) return;
      const dx = e.clientX - orbitRef.current.lastX;
      const dy = e.clientY - orbitRef.current.lastY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.yaw -= dx * 0.008;
      orbitRef.current.pitch = Math.max(-0.55, Math.min(0.85, orbitRef.current.pitch + dy * 0.006));
    };
    const onPointerUp = () => {
      orbitRef.current.dragging = false;
    };
    const onWheel = (e) => {
      e.preventDefault();
      orbitRef.current.zoom = Math.max(4.4, Math.min(9.5, orbitRef.current.zoom + e.deltaY * 0.004));
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => {
      if (!host) return;
      const nw = host.clientWidth || 640;
      const nh = host.clientHeight || 360;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    resizeObserver.observe(host);

    let raf = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    function animate(now) {
      raf = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      if (autoRotateRef.current && !orbitRef.current.dragging) {
        orbitRef.current.yaw += dt * (activeScene === 'globe' ? 0.24 : 0.14);
      }

      const { yaw, pitch, zoom } = orbitRef.current;
      camera.position.x = Math.sin(yaw) * Math.cos(pitch) * zoom;
      camera.position.z = Math.cos(yaw) * Math.cos(pitch) * zoom;
      camera.position.y = Math.sin(pitch) * zoom + 0.35;
      camera.lookAt(0, -0.05, 0);

      // Float motion
      root.position.y = Math.sin(elapsed * 1.15) * (activeScene === 'globe' ? 0.06 : 0.09);

      if (sunGroup) {
        sunGroup.rotation.y += dt * 0.25;
        sunGroup.children[1].rotation.z += dt * 0.35;
        sunGroup.children[2].rotation.y -= dt * 0.28;
      }
      if (moonGroup) {
        moonGroup.rotation.y += dt * 0.16;
      }
      if (starPoints) {
        starPoints.rotation.y += dt * 0.015;
      }
      if (globeGroup) {
        const atmo = globeGroup.getObjectByName('atmo');
        if (atmo) atmo.rotation.y += dt * 0.08;
        const pulse = globeGroup.getObjectByName('pinPulse');
        if (pulse) {
          const s = 1 + 0.48 * (0.5 + 0.5 * Math.sin(elapsed * 3.8));
          pulse.scale.set(s, s, 1);
          pulse.material.opacity = 0.85 - (s - 1) * 1.1;
        }
      }

      for (const c of clouds) {
        c.position.x = c.userData.baseX + Math.sin(elapsed * 0.55 + c.userData.phase) * 0.16;
        c.position.y = c.userData.baseY + Math.cos(elapsed * 0.8 + c.userData.phase) * 0.05;
      }

      if (rainPoints) {
        const arr = rainPoints.geometry.attributes.position.array;
        const speed = activeScene === 'thunderstorm' ? 4.4 : 3.2;
        for (let i = 0; i < arr.length; i += 6) {
          arr[i + 1] -= dt * speed;
          arr[i + 4] -= dt * speed;
          arr[i] -= dt * 0.35;
          arr[i + 3] -= dt * 0.35;
          if (arr[i + 1] < -0.95) {
            const x = (Math.random() - 0.5) * 3.1;
            const z = (Math.random() - 0.5) * 2.4;
            arr[i] = x;
            arr[i + 1] = 0.96;
            arr[i + 2] = z;
            arr[i + 3] = x - 0.04;
            arr[i + 4] = 0.74;
            arr[i + 5] = z;
          }
        }
        rainPoints.geometry.attributes.position.needsUpdate = true;
      }

      for (const r of ripples) {
        r.userData.phase = (r.userData.phase + dt * 0.95) % 1;
        const sc = 0.4 + r.userData.phase * 2.3;
        r.scale.set(sc, sc, 1);
        r.material.opacity = (1 - r.userData.phase) * 0.52;
      }

      if (snowPoints) {
        const arr = snowPoints.geometry.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i + 1] -= dt * 0.58;
          arr[i] += Math.sin(elapsed * 1.4 + i) * dt * 0.14;
          if (arr[i + 1] < -0.95) {
            arr[i + 1] = 1.15;
            arr[i] = (Math.random() - 0.5) * 3.4;
          }
        }
        snowPoints.geometry.attributes.position.needsUpdate = true;
      }

      for (const w of windRibbons) {
        w.rotation.y += dt * w.userData.speed;
      }

      if (bolt) {
        const flashCycle = elapsed % 3.8;
        if (flashCycle > 2.9 && flashCycle < 3.08) {
          bolt.material.opacity = 1;
          flashLight.intensity = 3.6;
        } else if (flashCycle > 3.16 && flashCycle < 3.26) {
          bolt.material.opacity = 0.85;
          flashLight.intensity = 2.4;
        } else {
          bolt.material.opacity = 0;
          flashLight.intensity = 0;
        }
      }

      renderer.render(scene, camera);
    }

    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
    };
  }, [activeScene, isDark, location.latitude, location.longitude, webglFailed, current.windSpeed]);

  const activeLabel = WEATHER_SCENES.find((s) => s.id === activeScene)?.label || 'Live Model';

  return (
    <section
      className={`mono-card stage-card ${expanded ? 'is-expanded' : ''}`}
      aria-label="Interactive 3D weather model viewport"
    >
      <div className="stage-hud-top">
        <div className="stage-hud-chip">
          {activeScene === 'globe' ? <Globe size={14} /> : <Compass size={14} />}
          <span>3D · {activeLabel}</span>
          {sceneMode === 'auto' && <span className="mono" style={{ opacity: 0.65 }}>(Auto)</span>}
        </div>
        <div className="stage-hud-actions">
          <button
            type="button"
            className={`stage-hud-btn ${autoRotate ? 'is-active' : ''}`}
            onClick={() => setAutoRotate((v) => !v)}
            title={autoRotate ? 'Pause rotation' : 'Resume rotation'}
            aria-label={autoRotate ? 'Pause 3D rotation' : 'Resume 3D rotation'}
          >
            {autoRotate ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button
            type="button"
            className="stage-hud-btn"
            onClick={handleResetView}
            title="Reset camera angle"
            aria-label="Reset camera angle"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      <div className="scene-canvas-host" ref={hostRef}>
        {webglFailed && (
          <FallbackCanvasScene
            sceneType={activeScene}
            isDark={isDark}
            autoRotate={autoRotate}
            windSpeed={current.windSpeed}
          />
        )}
      </div>

      <div className="stage-hud-bottom">
        <div className="stage-telemetry-strip">
          <div className="stage-stat">
            <span className="stage-stat-label">Wind Vector</span>
            <span className="stage-stat-value mono">
              {getCompassDir(current.windDir)} · {formatWind(current.windSpeed, unit)}
            </span>
          </div>
          <div className="stage-stat">
            <span className="stage-stat-label">Cloud Layer</span>
            <span className="stage-stat-value mono">{current.cloudCover ?? 0}%</span>
          </div>
          <div className="stage-stat">
            <span className="stage-stat-label">Visibility</span>
            <span className="stage-stat-value mono">{formatVisibility(current.visibility, unit)}</span>
          </div>
          <div className="stage-stat">
            <span className="stage-stat-label">Pressure</span>
            <span className="stage-stat-value mono">{formatPressure(current.pressure, unit)}</span>
          </div>
        </div>

        <div className="scene-selector-rail" role="tablist" aria-label="Select 3D weather model">
          {WEATHER_SCENES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={sceneMode === s.id}
              className={`scene-pill ${sceneMode === s.id ? 'is-active' : ''}`}
              onClick={() => onSceneModeChange(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
