"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export type CameraPreset = "hero" | "overhead" | "bundle";
export type RaceState = "idle" | "racing" | "settled";

interface WinterBeaconSceneProps {
  cameraPreset: CameraPreset;
  raceState: RaceState;
  winner: "harshit" | "prasanna" | null;
}

// Pre-allocated objects for zero GC inside animation loop
const _targetCam = new THREE.Vector3();
const _lookAt = new THREE.Vector3(0, 1.05, 0);
const _colCobalt = new THREE.Color("#2563EB");
const _colSky = new THREE.Color("#38BDF8");
const _colSlate = new THREE.Color("#94A3B8");
const _colRose = new THREE.Color("#E11D48");
const _colIdleCarL = new THREE.Color("#64748B");
const _colIdleCarR = new THREE.Color("#475569");

const PRESET_POS: Record<CameraPreset, [number, number, number]> = {
  hero: [0.35, 3.95, 8.55],
  overhead: [0, 9.2, 3.6],
  bundle: [2.15, 2.15, 3.65],
};

function makeDialTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, 1024, 1024);

  const cx = 512;
  const cy = 512;

  // Radial ceramic rings
  ctx.strokeStyle = "rgba(15, 23, 42, 0.12)";
  ctx.lineWidth = 3;
  [180, 290, 395, 455].forEach((r) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Compass ticks
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const r0 = isMajor ? 415 : 430;
    const r1 = 448;
    ctx.strokeStyle = isMajor ? "rgba(15, 23, 42, 0.35)" : "rgba(15, 23, 42, 0.14)";
    ctx.lineWidth = isMajor ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Etched dial text
  ctx.save();
  ctx.translate(cx, cy + 340);
  ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
  ctx.font = "600 22px monospace";
  ctx.textAlign = "center";
  ctx.fillText("HAUZ KHAS HUB · BUNDLE #101", 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function makeLampMetalTexture(
  baseHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  let seed = 909;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle brushed anodized grain
  for (let i = 0; i < 600; i++) {
    const y = rand() * 256;
    ctx.strokeStyle =
      rand() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.09)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

function makeLensTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.55, "#bae6fd");
  grad.addColorStop(1, "#3b82f6");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Concentric Fresnel glass ribs
  ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
  ctx.lineWidth = 2;
  [28, 52, 76, 100, 118].forEach((r) => {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function makeGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  // Rich soil & turf base
  ctx.fillStyle = "#335726";
  ctx.fillRect(0, 0, 512, 512);

  // Deterministic pseudo-random helper
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Organic turf mottling
  const turfColors = ["#27441d", "#3d682d", "#4c7c37", "#5b8e42", "#2b4d1f"];
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = turfColors[Math.floor(rand() * turfColors.length)];
    ctx.globalAlpha = 0.28 + rand() * 0.35;
    ctx.beginPath();
    ctx.arc(rand() * 512, rand() * 512, 4 + rand() * 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine grass blade strokes
  const bladeColors = ["#497a34", "#609446", "#73a954", "#375e27", "#84b866"];
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const len = 6 + rand() * 12;
    const ang = -Math.PI / 2 + (rand() - 0.5) * 0.7;
    ctx.strokeStyle = bladeColors[Math.floor(rand() * bladeColors.length)];
    ctx.globalAlpha = 0.45 + rand() * 0.45;
    ctx.lineWidth = 1 + rand() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = anisotropy;
  return tex;
}

function createGrassBladeGeometry(): THREE.BufferGeometry {
  // Tapered, slightly curved 3D blade (4 segments, 9 vertices)
  const w0 = 0.022;
  const h = 0.14;
  const positions = new Float32Array([
    -w0, 0, 0,
    w0, 0, 0,
    -w0 * 0.75, h * 0.35, 0.008,
    w0 * 0.75, h * 0.35, 0.008,
    -w0 * 0.4, h * 0.72, 0.024,
    w0 * 0.4, h * 0.72, 0.024,
    0, h, 0.048,
  ]);
  const indices = [
    0, 1, 2, 1, 3, 2,
    2, 3, 4, 3, 5, 4,
    4, 5, 6,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeWoolTexture(
  baseHex: string,
  stripeHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Woven crosshatch
  ctx.strokeStyle = stripeHex;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 2;
  for (let i = 0; i < 256; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = anisotropy;
  return tex;
}

function makeShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(128, 128, 20, 128, 128, 128);
  grad.addColorStop(0, "rgba(15, 23, 42, 0.24)");
  grad.addColorStop(0.6, "rgba(15, 23, 42, 0.09)");
  grad.addColorStop(1, "rgba(15, 23, 42, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface VehicleRig {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  wheels: THREE.Mesh[];
}

function makeLabelTexture(
  headline: string,
  subline: string,
  bgHex: string,
  borderHex: string,
  textHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, 1024, 384);

  // Rounded speech pill with pointer triangle (2x HiDPI)
  const x = 40;
  const y = 24;
  const w = 944;
  const h = 264;
  const r = 52;

  ctx.fillStyle = bgHex;
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 8;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(512 + 34, y + h);
  ctx.lineTo(512, y + h + 46);
  ctx.lineTo(512 - 34, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = textHex;
  ctx.font = "800 72px system-ui, -apple-system, sans-serif";
  ctx.fillText(headline, 512, 138);

  ctx.globalAlpha = 0.92;
  ctx.font = "600 44px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(subline, 512, 222);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createVehicle(
  kind: "hatchback" | "suv",
  initialColor: string,
  facingRight: boolean,
): VehicleRig {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: initialColor,
    metalness: 0.35,
    roughness: 0.38,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: "#0f172a",
    roughness: 0.12,
    metalness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: "#38BDF8",
    emissive: "#0284C7",
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    roughness: 0.78,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: "#cbd5e1",
    metalness: 0.8,
    roughness: 0.25,
  });

  const length = kind === "suv" ? 1.24 : 1.06;
  const hullHeight = kind === "suv" ? 0.32 : 0.26;
  const cabinLen = kind === "suv" ? 0.76 : 0.6;
  const dir = facingRight ? 1 : -1;

  const trimMat = new THREE.MeshStandardMaterial({
    color: "#0f172a",
    roughness: 0.55,
    metalness: 0.2,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: "#e2e8f0",
    metalness: 0.88,
    roughness: 0.18,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: "#fb7185",
    emissive: "#e11d48",
    emissiveIntensity: 0.95,
  });

  // Main body hull
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(length, hullHeight, 0.6),
    bodyMat,
  );
  hull.position.y = 0.24;
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Front & rear bumpers
  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.1, 0.62),
    trimMat,
  );
  frontBumper.position.set(dir * (length / 2 + 0.015), 0.14, 0);
  group.add(frontBumper);

  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.1, 0.62),
    trimMat,
  );
  rearBumper.position.set(-dir * (length / 2 + 0.012), 0.14, 0);
  group.add(rearBumper);

  // Front grille slats
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.1, 0.28),
    chromeMat,
  );
  grille.position.set(dir * (length / 2 + 0.012), 0.22, 0);
  group.add(grille);

  // License plates (front & rear)
  const plateMat = new THREE.MeshStandardMaterial({
    color: "#f8fafc",
    roughness: 0.4,
  });
  [dir, -dir].forEach((side) => {
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.015, 0.05, 0.14),
      plateMat,
    );
    plate.position.set(side * (length / 2 + 0.042), 0.15, 0);
    group.add(plate);
  });

  // Side door handles & trim strips
  [-0.305, 0.305].forEach((zSide) => {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(length * 0.64, 0.022, 0.015),
      trimMat,
    );
    strip.position.set(0, 0.2, zSide);
    group.add(strip);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.018, 0.02),
      chromeMat,
    );
    handle.position.set(-dir * 0.06, 0.28, zSide);
    group.add(handle);
  });

  // Glass cabin
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(cabinLen, 0.24, 0.5),
    glassMat,
  );
  cabin.position.set(-dir * 0.05, 0.49, 0);
  cabin.castShadow = true;
  group.add(cabin);

  // Side-view mirrors
  [-0.31, 0.31].forEach((zSide) => {
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.045, 0.075),
      bodyMat,
    );
    mirror.position.set(dir * (cabinLen * 0.36), 0.4, zSide);
    group.add(mirror);
  });

  // Painted roof cap
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(cabinLen - 0.06, 0.04, 0.48),
    bodyMat,
  );
  roof.position.set(-dir * 0.05, 0.62, 0);
  group.add(roof);

  // SUV roof rack rails
  if (kind === "suv") {
    [-0.19, 0.19].forEach((zRail) => {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(cabinLen - 0.12, 0.025, 0.025),
        chromeMat,
      );
      rail.position.set(-dir * 0.05, 0.655, zRail);
      group.add(rail);
    });
  }

  // Roof rescue beacon bar
  const beacon = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.06, 0.32),
    beaconMat,
  );
  beacon.position.set(-dir * 0.05, 0.68, 0);
  group.add(beacon);

  // Headlights (front) & Taillights (rear)
  const headMat = new THREE.MeshStandardMaterial({
    color: "#fef08a",
    emissive: "#fde047",
    emissiveIntensity: 0.95,
  });
  const frontX = dir * (length / 2 + 0.014);
  const rearX = -dir * (length / 2 + 0.014);
  [-0.2, 0.2].forEach((zOff) => {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.068, 0.12),
      headMat,
    );
    hl.position.set(frontX, 0.26, zOff);
    group.add(hl);

    const tl = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.06, 0.11),
      tailMat,
    );
    tl.position.set(rearX, 0.26, zOff);
    group.add(tl);
  });

  // 4 grounded wheels with metallic rims & spoke accents
  const wheelGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.095, 24);
  wheelGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.1, 16);
  hubGeo.rotateX(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.12, 0.018, 0.105);

  const wheels: THREE.Mesh[] = [];
  const wx = length * 0.31;
  [
    [-wx, 0.3],
    [wx, 0.3],
    [-wx, -0.3],
    [wx, -0.3],
  ].forEach(([x, z]) => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(x, 0.135, z);
    w.castShadow = true;
    const h = new THREE.Mesh(hubGeo, hubMat);
    const s1 = new THREE.Mesh(spokeGeo, trimMat);
    const s2 = new THREE.Mesh(spokeGeo, trimMat);
    s2.rotation.z = Math.PI / 2;
    w.add(h, s1, s2);
    group.add(w);
    wheels.push(w);
  });

  return { group, bodyMat, beaconMat, wheels };
}

