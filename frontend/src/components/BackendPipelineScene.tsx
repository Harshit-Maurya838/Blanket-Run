"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export type FlowMode = "claim" | "shortage" | "expiry";
export type NodeFocus =
  | "overview"
  | "api"
  | "lambda"
  | "dynamo"
  | "eventbridge"
  | "remora"
  | "sns";

interface BackendPipelineSceneProps {
  mode: FlowMode;
  focusNode: NodeFocus;
  replayTrigger: number;
  onSelectNode: (node: NodeFocus) => void;
  onStepChange?: (stepIndex: number) => void;
}

// Pre-allocated module-level math objects (zero GC in animation loop)
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();
const _lookCur = new THREE.Vector3(0, 0.35, -0.1);
const _proj = new THREE.Vector3();
const _curvePos = new THREE.Vector3();

const CAM_PRESETS: Record<
  NodeFocus,
  { pos: [number, number, number]; look: [number, number, number] }
> = {
  overview: { pos: [0.15, 7.2, 13.6], look: [0, 0.35, -0.1] },
  api: { pos: [-5.6, 3.1, 4.7], look: [-5.6, 0.65, 0.55] },
  lambda: { pos: [-2.8, 3.2, 3.7], look: [-2.8, 0.65, -0.55] },
  dynamo: { pos: [0.3, 3.4, 4.7], look: [0.1, 0.85, 0.25] },
  eventbridge: { pos: [2.4, 3.5, 2.2], look: [2.25, 0.65, -2.05] },
  remora: { pos: [3.0, 3.2, 5.9], look: [2.85, 0.6, 1.85] },
  sns: { pos: [5.7, 3.3, 4.3], look: [5.6, 0.85, -0.15] },
};

const NODE_ANCHORS: Array<{
  id: Exclude<NodeFocus, "overview">;
  label: string;
  pos: [number, number, number];
  yOffset: number;
  accent: string;
}> = [
  { id: "api", label: "API Gateway", pos: [-5.6, 0, 0.55], yOffset: 1.55, accent: "#0284C7" },
  { id: "lambda", label: "Lambda", pos: [-2.8, 0, -0.55], yOffset: 1.65, accent: "#EA580C" },
  { id: "dynamo", label: "DynamoDB", pos: [0.1, 0, 0.25], yOffset: 1.85, accent: "#2563EB" },
  { id: "eventbridge", label: "EventBridge", pos: [2.25, 0, -2.05], yOffset: 1.45, accent: "#0D9488" },
  { id: "remora", label: "Remora", pos: [2.85, 0, 1.85], yOffset: 1.45, accent: "#4F46E5" },
  { id: "sns", label: "SNS", pos: [5.6, 0, -0.15], yOffset: 1.75, accent: "#DB2777" },
];

function makeSlabTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createRadialGradient(512, 256, 40, 512, 256, 580);
  grad.addColorStop(0, "#f4f7fb");
  grad.addColorStop(0.6, "#e6edf6");
  grad.addColorStop(1, "#d5e0ee");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Tactile brushed-stone & ceramic grain
  let seed = 2026;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 1024;
    const y = rand() * 512;
    ctx.fillStyle =
      rand() > 0.45 ? "rgba(15, 23, 42, 0.055)" : "rgba(255, 255, 255, 0.5)";
    ctx.fillRect(x, y, 1.5 + rand() * 3, 1.5 + rand() * 2);
  }

  // Subtle horizontal brushed-stone streaks
  for (let i = 0; i < 420; i++) {
    const x = rand() * 1024;
    const y = rand() * 512;
    ctx.strokeStyle =
      rand() > 0.5 ? "rgba(15, 23, 42, 0.035)" : "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 14 + rand() * 36, y);
    ctx.stroke();
  }

  // Minor 32px drafting subdivisions
  ctx.strokeStyle = "rgba(15, 23, 42, 0.045)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= 1024; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  // Major 128px architectural tile seams & intersection crosshairs
  ctx.strokeStyle = "rgba(15, 23, 42, 0.11)";
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= 1024; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(37, 99, 235, 0.28)";
  ctx.lineWidth = 1.75;
  for (let x = 128; x < 1024; x += 128) {
    for (let y = 128; y < 512; y += 128) {
      ctx.beginPath();
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x + 7, y);
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x, y + 7);
      ctx.stroke();
    }
  }

  // Outer perimeter drafting frame
  ctx.strokeStyle = "rgba(15, 23, 42, 0.18)";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(24, 24, 1024 - 48, 512 - 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function makeSlabBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 512, 256);

  let seed = 4096;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4000; i++) {
    const v = 110 + Math.floor(rand() * 36);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * 512, rand() * 256, 2, 2);
  }

  // Grooved tile seams for physical light catch
  ctx.strokeStyle = "#404040";
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  return tex;
}

function makeMemoryWaferTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#312e81";
  ctx.fillRect(0, 0, 256, 256);

  // Subtle etched memory grid + semantic node pathways
  ctx.strokeStyle = "rgba(199, 210, 254, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 220, 220);

  const nodes: [number, number][] = [
    [56, 64],
    [128, 48],
    [200, 72],
    [76, 132],
    [164, 124],
    [56, 194],
    [136, 204],
    [202, 186],
  ];

  ctx.strokeStyle = "rgba(165, 180, 252, 0.6)";
  ctx.lineWidth = 2.5;
  const edges = [
    [0, 1],
    [1, 2],
    [0, 3],
    [1, 4],
    [2, 4],
    [3, 4],
    [3, 5],
    [4, 6],
    [4, 7],
    [5, 6],
    [6, 7],
  ];
  edges.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(nodes[a][0], nodes[a][1]);
    ctx.lineTo(nodes[b][0], nodes[b][1]);
    ctx.stroke();
  });

  nodes.forEach(([nx, ny], idx) => {
    ctx.fillStyle = idx % 2 === 0 ? "#e0e7ff" : "#818cf8";
    ctx.beginPath();
    ctx.arc(nx, ny, 6, 0, Math.PI * 2);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createPad(
  size: number,
  accentHex: string,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): THREE.Group {
  const group = new THREE.Group();
  const half = size / 2;
  const r = 0.16;

  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);

  const padGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  padGeo.rotateX(Math.PI / 2);
  geometries.push(padGeo);

  const padMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.35,
    metalness: 0.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.35,
    metalness: 0.15,
  });
  materials.push(padMat, trimMat);

  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.y = 0.12;
  padMesh.castShadow = true;
  padMesh.receiveShadow = true;
  group.add(padMesh);

  const trimGeo = new THREE.BoxGeometry(size * 0.65, 0.045, 0.045);
  geometries.push(trimGeo);
  const trim = new THREE.Mesh(trimGeo, trimMat);
  trim.position.set(0, 0.075, half + 0.015);
  group.add(trim);

  return group;
}