export function WinterBeaconScene({
  cameraPreset,
  raceState,
  winner,
}: WinterBeaconSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const stateRef = useRef({ cameraPreset, raceState, winner });
  useEffect(() => {
    stateRef.current = { cameraPreset, raceState, winner };
  }, [cameraPreset, raceState, winner]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      const t = setTimeout(() => setWebglError(true), 0);
      return () => clearTimeout(t);
    }

    const gl = renderer.getContext();
    let isSoftware = false;
    try {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        const ren = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
        isSoftware = /swiftshader|llvmpipe|software/i.test(ren);
      }
    } catch {
      isSoftware = false;
    }

    let viewW = container.clientWidth || 640;
    let viewH = container.clientHeight || 480;
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(viewW, viewH, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "pan-y";
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftware;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xf4f7fb, 0.032);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(40, viewW / viewH, 0.1, 60);
    camera.position.set(...PRESET_POS.hero);

    // Bright Nordic Daylight Studio Lighting (natural soft fill)
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.4);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6e8, 1.85);
    keyLight.position.set(5.5, 9.5, 5.2);
    keyLight.castShadow = !isSoftware;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -6.5;
    keyLight.shadow.camera.right = 6.5;
    keyLight.shadow.camera.top = 6.5;
    keyLight.shadow.camera.bottom = -6.5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbfdbfe, 1.05);
    rimLight.position.set(-6, 5.5, -5.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.5);
    fillLight.position.set(-4.5, 3.2, 5.5);
    scene.add(fillLight);

    const beaconPoint = new THREE.PointLight(0x60a5fa, 0.65, 10, 1.8);
    beaconPoint.position.set(0, 3.05, 0);
    scene.add(beaconPoint);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    // 1. Frost Ceramic Plinth + Contact Shadow + Tracks
    const shadowTex = makeShadowTexture();
    textures.push(shadowTex);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    materials.push(shadowPlaneMat);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(10.5, 10.5),
      shadowPlaneMat,
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.27;
    geometries.push(shadowPlane.geometry);
    scene.add(shadowPlane);

    const dialTex = makeDialTexture(maxAniso);
    textures.push(dialTex);

    const plinthSideMat = new THREE.MeshStandardMaterial({
      color: "#e2e8f0",
      roughness: 0.45,
      metalness: 0.1,
    });
    const plinthTopMat = new THREE.MeshStandardMaterial({
      map: dialTex,
      roughness: 0.35,
      metalness: 0.05,
    });
    materials.push(plinthSideMat, plinthTopMat);

    const plinthGeo = new THREE.CylinderGeometry(3.85, 4.18, 0.28, 64);
    geometries.push(plinthGeo);
    const plinth = new THREE.Mesh(plinthGeo, [
      plinthSideMat,
      plinthTopMat,
      plinthSideMat,
    ]);
    plinth.position.y = -0.14;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const collarMat = new THREE.MeshStandardMaterial({
      color: "#cbd5e1",
      metalness: 0.85,
      roughness: 0.25,
    });
    materials.push(collarMat);
    const collarGeo = new THREE.TorusGeometry(3.86, 0.035, 12, 72);
    collarGeo.rotateX(Math.PI / 2);
    geometries.push(collarGeo);
    const collar = new THREE.Mesh(collarGeo, collarMat);
    collar.position.y = 0.005;
    scene.add(collar);

    // Full procedural grass coverage across the entire plinth (r = 0 to 3.82)
    const grassTex = makeGrassTexture(maxAniso);
    textures.push(grassTex);
    const grassTurfMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.92,
      metalness: 0.0,
    });
    materials.push(grassTurfMat);

    const turfDiscGeo = new THREE.CircleGeometry(3.82, 64);
    turfDiscGeo.rotateX(-Math.PI / 2);
    geometries.push(turfDiscGeo);
    const turfDisc = new THREE.Mesh(turfDiscGeo, grassTurfMat);
    turfDisc.position.y = 0.006;
    turfDisc.receiveShadow = true;
    scene.add(turfDisc);

    // 3D Instanced grass blades scattered densely across the entire platform
    const bladeGeo = createGrassBladeGeometry();
    geometries.push(bladeGeo);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    materials.push(bladeMat);

    const maxBlades = 4200;
    const grassMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, maxBlades);
    grassMesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const bladePalette = [
      new THREE.Color("#3b6b2b"),
      new THREE.Color("#4d8037"),
      new THREE.Color("#5f9446"),
      new THREE.Color("#2e5423"),
      new THREE.Color("#70a354"),
    ];

    let gSeed = 4242;
    const gRand = () => {
      gSeed = (gSeed * 16807) % 2147483647;
      return (gSeed - 1) / 2147483646;
    };

    let placed = 0;
    for (let i = 0; i < 6500 && placed < maxBlades; i++) {
      const r = Math.sqrt(gRand()) * 3.74;
      const theta = gRand() * Math.PI * 2;
      const gx = Math.cos(theta) * r;
      const gz = Math.sin(theta) * r;

      // Keep only the bundle pallet and lamp base clear; grass covers car paths too
      const onBundle = Math.abs(gx) < 0.62 && Math.abs(gz) < 0.48;
      const onLampBase = gz < -1.28 && Math.abs(gx) < 0.42;
      if (onBundle || onLampBase) continue;

      dummy.position.set(gx, 0.006, gz);
      dummy.rotation.set(
        (gRand() - 0.5) * 0.28,
        gRand() * Math.PI * 2,
        (gRand() - 0.5) * 0.24,
      );
      const scale = 0.65 + gRand() * 0.8;
      dummy.scale.set(scale, scale * (0.8 + gRand() * 0.55), scale);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(placed, dummy.matrix);
      grassMesh.setColorAt(
        placed,
        bladePalette[Math.floor(gRand() * bladePalette.length)],
      );
      placed++;
    }
    grassMesh.count = placed;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    scene.add(grassMesh);

    // Subtle approach guide strips flush in the grass
    const stripMat = new THREE.MeshStandardMaterial({
      color: "#38BDF8",
      emissive: "#0284C7",
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    materials.push(stripMat);

    [-2.15, 2.15].forEach((tx) => {
      const sGeo = new THREE.BoxGeometry(2.35, 0.014, 0.04);
      geometries.push(sGeo);
      const strip = new THREE.Mesh(sGeo, stripMat);
      strip.position.set(tx, 0.008, 0);
      scene.add(strip);
    });

    // 2. Anodized Streetlamp Gantry (textured brushed metal + Fresnel lens)
    const mastTex = makeLampMetalTexture("#1e293b", maxAniso);
    const hoodTex = makeLampMetalTexture("#94a3b8", maxAniso);
    const lensTex = makeLensTexture(maxAniso);
    textures.push(mastTex, hoodTex, lensTex);

    const gantryMat = new THREE.MeshStandardMaterial({
      map: mastTex,
      metalness: 0.65,
      roughness: 0.42,
    });
    const hoodMat = new THREE.MeshStandardMaterial({
      map: hoodTex,
      metalness: 0.78,
      roughness: 0.3,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      map: lensTex,
      emissive: "#2563eb",
      emissiveIntensity: 0.85,
      roughness: 0.18,
    });
    materials.push(gantryMat, hoodMat, lensMat);

    const baseGeo = new THREE.CylinderGeometry(0.24, 0.34, 0.18, 8);
    const mastGeo = new THREE.CylinderGeometry(0.055, 0.088, 2.95, 16);
    geometries.push(baseGeo, mastGeo);
    const lampBase = new THREE.Mesh(baseGeo, gantryMat);
    lampBase.position.set(0, 0.09, -1.65);
    lampBase.castShadow = true;
    const mast = new THREE.Mesh(mastGeo, gantryMat);
    mast.position.set(0, 1.52, -1.65);
    mast.castShadow = true;
    scene.add(lampBase, mast);

    // 8 base flange mounting bolts
    const flangeBoltGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.035, 6);
    geometries.push(flangeBoltGeo);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = new THREE.Mesh(flangeBoltGeo, hoodMat);
      b.position.set(Math.cos(a) * 0.27, 0.03, -1.65 + Math.sin(a) * 0.27);
      scene.add(b);
    }

    // Junction access hatch on lower mast
    const hatchGeo = new THREE.BoxGeometry(0.11, 0.26, 0.05);
    geometries.push(hatchGeo);
    const hatch = new THREE.Mesh(hatchGeo, hoodMat);
    hatch.position.set(0, 0.55, -1.56);
    scene.add(hatch);

    // Dual collar rings on mast
    [0.95, 2.1].forEach((cy) => {
      const rGeo = new THREE.TorusGeometry(0.085, 0.018, 10, 24);
      rGeo.rotateX(Math.PI / 2);
      geometries.push(rGeo);
      const rMesh = new THREE.Mesh(rGeo, hoodMat);
      rMesh.position.set(0, cy, -1.65);
      scene.add(rMesh);
    });

    // Curved cantilevered arm
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 2.95, -1.65),
      new THREE.Vector3(0, 3.45, -1.15),
      new THREE.Vector3(0, 3.35, -0.35),
      new THREE.Vector3(0, 3.18, 0),
    ]);
    const armGeo = new THREE.TubeGeometry(armCurve, 24, 0.045, 12, false);
    geometries.push(armGeo);
    const arm = new THREE.Mesh(armGeo, gantryMat);
    arm.castShadow = true;
    scene.add(arm);

    // Beveled aluminum hood + top cooling fins
    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(-0.34, -0.2);
    hoodShape.lineTo(0.34, -0.2);
    hoodShape.lineTo(0.34, 0.2);
    hoodShape.lineTo(-0.34, 0.2);
    hoodShape.closePath();
    const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    hoodGeo.rotateX(Math.PI / 2);
    geometries.push(hoodGeo);
    const hood = new THREE.Mesh(hoodGeo, hoodMat);
    hood.position.set(0, 3.18, 0);
    hood.castShadow = true;
    scene.add(hood);

    const finGeo = new THREE.BoxGeometry(0.46, 0.02, 0.28);
    geometries.push(finGeo);
    [3.22, 3.255].forEach((fy) => {
      const fin = new THREE.Mesh(finGeo, gantryMat);
      fin.position.set(0, fy, 0);
      scene.add(fin);
    });

    const lensGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.04, 24);
    geometries.push(lensGeo);
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(0, 3.06, 0);
    scene.add(lens);

    // Translucent ShaderMaterial cone beam (soft natural falloff)
    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(0x3b82f6) },
        uOpacity: { value: 0.11 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float fade = smoothstep(0.0, 0.9, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
          gl_FragColor = vec4(uColor, fade * uOpacity);
        }
      `,
    });
    materials.push(beamMat);
    const beamGeo = new THREE.CylinderGeometry(0.18, 1.35, 3.0, 32, 1, true);
    geometries.push(beamGeo);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 1.54, 0);
    scene.add(beam);

    // 3. Bundle #101 (wooden pallet + 3 wool blankets + fringe + straps + tag)
    const bundleGroup = new THREE.Group();

    // Slatted wooden shipping pallet under the blankets
    const woodMat = new THREE.MeshStandardMaterial({
      color: "#a16207",
      roughness: 0.88,
      metalness: 0.02,
    });
    materials.push(woodMat);
    [-0.28, 0, 0.28].forEach((pz) => {
      const slatGeo = new THREE.BoxGeometry(1.04, 0.035, 0.16);
      geometries.push(slatGeo);
      const slat = new THREE.Mesh(slatGeo, woodMat);
      slat.position.set(0, 0.05, pz);
      slat.castShadow = true;
      slat.receiveShadow = true;
      bundleGroup.add(slat);
    });
    [-0.4, 0.4].forEach((rx) => {
      const runnerGeo = new THREE.BoxGeometry(0.1, 0.035, 0.74);
      geometries.push(runnerGeo);
      const runner = new THREE.Mesh(runnerGeo, woodMat);
      runner.position.set(rx, 0.018, 0);
      runner.castShadow = true;
      bundleGroup.add(runner);
    });

    const blanketColors = [
      ["#1e3a5f", "#3b82f6"],
      ["#334155", "#94a3b8"],
      ["#2563eb", "#93c5fd"],
    ];

    const cushionShape = new THREE.Shape();
    cushionShape.moveTo(-0.46, -0.32);
    cushionShape.lineTo(0.46, -0.32);
    cushionShape.lineTo(0.46, 0.32);
    cushionShape.lineTo(-0.46, 0.32);
    cushionShape.closePath();

    blanketColors.forEach(([base, stripe], idx) => {
      const tex = makeWoolTexture(base, stripe, maxAniso);
      textures.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.92,
        metalness: 0.02,
      });
      materials.push(mat);

      const cGeo = new THREE.ExtrudeGeometry(cushionShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.035,
        bevelSize: 0.035,
        bevelSegments: 3,
      });
      cGeo.rotateX(Math.PI / 2);
      geometries.push(cGeo);

      const cushion = new THREE.Mesh(cGeo, mat);
      cushion.position.set(
        idx === 1 ? 0.03 : idx === 2 ? -0.02 : 0,
        0.24 + idx * 0.19,
        0,
      );
      cushion.rotation.y = (idx - 1) * 0.06;
      cushion.castShadow = true;
      cushion.receiveShadow = true;
      bundleGroup.add(cushion);
    });

    // Tension straps, dual buckles & hanging luggage tag
    const strapMat = new THREE.MeshStandardMaterial({
      color: "#0f172a",
      roughness: 0.55,
    });
    const tagMat = new THREE.MeshStandardMaterial({
      color: "#fef3c7",
      roughness: 0.6,
    });
    materials.push(strapMat, tagMat);

    [-0.24, 0.24].forEach((sx) => {
      const stGeo = new THREE.BoxGeometry(0.055, 0.62, 0.74);
      geometries.push(stGeo);
      const strap = new THREE.Mesh(stGeo, strapMat);
      strap.position.set(sx, 0.38, 0);
      bundleGroup.add(strap);

      const buckleGeo = new THREE.BoxGeometry(0.08, 0.035, 0.09);
      geometries.push(buckleGeo);
      const buckle = new THREE.Mesh(buckleGeo, collarMat);
      buckle.position.set(sx, 0.695, 0);
      bundleGroup.add(buckle);
    });

    // Central clasp plate
    const claspGeo = new THREE.BoxGeometry(0.2, 0.04, 0.15);
    geometries.push(claspGeo);
    const clasp = new THREE.Mesh(claspGeo, collarMat);
    clasp.position.set(0, 0.695, 0);
    bundleGroup.add(clasp);

    // Hanging shipping tag on front strap
    const tagGeo = new THREE.BoxGeometry(0.14, 0.18, 0.015);
    geometries.push(tagGeo);
    const tag = new THREE.Mesh(tagGeo, tagMat);
    tag.position.set(0.24, 0.48, 0.38);
    tag.rotation.z = 0.12;
    bundleGroup.add(tag);

    scene.add(bundleGroup);

    // Expanding cobalt shockwave ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    materials.push(ringMat);
    const ringGeo = new THREE.RingGeometry(0.7, 0.85, 48);
    ringGeo.rotateX(-Math.PI / 2);
    geometries.push(ringGeo);
    const shockwave = new THREE.Mesh(ringGeo, ringMat);
    shockwave.position.y = 0.03;
    scene.add(shockwave);

    // 4. Two Volunteer Vehicles
    const leftCar = createVehicle("hatchback", "#64748B", true);
    leftCar.group.position.set(-2.95, 0, 0);
    scene.add(leftCar.group);

    const rightCar = createVehicle("suv", "#475569", false);
    rightCar.group.position.set(2.95, 0, 0);
    scene.add(rightCar.group);

    // Playful 3D floating badges above each car
    const winTex = makeLabelTexture(
      "Dibs! #101 locked",
      "200 OK · 45m lease",
      "#2563EB",
      "#ffffff",
      "#ffffff",
      maxAniso,
    );
    const loseTex = makeLabelTexture(
      "Too slow! 409",
      "Already claimed",
      "#FFF1F2",
      "#E11D48",
      "#BE123C",
      maxAniso,
    );
    textures.push(winTex, loseTex);

    const leftSpriteMat = new THREE.SpriteMaterial({
      map: winTex,
      transparent: true,
      opacity: 0,
      depthTest: false,
    });
    const rightSpriteMat = new THREE.SpriteMaterial({
      map: loseTex,
      transparent: true,
      opacity: 0,
      depthTest: false,
    });
    materials.push(leftSpriteMat, rightSpriteMat);

    const leftSprite = new THREE.Sprite(leftSpriteMat);
    leftSprite.scale.set(1.85, 0.7, 1);
    leftSprite.position.set(0, 1.22, 0);
    leftSprite.renderOrder = 10;
    leftCar.group.add(leftSprite);

    const rightSprite = new THREE.Sprite(rightSpriteMat);
    rightSprite.scale.set(1.85, 0.7, 1);
    rightSprite.position.set(0, 1.22, 0);
    rightSprite.renderOrder = 10;
    rightCar.group.add(rightSprite);

    // 5. Drifting Snow (120 soft #93c5fd points)
    const snowCount = 120;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 11;
      snowPos[i * 3 + 1] = Math.random() * 6 + 0.3;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 11;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
    geometries.push(snowGeo);
    const snowMat = new THREE.PointsMaterial({
      color: 0x93c5fd,
      size: 0.055,
      transparent: true,
      opacity: 0.65,
    });
    materials.push(snowMat);
    const snow = new THREE.Points(snowGeo, snowMat);
    scene.add(snow);

    // Pointer parallax & drag orbit
    let orbitYaw = 0;
    let pointerX = 0;
    let pointerY = 0;
    let dragging = false;
    let lastClientX = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastClientX = e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      if (dragging) {
        const dx = e.clientX - lastClientX;
        lastClientX = e.clientX;
        orbitYaw += dx * 0.007;
      }
    };
    const onPointerUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        if (!container) return;
        const nw = container.clientWidth;
        const nh = container.clientHeight;
        if (!nw || !nh || (nw === viewW && nh === viewH)) return;
        viewW = nw;
        viewH = nh;
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh, false);
      });
    });
    ro.observe(container);

    // Animation loop state
    let rafId = 0;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let lastTime = performance.now();
    let shockProgress = 0;
    let prevRaceState: RaceState = "idle";
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const tick = (nowMs: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, (nowMs - lastTime) / 1000);
      lastTime = nowMs;

      const { cameraPreset: preset, raceState: rState, winner: win } =
        stateRef.current;

      if (rState !== prevRaceState) {
        if (rState === "settled") {
          shockProgress = 0.01;
        } else {
          shockProgress = 0;
        }
        prevRaceState = rState;
      }

      // Smoothly damped target X positions (never teleports)
      let leftGoal = -2.95;
      let rightGoal = 2.95;

      if (rState === "racing") {
        leftGoal = -1.55;
        rightGoal = 1.55;
      } else if (rState === "settled" && win) {
        leftGoal = win === "harshit" ? -1.24 : -1.95;
        rightGoal = win === "prasanna" ? 1.24 : 1.95;
      }

      const dampLambda = rState === "idle" ? 7.5 : 6.5;
      const nextLX = THREE.MathUtils.damp(
        leftCar.group.position.x,
        leftGoal,
        dampLambda,
        dt,
      );
      const nextRX = THREE.MathUtils.damp(
        rightCar.group.position.x,
        rightGoal,
        dampLambda,
        dt,
      );
      const wheelSpinL = (leftCar.group.position.x - nextLX) * 6;
      const wheelSpinR = (rightCar.group.position.x - nextRX) * 6;
      leftCar.group.position.x = nextLX;
      rightCar.group.position.x = nextRX;
      leftCar.wheels.forEach((w) => (w.rotation.z += wheelSpinL));
      rightCar.wheels.forEach((w) => (w.rotation.z += wheelSpinR));

      // Semantic colors
      if (rState === "settled" && win) {
        const hWon = win === "harshit";
        leftCar.bodyMat.color.lerp(hWon ? _colCobalt : _colSlate, 0.14);
        leftCar.beaconMat.color.lerp(hWon ? _colCobalt : _colRose, 0.14);
        leftCar.beaconMat.emissive.lerp(hWon ? _colCobalt : _colRose, 0.14);

        rightCar.bodyMat.color.lerp(!hWon ? _colCobalt : _colSlate, 0.14);
        rightCar.beaconMat.color.lerp(!hWon ? _colCobalt : _colRose, 0.14);
        rightCar.beaconMat.emissive.lerp(!hWon ? _colCobalt : _colRose, 0.14);

        beaconPoint.intensity = THREE.MathUtils.damp(
          beaconPoint.intensity,
          1.45,
          5,
          dt,
        );
        beamMat.uniforms.uOpacity.value = THREE.MathUtils.damp(
          beamMat.uniforms.uOpacity.value,
          0.18,
          5,
          dt,
        );
        bundleGroup.position.y = THREE.MathUtils.damp(
          bundleGroup.position.y,
          0.12 + Math.sin(nowMs * 0.003) * 0.025,
          5,
          dt,
        );

        if (shockProgress > 0 && shockProgress < 1) {
          shockProgress = Math.min(1, shockProgress + dt * 1.4);
          const s = 1 + shockProgress * 3.4;
          shockwave.scale.set(s, 1, s);
          ringMat.opacity = (1 - shockProgress) * 0.6;
        } else {
          ringMat.opacity = 0;
        }

        // Update playful car badges
        leftSpriteMat.map = hWon ? winTex : loseTex;
        rightSpriteMat.map = !hWon ? winTex : loseTex;
        leftSpriteMat.opacity = THREE.MathUtils.damp(
          leftSpriteMat.opacity,
          1,
          8,
          dt,
        );
        rightSpriteMat.opacity = THREE.MathUtils.damp(
          rightSpriteMat.opacity,
          1,
          8,
          dt,
        );
        const bob = Math.sin(nowMs * 0.005) * 0.04;
        leftSprite.position.y = 1.18 + (hWon ? bob : 0);
        rightSprite.position.y = 1.18 + (!hWon ? bob : 0);
      } else {
        leftCar.bodyMat.color.lerp(_colIdleCarL, 0.14);
        leftCar.beaconMat.color.lerp(_colSky, 0.14);
        leftCar.beaconMat.emissive.lerp(_colSky, 0.14);

        rightCar.bodyMat.color.lerp(_colIdleCarR, 0.14);
        rightCar.beaconMat.color.lerp(_colSky, 0.14);
        rightCar.beaconMat.emissive.lerp(_colSky, 0.14);

        beaconPoint.intensity = THREE.MathUtils.damp(
          beaconPoint.intensity,
          0.55,
          5,
          dt,
        );
        beamMat.uniforms.uOpacity.value = THREE.MathUtils.damp(
          beamMat.uniforms.uOpacity.value,
          0.09,
          5,
          dt,
        );
        bundleGroup.position.y = THREE.MathUtils.damp(
          bundleGroup.position.y,
          0,
          5,
          dt,
        );
        ringMat.opacity = 0;
        leftSpriteMat.opacity = THREE.MathUtils.damp(
          leftSpriteMat.opacity,
          0,
          10,
          dt,
        );
        rightSpriteMat.opacity = THREE.MathUtils.damp(
          rightSpriteMat.opacity,
          0,
          10,
          dt,
        );
      }

      // Snow drift
      if (!reducedMotion) {
        const arr = snowGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < snowCount; i++) {
          arr[i * 3 + 1] -= dt * 0.45;
          if (arr[i * 3 + 1] < 0.1) {
            arr[i * 3 + 1] = 6.2;
          }
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      // Camera damping with parallax + drag orbit + responsive aspect pull-back
      const [bx, by, bz] = PRESET_POS[preset];
      const aspectScale =
        camera.aspect < 1.18
          ? Math.min(1.65, 1.18 / Math.max(0.6, camera.aspect))
          : 1;
      const radius = Math.hypot(bx, bz) * aspectScale;
      const baseAngle = Math.atan2(bx, bz);
      const angle = baseAngle + orbitYaw + (reducedMotion ? 0 : pointerX * 0.08);
      _targetCam.set(
        Math.sin(angle) * radius,
        by * (1 + (aspectScale - 1) * 0.35) +
          (reducedMotion ? 0 : -pointerY * 0.18),
        Math.cos(angle) * radius,
      );

      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        _targetCam.x,
        5,
        dt,
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        _targetCam.y,
        5,
        dt,
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        _targetCam.z,
        5,
        dt,
      );
      camera.lookAt(_lookAt);

      renderer.render(scene, camera);

      if (isSoftware) {
        const gl2 = gl as WebGL2RenderingContext;
        if (typeof gl2.fenceSync === "function") {
          const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
          if (sync) gl2.deleteSync(sync);
        }
        timeoutId = setTimeout(() => {
          rafId = requestAnimationFrame(tick);
        }, 80);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (timeoutId) clearTimeout(timeoutId);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="flex h-[360px] flex-col items-center justify-center rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white p-6 text-center sm:h-[460px] lg:h-[520px]">
        <p className="font-mono-tabular text-xs text-[#64748B]">
          #101 · 40 Wool Blankets · Hauz Khas Hub
        </p>
        <p className="mt-2 text-base font-semibold text-[#0F172A]">
          3D preview unavailable in this browser context
        </p>
        <p className="mt-1 max-w-sm text-sm text-[#475569]">
          Use the controls below to run the concurrent claim race and inspect
          the DynamoDB conditional lock results.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="h-[360px] w-full cursor-grab active:cursor-grabbing sm:h-[460px] lg:h-[520px]"
      aria-label="Interactive 3D diorama of Bundle #101 at Hauz Khas Hub with two volunteer vehicles"
    />
  );
}