function NodeGlyph({ id, accent }: { id: Exclude<NodeFocus, "overview">; accent: string }) {
  switch (id) {
    case "api":
      return (
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M3 13V4l5-1.5L13 4v9" stroke={accent} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M6.5 13V7.5h3V13" stroke={accent} strokeWidth="1.5" />
        </svg>
      );
    case "lambda":
      return (
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M4.5 13 8.2 5.5M5.5 3h2.2l3.8 10h2" stroke={accent} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "dynamo":
      return (
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <ellipse cx="8" cy="4.2" rx="4.5" ry="1.8" stroke={accent} strokeWidth="1.5" />
          <path d="M3.5 4.2v7.6c0 1 2 1.8 4.5 1.8s4.5-.8 4.5-1.8V4.2" stroke={accent} strokeWidth="1.5" />
          <path d="M3.5 8c0 1 2 1.8 4.5 1.8s4.5-.8 4.5-1.8" stroke={accent} strokeWidth="1.4" />
        </svg>
      );
    case "eventbridge":
      return (
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" stroke={accent} strokeWidth="1.5" />
          <path d="M8 5v3l2.2 1.5" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "remora":
      return (
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="3" y="3.5" width="10" height="2.4" rx="1" stroke={accent} strokeWidth="1.4" />
          <rect x="3" y="7" width="10" height="2.4" rx="1" stroke={accent} strokeWidth="1.4" />
          <rect x="3" y="10.5" width="10" height="2.4" rx="1" stroke={accent} strokeWidth="1.4" />
        </svg>
      );
    case "sns":
      return (
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="2" fill={accent} />
          <path d="M4.8 4.8a4.5 4.5 0 0 0 0 6.4M11.2 4.8a4.5 4.5 0 0 1 0 6.4" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
  }
}

export function BackendPipelineScene({
  mode,
  focusNode,
  replayTrigger,
  onSelectNode,
  onStepChange,
}: BackendPipelineSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  // DOM refs for zero-re-render projected labels & moving packet captions
  const nodeLabelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const blueCapRef = useRef<HTMLDivElement | null>(null);
  const roseCapRef = useRef<HTMLDivElement | null>(null);
  const tealCapRef = useRef<HTMLDivElement | null>(null);
  const pinkCapRef = useRef<HTMLDivElement | null>(null);

  const propsRef = useRef({ mode, focusNode, onStepChange });
  useEffect(() => {
    propsRef.current = { mode, focusNode, onStepChange };
  }, [mode, focusNode, onStepChange]);

  const cycleStartRef = useRef<number>(0);
  useEffect(() => {
    cycleStartRef.current = performance.now();
  }, [mode, replayTrigger]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL
    let isSoftwareGl = false;
    try {
      const probe = document.createElement("canvas");
      const glProbe = probe.getContext("webgl2") || probe.getContext("webgl");
      if (glProbe) {
        const dbg = glProbe.getExtension("WEBGL_debug_renderer_info");
        if (dbg) {
          const ren = String(glProbe.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
          isSoftwareGl = /swiftshader|llvmpipe|software/i.test(ren);
        }
      }
    } catch {
      isSoftwareGl = false;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
        alpha: true,
      });
    } catch {
      const t = setTimeout(() => setWebglError(true), 0);
      return () => clearTimeout(t);
    }

    let viewW = container.clientWidth || 800;
    let viewH = container.clientHeight || 500;
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(viewW, viewH, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "pan-y";
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xf4f7fb, 0.018);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(36, viewW / viewH, 0.1, 80);
    camera.position.set(...CAM_PRESETS.overview.pos);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.95);
    keyLight.position.set(7, 12, 8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.95);
    rimLight.position.set(-8, 6, -6);
    scene.add(rimLight);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    // Base Drafting Slab (14.4 x 0.24 x 7.0) with tactile bump + stone tile texture
    const slabTex = makeSlabTexture(maxAniso);
    const slabBump = makeSlabBumpTexture(maxAniso);
    textures.push(slabTex, slabBump);
    const slabTopMat = new THREE.MeshStandardMaterial({
      map: slabTex,
      bumpMap: slabBump,
      bumpScale: 0.018,
      roughness: 0.56,
      metalness: 0.06,
    });
    const slabSideMat = new THREE.MeshStandardMaterial({
      color: "#dbe5f1",
      roughness: 0.55,
    });
    materials.push(slabTopMat, slabSideMat);
    const slabGeo = new THREE.BoxGeometry(14.4, 0.24, 7.0);
    geometries.push(slabGeo);
    const slab = new THREE.Mesh(slabGeo, [
      slabSideMat,
      slabSideMat,
      slabTopMat,
      slabSideMat,
      slabSideMat,
      slabSideMat,
    ]);
    slab.position.y = -0.12;
    slab.receiveShadow = true;
    scene.add(slab);

    // Corner mounting bolts on the drafting slab
    const boltGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 8);
    geometries.push(boltGeo);
    [
      [-6.85, -3.15],
      [6.85, -3.15],
      [-6.85, 3.15],
      [6.85, 3.15],
    ].forEach(([bx, bz]) => {
      const bolt = new THREE.Mesh(boltGeo, slabSideMat);
      bolt.position.set(bx, 0.025, bz);
      scene.add(bolt);
    });

    // Common metallic materials
    const darkMetal = new THREE.MeshStandardMaterial({
      color: "#1e293b",
      metalness: 0.72,
      roughness: 0.28,
    });
    const lightMetal = new THREE.MeshStandardMaterial({
      color: "#cbd5e1",
      metalness: 0.85,
      roughness: 0.22,
    });
    materials.push(darkMetal, lightMetal);

    // 1. API Gateway [-5.6, 0, 0.55]
    const apiGroup = createPad(1.5, "#0284C7", geometries, materials);
    apiGroup.position.set(-5.6, 0, 0.55);
    const pillarGeo = new THREE.BoxGeometry(0.18, 0.9, 0.22);
    const lintelGeo = new THREE.BoxGeometry(1.05, 0.16, 0.3);
    const portalGeo = new THREE.BoxGeometry(0.56, 0.78, 0.08);
    geometries.push(pillarGeo, lintelGeo, portalGeo);
    const portalMat = new THREE.MeshPhysicalMaterial({
      color: "#38bdf8",
      transparent: true,
      opacity: 0.72,
      roughness: 0.1,
      clearcoat: 1,
    });
    materials.push(portalMat);
    [-0.38, 0.38].forEach((px) => {
      const p = new THREE.Mesh(pillarGeo, darkMetal);
      p.position.set(px, 0.57, 0);
      p.castShadow = true;
      apiGroup.add(p);
    });
    const lintel = new THREE.Mesh(lintelGeo, lightMetal);
    lintel.position.set(0, 1.06, 0);
    lintel.castShadow = true;
    const portal = new THREE.Mesh(portalGeo, portalMat);
    portal.position.set(0, 0.56, 0);
    apiGroup.add(lintel, portal);

    // API Gateway details: top canopy trim, pillar status LEDs, threshold strip
    const canopyGeo = new THREE.BoxGeometry(1.16, 0.06, 0.36);
    const ledGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    const threshGeo = new THREE.BoxGeometry(0.6, 0.025, 0.18);
    geometries.push(canopyGeo, ledGeo, threshGeo);
    const apiLedMat = new THREE.MeshStandardMaterial({
      color: "#38bdf8",
      emissive: "#0284c7",
      emissiveIntensity: 1.1,
    });
    materials.push(apiLedMat);
    const canopy = new THREE.Mesh(canopyGeo, darkMetal);
    canopy.position.set(0, 1.17, 0);
    const thresh = new THREE.Mesh(threshGeo, apiLedMat);
    thresh.position.set(0, 0.135, 0);
    [-0.38, 0.38].forEach((px) => {
      const led = new THREE.Mesh(ledGeo, apiLedMat);
      led.position.set(px, 0.92, 0.12);
      apiGroup.add(led);
    });
    apiGroup.add(canopy, thresh);
    scene.add(apiGroup);

    // 2. Lambda [-2.8, 0, -0.55]
    const lambdaGroup = createPad(1.5, "#EA580C", geometries, materials);
    lambdaGroup.position.set(-2.8, 0, -0.55);
    const hexMat = new THREE.MeshStandardMaterial({
      color: "#ea580c",
      roughness: 0.35,
      metalness: 0.25,
    });
    materials.push(hexMat);
    const hexGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.12, 6);
    geometries.push(hexGeo);
    [0.24, 0.46, 0.68].forEach((hy, idx) => {
      const plate = new THREE.Mesh(hexGeo, idx === 1 ? darkMetal : hexMat);
      plate.position.y = hy;
      plate.castShadow = true;
      lambdaGroup.add(plate);
    });
    const octGeo = new THREE.OctahedronGeometry(0.24);
    geometries.push(octGeo);
    const lambdaCap = new THREE.Mesh(octGeo, lightMetal);
    lambdaCap.position.y = 1.05;
    lambdaCap.castShadow = true;
    lambdaGroup.add(lambdaCap);

    // Lambda details: 3 vertical riser pins + orbital ring around octahedron
    const pinGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.62, 8);
    const orbRingGeo = new THREE.TorusGeometry(0.34, 0.018, 10, 32);
    geometries.push(pinGeo, orbRingGeo);
    [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach((ang) => {
      const pin = new THREE.Mesh(pinGeo, lightMetal);
      pin.position.set(Math.cos(ang) * 0.32, 0.48, Math.sin(ang) * 0.32);
      lambdaGroup.add(pin);
    });
    const orbRing = new THREE.Mesh(orbRingGeo, hexMat);
    orbRing.position.y = 1.05;
    orbRing.rotation.x = Math.PI / 3;
    lambdaCap.add(orbRing);
    scene.add(lambdaGroup);

    // 3. DynamoDB [0.1, 0, 0.25] (1.8 x 1.8 pad + animated 4-lug clamp collar)
    const dynamoGroup = createPad(1.8, "#2563EB", geometries, materials);
    dynamoGroup.position.set(0.1, 0, 0.25);
    const ddbBodyMat = new THREE.MeshStandardMaterial({
      color: "#1e3a8a",
      roughness: 0.35,
      metalness: 0.35,
    });
    const seamMat = new THREE.MeshStandardMaterial({
      color: "#60a5fa",
      emissive: "#2563eb",
      emissiveIntensity: 0.9,
    });
    materials.push(ddbBodyMat, seamMat);
    const discGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.22, 32);
    const seamGeo = new THREE.TorusGeometry(0.56, 0.025, 10, 32);
    seamGeo.rotateX(Math.PI / 2);
    geometries.push(discGeo, seamGeo);
    [0.25, 0.54, 0.83].forEach((dy, idx) => {
      const d = new THREE.Mesh(discGeo, ddbBodyMat);
      d.position.y = dy;
      d.castShadow = true;
      dynamoGroup.add(d);
      if (idx < 2) {
        const s = new THREE.Mesh(seamGeo, seamMat);
        s.position.y = dy + 0.145;
        dynamoGroup.add(s);
      }
    });

    // Animated 4-lug locking clamp collar
    const clampCollar = new THREE.Group();
    clampCollar.position.y = 1.24;
    const ringCollarGeo = new THREE.TorusGeometry(0.52, 0.045, 12, 32);
    ringCollarGeo.rotateX(Math.PI / 2);
    const lugGeo = new THREE.BoxGeometry(0.14, 0.16, 0.14);
    geometries.push(ringCollarGeo, lugGeo);
    const clampMat = new THREE.MeshStandardMaterial({
      color: "#2563eb",
      metalness: 0.45,
      roughness: 0.3,
    });
    materials.push(clampMat);
    clampCollar.add(new THREE.Mesh(ringCollarGeo, clampMat));
    [
      [0.52, 0],
      [-0.52, 0],
      [0, 0.52],
      [0, -0.52],
    ].forEach(([lx, lz]) => {
      const lug = new THREE.Mesh(lugGeo, lightMetal);
      lug.position.set(lx, -0.05, lz);
      clampCollar.add(lug);
    });
    dynamoGroup.add(clampCollar);

    // DynamoDB details: 4 vertical rack ribs + top activity cap
    const ribGeo = new THREE.BoxGeometry(0.05, 0.82, 0.08);
    const ddbCapGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.05, 16);
    geometries.push(ribGeo, ddbCapGeo);
    [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4].forEach(
      (ang) => {
        const rib = new THREE.Mesh(ribGeo, lightMetal);
        rib.position.set(Math.cos(ang) * 0.56, 0.54, Math.sin(ang) * 0.56);
        rib.rotation.y = -ang;
        dynamoGroup.add(rib);
      },
    );
    const ddbCap = new THREE.Mesh(ddbCapGeo, seamMat);
    ddbCap.position.y = 0.96;
    dynamoGroup.add(ddbCap);
    scene.add(dynamoGroup);

    // 4. EventBridge [2.25, 0, -2.05]
    const ebGroup = createPad(1.5, "#0D9488", geometries, materials);
    ebGroup.position.set(2.25, 0, -2.05);
    const ebRimMat = new THREE.MeshStandardMaterial({
      color: "#0d9488",
      roughness: 0.32,
      metalness: 0.25,
    });
    materials.push(ebRimMat);
    const dialBaseGeo = new THREE.CylinderGeometry(0.5, 0.54, 0.2, 32);
    const dialRimGeo = new THREE.TorusGeometry(0.48, 0.04, 12, 32);
    dialRimGeo.rotateX(Math.PI / 2);
    const armSweeperGeo = new THREE.BoxGeometry(0.44, 0.04, 0.06);
    geometries.push(dialBaseGeo, dialRimGeo, armSweeperGeo);
    const dialBase = new THREE.Mesh(dialBaseGeo, darkMetal);
    dialBase.position.y = 0.24;
    dialBase.castShadow = true;
    const dialRim = new THREE.Mesh(dialRimGeo, ebRimMat);
    dialRim.position.y = 0.35;
    const ebSweepArm = new THREE.Group();
    ebSweepArm.position.y = 0.38;
    const armBar = new THREE.Mesh(armSweeperGeo, lightMetal);
    armBar.position.x = 0.18;
    ebSweepArm.add(armBar);

    // EventBridge details: 12 radial clock ticks + center pivot cap
    const tickGeo = new THREE.BoxGeometry(0.07, 0.02, 0.025);
    const pivotGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.07, 16);
    geometries.push(tickGeo, pivotGeo);
    for (let t = 0; t < 12; t++) {
      const ang = (t / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, t % 3 === 0 ? ebRimMat : lightMetal);
      tick.position.set(Math.cos(ang) * 0.4, 0.355, Math.sin(ang) * 0.4);
      tick.rotation.y = -ang;
      ebGroup.add(tick);
    }
    const pivot = new THREE.Mesh(pivotGeo, ebRimMat);
    pivot.position.y = 0.39;
    ebGroup.add(dialBase, dialRim, ebSweepArm, pivot);
    scene.add(ebGroup);

    // 5. Remora [2.85, 0, 1.85] (multi-layer semantic memory stack)
    const remoraGroup = createPad(1.5, "#4F46E5", geometries, materials);
    remoraGroup.position.set(2.85, 0, 1.85);

    const waferTex = makeMemoryWaferTexture(maxAniso);
    textures.push(waferTex);
    const glassSlabMat = new THREE.MeshPhysicalMaterial({
      map: waferTex,
      color: "#a5b4fc",
      transparent: true,
      opacity: 0.84,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    const memCoreMat = new THREE.MeshStandardMaterial({
      color: "#818cf8",
      emissive: "#4f46e5",
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });
    materials.push(glassSlabMat, memCoreMat);

    // Base processor socket
    const socketGeo = new THREE.BoxGeometry(0.96, 0.08, 0.72);
    geometries.push(socketGeo);
    const memSocket = new THREE.Mesh(socketGeo, darkMetal);
    memSocket.position.y = 0.16;
    memSocket.castShadow = true;
    remoraGroup.add(memSocket);

    // Central vertical optical memory bus
    const busGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.92, 16);
    geometries.push(busGeo);
    const memBus = new THREE.Mesh(busGeo, memCoreMat);
    memBus.position.y = 0.62;
    remoraGroup.add(memBus);

    // 4 etched glass memory layers stacked cleanly
    const memSlabGeo = new THREE.BoxGeometry(0.84, 0.075, 0.6);
    geometries.push(memSlabGeo);
    const remoraLayers: THREE.Mesh[] = [];
    [0, 1, 2, 3].forEach((i) => {
      const m = new THREE.Mesh(memSlabGeo, glassSlabMat);
      m.position.set(0, 0.3 + i * 0.21, 0);
      m.rotation.y = (i - 1.5) * 0.08;
      m.castShadow = true;
      remoraGroup.add(m);
      remoraLayers.push(m);
    });

    // 4 vertical corner data-bus pins + glowing top memory node
    const remPinGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.88, 8);
    const remTopNodeGeo = new THREE.OctahedronGeometry(0.12);
    geometries.push(remPinGeo, remTopNodeGeo);
    [
      [-0.36, -0.24],
      [0.36, -0.24],
      [-0.36, 0.24],
      [0.36, 0.24],
    ].forEach(([px, pz]) => {
      const pin = new THREE.Mesh(remPinGeo, lightMetal);
      pin.position.set(px, 0.6, pz);
      remoraGroup.add(pin);
    });
    const remTopNode = new THREE.Mesh(remTopNodeGeo, memCoreMat);
    remTopNode.position.y = 1.18;
    remoraGroup.add(remTopNode);
    scene.add(remoraGroup);

    // 6. SNS [5.6, 0, -0.15] (broadcast tower array, gimbal emitter, 3 wave rings)
    const snsGroup = createPad(1.5, "#DB2777", geometries, materials);
    snsGroup.position.set(5.6, 0, -0.15);
    const snsEmitterMat = new THREE.MeshStandardMaterial({
      color: "#f472b6",
      emissive: "#db2777",
      emissiveIntensity: 1.15,
      roughness: 0.18,
    });
    const snsAccentMat = new THREE.MeshStandardMaterial({
      color: "#db2777",
      roughness: 0.32,
      metalness: 0.25,
    });
    materials.push(snsEmitterMat, snsAccentMat);

    const snsBaseGeo = new THREE.CylinderGeometry(0.28, 0.38, 0.14, 8);
    const snsMastGeo = new THREE.CylinderGeometry(0.05, 0.095, 0.86, 16);
    const snsOrbGeo = new THREE.SphereGeometry(0.16, 24, 24);
    geometries.push(snsBaseGeo, snsMastGeo, snsOrbGeo);

    const snsBase = new THREE.Mesh(snsBaseGeo, darkMetal);
    snsBase.position.y = 0.19;
    snsBase.castShadow = true;
    const snsMast = new THREE.Mesh(snsMastGeo, lightMetal);
    snsMast.position.y = 0.66;
    snsMast.castShadow = true;
    const snsOrb = new THREE.Mesh(snsOrbGeo, snsEmitterMat);
    snsOrb.position.y = 1.16;
    snsGroup.add(snsBase, snsMast, snsOrb);

    // 4 diagonal structural struts bracing the mast
    const strutGeo = new THREE.CylinderGeometry(0.018, 0.024, 0.44, 8);
    geometries.push(strutGeo);
    [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].forEach((ang) => {
      const strut = new THREE.Mesh(strutGeo, darkMetal);
      strut.position.set(Math.cos(ang) * 0.16, 0.38, Math.sin(ang) * 0.16);
      strut.rotation.z = -Math.cos(ang) * 0.48;
      strut.rotation.x = Math.sin(ang) * 0.48;
      snsGroup.add(strut);
    });

    // Mast collar rings
    const mastCollarGeo = new THREE.TorusGeometry(0.092, 0.02, 8, 20);
    mastCollarGeo.rotateX(Math.PI / 2);
    geometries.push(mastCollarGeo);
    [0.44, 0.72, 0.96].forEach((cy) => {
      const mc = new THREE.Mesh(mastCollarGeo, snsAccentMat);
      mc.position.y = cy;
      snsGroup.add(mc);
    });

    // Tri-sector broadcast antenna panels at 120° intervals + gimbal halo
    const panelGeo = new THREE.BoxGeometry(0.055, 0.3, 0.14);
    const panelStripGeo = new THREE.BoxGeometry(0.06, 0.22, 0.03);
    const haloGeo = new THREE.TorusGeometry(0.24, 0.02, 10, 32);
    haloGeo.rotateX(Math.PI / 2);
    geometries.push(panelGeo, panelStripGeo, haloGeo);

    const snsHalo = new THREE.Mesh(haloGeo, lightMetal);
    snsHalo.position.y = 1.16;
    snsGroup.add(snsHalo);

    [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach((ang) => {
      const sector = new THREE.Group();
      sector.position.set(Math.cos(ang) * 0.22, 1.0, Math.sin(ang) * 0.22);
      sector.rotation.y = -ang;
      const pMesh = new THREE.Mesh(panelGeo, darkMetal);
      const sMesh = new THREE.Mesh(panelStripGeo, snsEmitterMat);
      sMesh.position.x = 0.01;
      sector.add(pMesh, sMesh);
      snsGroup.add(sector);
    });

    const waveRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> =
      [];
    for (let i = 0; i < 3; i++) {
      const wMat = new THREE.MeshBasicMaterial({
        color: 0xdb2777,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const wGeo = new THREE.RingGeometry(0.26, 0.32, 36);
      wGeo.rotateX(-Math.PI / 2);
      materials.push(wMat);
      geometries.push(wGeo);
      const wMesh = new THREE.Mesh(wGeo, wMat);
      wMesh.position.y = 1.16;
      snsGroup.add(wMesh);
      waveRings.push({ mesh: wMesh, mat: wMat });
    }
    scene.add(snsGroup);

    // Curved 3D Conduits (TubeGeometry radius 0.036, #CBD5E1)
    const conduitMat = new THREE.MeshStandardMaterial({
      color: "#cbd5e1",
      roughness: 0.45,
      metalness: 0.25,
    });
    materials.push(conduitMat);

    const makeCurve = (
      a: [number, number, number],
      b: [number, number, number],
      arcY = 0.42,
    ) => {
      const p0 = new THREE.Vector3(a[0], 0.22, a[2]);
      const p2 = new THREE.Vector3(b[0], 0.22, b[2]);
      const mid = new THREE.Vector3()
        .addVectors(p0, p2)
        .multiplyScalar(0.5);
      mid.y += arcY;
      return new THREE.CatmullRomCurve3([p0, mid, p2]);
    };

    const curves = {
      apiToLambda: makeCurve([-5.6, 0, 0.55], [-2.8, 0, -0.55], 0.38),
      lambdaToDynamo: makeCurve([-2.8, 0, -0.55], [0.1, 0, 0.25], 0.42),
      dynamoToEb: makeCurve([0.1, 0, 0.25], [2.25, 0, -2.05], 0.46),
      ebToDynamo: makeCurve([2.25, 0, -2.05], [0.1, 0, 0.25], 0.58),
      dynamoToRemora: makeCurve([0.1, 0, 0.25], [2.85, 0, 1.85], 0.42),
      remoraToSns: makeCurve([2.85, 0, 1.85], [5.6, 0, -0.15], 0.46),
      dynamoToSns: makeCurve([0.1, 0, 0.25], [5.6, 0, -0.15], 0.55),
    };

    Object.values(curves).forEach((curve) => {
      const tGeo = new THREE.TubeGeometry(curve, 28, 0.036, 10, false);
      geometries.push(tGeo);
      const tMesh = new THREE.Mesh(tGeo, conduitMat);
      tMesh.receiveShadow = true;
      scene.add(tMesh);

      // Conduit end-socket collars where tube meets pads
      const socketGeo = new THREE.CylinderGeometry(0.062, 0.075, 0.08, 12);
      geometries.push(socketGeo);
      [0.03, 0.97].forEach((tEnd) => {
        const pt = curve.getPoint(tEnd);
        const sock = new THREE.Mesh(socketGeo, lightMetal);
        sock.position.set(pt.x, 0.16, pt.z);
        scene.add(sock);
      });
    });

    // 4 Animated Packet Spheres
    const pktGeo = new THREE.SphereGeometry(0.13, 18, 18);
    geometries.push(pktGeo);
    const makePacket = (hex: string) => {
      const m = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.75,
        roughness: 0.2,
      });
      materials.push(m);
      const s = new THREE.Mesh(pktGeo, m);
      s.visible = false;
      s.castShadow = true;
      scene.add(s);
      return s;
    };

    const pktBlue = makePacket("#2563EB");
    const pktRose = makePacket("#E11D48");
    const pktTeal = makePacket("#0D9488");
    const pktPink = makePacket("#DB2777");

    // Pointer parallax & drag orbit (±0.6 rad)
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
        orbitYaw = Math.max(-0.6, Math.min(0.6, orbitYaw + dx * 0.005));
      }
    };
    const onPointerUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    // Safe ResizeObserver wrapped in rAF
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

    const projectLabel = (
      el: HTMLElement | null,
      worldX: number,
      worldY: number,
      worldZ: number,
      text?: string,
      show = true,
    ) => {
      if (!el) return;
      if (!show) {
        el.style.opacity = "0";
        return;
      }
      _proj.set(worldX, worldY, worldZ).project(camera);
      if (_proj.z > 1) {
        el.style.opacity = "0";
        return;
      }
      const sx = (_proj.x * 0.5 + 0.5) * viewW;
      const sy = (-_proj.y * 0.5 + 0.5) * viewH;
      if (text !== undefined && el.textContent !== text) {
        el.textContent = text;
      }
      el.style.opacity = "1";
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    };

    const placeOnCurve = (
      mesh: THREE.Mesh,
      curve: THREE.CatmullRomCurve3,
      t: number,
    ) => {
      curve.getPoint(Math.min(1, Math.max(0, t)), _curvePos);
      mesh.position.copy(_curvePos);
      mesh.visible = true;
    };

    let rafId = 0;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let lastTime = performance.now();
    let lastReportedStep = -1;
    cycleStartRef.current = lastTime;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const CYCLE_MS = 8400;

    const tick = (nowMs: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, (nowMs - lastTime) / 1000);
      lastTime = nowMs;

      const { mode: curMode, focusNode: curFocus, onStepChange: stepCb } =
        propsRef.current;

      // Spin Lambda cap, EventBridge sweep arm, and Remora memory node
      if (!reducedMotion) {
        lambdaCap.rotation.y += dt * 1.1;
        ebSweepArm.rotation.y -= dt * (curMode === "expiry" ? 2.8 : 1.15);
        remTopNode.rotation.y += dt * 1.4;
        remTopNode.position.y = 1.18 + Math.sin(nowMs * 0.003) * 0.035;
      }

      const p = reducedMotion
        ? 0.55
        : ((nowMs - cycleStartRef.current) % CYCLE_MS) / CYCLE_MS;

      pktBlue.visible = false;
      pktRose.visible = false;
      pktTeal.visible = false;
      pktPink.visible = false;

      let blueText = "";
      let roseText = "";
      let tealText = "";
      let pinkText = "";
      let showBlueCap = false;
      let showRoseCap = false;
      let showTealCap = false;
      let showPinkCap = false;

      let collarTargetY = 1.24;
      let collarTargetRot = 0;
      let waveColor = 0xdb2777;
      let waveActive = false;
      let activeStep = 0;

      if (curMode === "claim") {
        if (p < 0.24) {
          activeStep = 0;
          const t = p / 0.24;
          placeOnCurve(pktBlue, curves.apiToLambda, t);
          placeOnCurve(pktRose, curves.apiToLambda, Math.max(0, t - 0.16));
          blueText = "Harshit: Claim #101";
          showBlueCap = true;
        } else if (p < 0.5) {
          activeStep = 1;
          const t = (p - 0.24) / 0.26;
          placeOnCurve(pktBlue, curves.lambdaToDynamo, t);
          placeOnCurve(pktRose, curves.lambdaToDynamo, Math.max(0, t - 0.16));
          blueText = "Locking #101...";
          showBlueCap = true;
        } else if (p < 0.75) {
          activeStep = 2;
          const t = (p - 0.5) / 0.25;
          collarTargetY = 1.02;
          collarTargetRot = Math.PI / 4;
          placeOnCurve(pktRose, curves.lambdaToDynamo, 1 - t);
          roseText = "409 Rejected";
          showRoseCap = true;

          placeOnCurve(pktTeal, curves.dynamoToEb, t);
          tealText = "45m timer set";
          showTealCap = true;
        } else {
          activeStep = 3;
          const t = (p - 0.75) / 0.25;
          collarTargetY = 1.02;
          collarTargetRot = Math.PI / 4;
          placeOnCurve(pktPink, curves.dynamoToSns, t);
          pinkText = "Alert -> Harshit";
          showPinkCap = true;
          waveActive = t > 0.35;
        }
      } else if (curMode === "shortage") {
        if (p < 0.24) {
          activeStep = 0;
          const t = p / 0.24;
          placeOnCurve(pktRose, curves.apiToLambda, t);
          roseText = "14 blankets left";
          showRoseCap = true;
        } else if (p < 0.48) {
          activeStep = 1;
          const t = (p - 0.24) / 0.24;
          placeOnCurve(pktRose, curves.lambdaToDynamo, t);
          roseText = "Below min (20)";
          showRoseCap = true;
        } else if (p < 0.74) {
          activeStep = 2;
          const t = (p - 0.48) / 0.26;
          placeOnCurve(pktBlue, curves.dynamoToRemora, t);
          blueText = "Finding SUV nearby";
          showBlueCap = true;
        } else {
          activeStep = 3;
          const t = (p - 0.74) / 0.26;
          placeOnCurve(pktPink, curves.remoraToSns, t);
          pinkText = "SMS -> Prasanna";
          showPinkCap = true;
          waveActive = t > 0.35;
        }
      } else {
        // expiry mode
        if (p < 0.36) {
          activeStep = 0;
          const t = p / 0.36;
          collarTargetY = 1.02;
          collarTargetRot = Math.PI / 4;
          placeOnCurve(pktTeal, curves.ebToDynamo, t);
          tealText = "45 min expired";
          showTealCap = true;
        } else if (p < 0.72) {
          activeStep = 1;
          const t = (p - 0.36) / 0.36;
          collarTargetY = 1.36;
          collarTargetRot = 0;
          placeOnCurve(pktTeal, curves.dynamoToSns, t);
          tealText = "Unlocking #101";
          showTealCap = true;
        } else {
          activeStep = 2;
          collarTargetY = 1.36;
          collarTargetRot = 0;
          pktPink.position.set(5.6, 1.06, -0.15);
          pktPink.visible = true;
          pinkText = "#101 free again";
          showPinkCap = true;
          waveColor = 0x0d9488;
          waveActive = true;
        }
      }

      if (activeStep !== lastReportedStep) {
        lastReportedStep = activeStep;
        stepCb?.(activeStep);
      }

      // Animate DynamoDB clamp collar
      clampCollar.position.y = THREE.MathUtils.damp(
        clampCollar.position.y,
        collarTargetY,
        8,
        dt,
      );
      clampCollar.rotation.y = THREE.MathUtils.damp(
        clampCollar.rotation.y,
        collarTargetRot,
        8,
        dt,
      );

      // Animate SNS broadcast rings
      waveRings.forEach((ring, idx) => {
        if (!waveActive || reducedMotion) {
          ring.mat.opacity = 0;
          return;
        }
        const phase = ((nowMs * 0.0011 + idx * 0.33) % 1);
        const s = 1 + phase * 3.8;
        ring.mesh.scale.set(s, 1, s);
        ring.mat.color.setHex(waveColor);
        ring.mat.opacity = (1 - phase) * 0.65;
      });

      // Camera preset damping (pulls back on narrow mobile viewports)
      const preset = CAM_PRESETS[curFocus];
      const basePos = preset.pos;
      const baseLook = preset.look;
      const aspectScale =
        camera.aspect < 1.4
          ? Math.min(1.85, 1.4 / Math.max(0.6, camera.aspect))
          : 1;
      if (curFocus === "overview") {
        const rad = Math.hypot(basePos[0], basePos[2]) * aspectScale;
        const baseAng = Math.atan2(basePos[0], basePos[2]);
        const ang = baseAng + orbitYaw + (reducedMotion ? 0 : pointerX * 0.05);
        _camGoal.set(
          Math.sin(ang) * rad,
          basePos[1] * (1 + (aspectScale - 1) * 0.4) +
            (reducedMotion ? 0 : -pointerY * 0.25),
          Math.cos(ang) * rad,
        );
      } else {
        _camGoal.set(
          basePos[0],
          basePos[1] * (1 + (aspectScale - 1) * 0.2),
          basePos[2] + (aspectScale - 1) * 1.6,
        );
      }
      _lookGoal.set(baseLook[0], baseLook[1], baseLook[2]);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 5.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 5.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 5.5, dt);
      _lookCur.x = THREE.MathUtils.damp(_lookCur.x, _lookGoal.x, 5.5, dt);
      _lookCur.y = THREE.MathUtils.damp(_lookCur.y, _lookGoal.y, 5.5, dt);
      _lookCur.z = THREE.MathUtils.damp(_lookCur.z, _lookGoal.z, 5.5, dt);
      camera.lookAt(_lookCur);

      renderer.render(scene, camera);

      // Update projected DOM node tags & packet captions directly (zero setState)
      NODE_ANCHORS.forEach((n) => {
        projectLabel(
          nodeLabelRefs.current[n.id] ?? null,
          n.pos[0],
          n.yOffset,
          n.pos[2],
          undefined,
          true,
        );
      });

      projectLabel(
        blueCapRef.current,
        pktBlue.position.x,
        pktBlue.position.y + 0.34,
        pktBlue.position.z,
        blueText,
        showBlueCap && pktBlue.visible,
      );
      projectLabel(
        roseCapRef.current,
        pktRose.position.x,
        pktRose.position.y + 0.34,
        pktRose.position.z,
        roseText,
        showRoseCap && pktRose.visible,
      );
      projectLabel(
        tealCapRef.current,
        pktTeal.position.x,
        pktTeal.position.y + 0.34,
        pktTeal.position.z,
        tealText,
        showTealCap && pktTeal.visible,
      );
      projectLabel(
        pinkCapRef.current,
        pktPink.position.x,
        pktPink.position.y + 0.34,
        pktPink.position.z,
        pinkText,
        showPinkCap && pktPink.visible,
      );

      if (isSoftwareGl) {
        const gl2 = renderer.getContext() as WebGL2RenderingContext;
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
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <p className="font-mono-tabular text-xs font-semibold text-[#2563EB]">
          AWS Serverless Pipeline
        </p>
        <p className="mt-2 text-base font-semibold text-[#0F172A]">
          3D pipeline view unavailable in this browser context
        </p>
        <p className="mt-1 max-w-md text-sm text-[#475569]">
          API Gateway → Lambda → DynamoDB (conditional locks) → EventBridge
          (5m sweep) / Remora → Amazon SNS.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        ref={mountRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D AWS serverless pipeline"
      />

      {/* Projected DOM Labels Overlay (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {NODE_ANCHORS.map((n) => {
          const active = focusNode === n.id;
          return (
            <button
              key={n.id}
              ref={(el) => {
                nodeLabelRefs.current[n.id] = el;
              }}
              type="button"
              onClick={() => onSelectNode(active ? "overview" : n.id)}
              style={{ opacity: 0, left: 0, top: 0 }}
              className={`pointer-events-auto absolute inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap rounded-lg border px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-xs font-semibold shadow-sm transition-colors ${
                active
                  ? "border-[#0F172A] bg-[#0F172A] text-white"
                  : "border-[rgba(15,23,42,0.12)] bg-white text-[#0F172A] hover:border-[#2563EB]"
              }`}
            >
              <NodeGlyph id={n.id} accent={active ? "#ffffff" : n.accent} />
              <span>{n.label}</span>
            </button>
          );
        })}

        {/* Moving Packet Captions */}
        <div
          ref={blueCapRef}
          style={{ opacity: 0, left: 0, top: 0 }}
          className="absolute whitespace-nowrap rounded-md bg-[#2563EB] px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm"
        />
        <div
          ref={roseCapRef}
          style={{ opacity: 0, left: 0, top: 0 }}
          className="absolute whitespace-nowrap rounded-md bg-[#E11D48] px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm"
        />
        <div
          ref={tealCapRef}
          style={{ opacity: 0, left: 0, top: 0 }}
          className="absolute whitespace-nowrap rounded-md bg-[#0D9488] px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm"
        />
        <div
          ref={pinkCapRef}
          style={{ opacity: 0, left: 0, top: 0 }}
          className="absolute whitespace-nowrap rounded-md bg-[#DB2777] px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm"
        />
      </div>
    </div>
  );
}
