import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface ImplantGeometryConfig {
  lengthMm: number; // 11.5
  platformDiameterMm: number; // 4.5
  apexDiameterMm: number; // 3.0
  collarHeightMm: number; // 0.9
  threadPitchMm: number; // 0.88
  threadDepthMm: number; // 0.35
  fluteCount: number; // 3
  internalChannelDepthMm: number; // 6.0
}

export const DEFAULT_IMPLANT_CONFIG: ImplantGeometryConfig = {
  lengthMm: 11.5,
  platformDiameterMm: 4.5,
  apexDiameterMm: 3.0,
  collarHeightMm: 0.9,
  threadPitchMm: 0.88,
  threadDepthMm: 0.35,
  fluteCount: 3,
  internalChannelDepthMm: 6.0,
};

const N_SEG = 120; // Divisible by 6 (hex socket) and 3 (cutting flutes)

// Asymmetric buttress / V-thread profile: [phase v in [0, 1), normalized height h in [0, 1]]
const EXT_THREAD_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.0, 0.0],
  [0.1, 0.0],
  [0.22, 0.42],
  [0.34, 0.86],
  [0.41, 1.0],
  [0.5, 1.0],
  [0.58, 0.78],
  [0.69, 0.44],
  [0.8, 0.16],
  [0.9, 0.0],
];

// Symmetric V-profile for internal M1.8/M2.0 screw channel (protrudes inward)
const INT_THREAD_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.0, 0.0],
  [0.18, 0.0],
  [0.34, 0.55],
  [0.45, 1.0],
  [0.55, 1.0],
  [0.66, 0.55],
  [0.82, 0.0],
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smoothMin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
}

/**
 * Computes regular hexagon radius at polar angle theta (flat-to-flat = sqrt(3) * circumRadius).
 */
function hexRadiusAt(theta: number, circumRadius: number): number {
  const sector = Math.PI / 3;
  const halfSector = Math.PI / 6;
  const wrapped = ((theta % sector) + sector) % sector;
  return (circumRadius * Math.cos(halfSector)) / Math.cos(wrapped - halfSector);
}

/**
 * Core tapered body radius (minor radius under threads) as a function of y in mm.
 */
function coreRadiusAt(y: number): number {
  // Apical shoulder at y = 0.85 has r_core = 1.15 mm (major dia ~3.0 mm where threads start)
  // Upper body at y = 9.75 has r_core = 1.90 mm (with 0.35 mm thread -> 2.25 mm = Ø4.5 mm)
  if (y <= 9.75) {
    const t = clamp((y - 0.85) / (9.75 - 0.85), 0, 1);
    return 1.15 + 0.75 * t;
  }
  // Smooth flare from thread root (1.90 mm) up to coronal collar base (2.22 mm)
  const u = smoothstep(9.75, 10.65, y);
  return 1.9 + (2.22 - 1.9) * u;
}

/**
 * External thread depth envelope in mm.
 */
function extThreadDepthAt(y: number, maxDepth: number): number {
  const fadeIn = smoothstep(0.95, 1.65, y);
  const fadeOut = 1 - smoothstep(9.72, 10.52, y);
  return maxDepth * fadeIn * fadeOut;
}

/**
 * Carves 3 self-tapping cutting flutes into the apical third (y = 0.38 .. 4.25 mm).
 * Returns the modified outer radius at (theta, y).
 */
function applyApicalFlutes(
  theta: number,
  y: number,
  baseR: number,
  fluteCount: number,
): number {
  if (y < 0.34 || y > 4.3) return baseR;

  const axialEnv = smoothstep(0.36, 0.92, y) * (1 - smoothstep(3.05, 4.25, y));
  if (axialEnv <= 0.0001) return baseR;

  const spacing = (Math.PI * 2) / fluteCount;
  const twist = 0.14 * y; // Subtle helical rake along apical third

  let bestProfile = 0;
  for (let f = 0; f < fluteCount; f++) {
    const centerAngle = f * spacing + twist;
    const dPhi = Math.atan2(Math.sin(theta - centerAngle), Math.cos(theta - centerAngle));
    // Asymmetric self-tapping flute scoop: steeper leading cutting edge, gentler trailing ramp
    if (dPhi >= -0.27 && dPhi <= 0.45) {
      let angProf = 0;
      if (dPhi < 0) {
        const u = 1 + dPhi / 0.27;
        angProf = Math.pow(clamp(u, 0, 1), 1.35);
      } else {
        const u = 1 - dPhi / 0.45;
        angProf = Math.pow(clamp(u, 0, 1), 1.15);
      }
      if (angProf > bestProfile) {
        bestProfile = angProf;
      }
    }
  }

  if (bestProfile <= 0.0001) return baseR;

  const coreR = y < 0.85 ? baseR : coreRadiusAt(y);
  const cutStrength = axialEnv * bestProfile;
  const fluteFloor = coreR - 0.36 * cutStrength;
  const threadSuppression = 1 - Math.min(1, cutStrength * 1.45);
  const fluteTarget = Math.min(fluteFloor, coreR + (baseR - coreR) * threadSuppression);

  return smoothMin(baseR, fluteTarget, 0.035);
}

/**
 * Builds a single closed, 100% watertight 2-manifold BufferGeometry of a generic
 * tapered dental implant fixture (real scale in mm, y = 0 apex -> y = 11.5 platform).
 */
export function createDentalImplantGeometry(
  config: ImplantGeometryConfig = DEFAULT_IMPLANT_CONFIG,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushVertex = (x: number, y: number, z: number, u: number, v: number): number => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    uvs.push(u, v);
    return idx;
  };

  const addTri = (a: number, b: number, c: number) => {
    indices.push(a, b, c);
  };

  // Outward-facing quad for ascending (+y) exterior surfaces with +theta progression
  const addQuad = (a: number, b: number, c: number, d: number) => {
    indices.push(a, b, c, a, c, d);
  };

  // Reversed-winding quad for ascending (+y) internal cavity surfaces (normals point inward)
  const addQuadInward = (a: number, b: number, c: number, d: number) => {
    indices.push(a, c, b, a, d, c);
  };

  const pushPolarRing = (
    y: number,
    radiusFn: (theta: number) => number,
    vCoord: number,
  ): number[] => {
    const ring: number[] = new Array(N_SEG);
    for (let j = 0; j < N_SEG; j++) {
      const u = j / N_SEG;
      const theta = u * Math.PI * 2;
      const r = radiusFn(theta);
      ring[j] = pushVertex(r * Math.cos(theta), y, r * Math.sin(theta), u, vCoord);
    }
    return ring;
  };

  const connectRings = (r0: number[], r1: number[]) => {
    for (let j = 0; j < N_SEG; j++) {
      const jNext = (j + 1) % N_SEG;
      addQuad(r0[j], r1[j], r1[jNext], r0[jNext]);
    }
  };

  // =========================================================================
  // 1. ROUNDED / BLUNT APEX DOME (y = 0.00 -> 0.85 mm)
  // =========================================================================
  const yApexShoulder = 0.85;
  const rApexShoulder = 1.15;
  const poleApex = pushVertex(0, 0, 0, 0.5, 0.02);

  const apexRings: number[][] = [];
  const APEX_STEPS = 14;
  for (let s = 1; s <= APEX_STEPS; s++) {
    const t = s / APEX_STEPS;
    const angle = t * (Math.PI / 2);
    const rBase = rApexShoulder * Math.sin(angle);
    const y = yApexShoulder * (1 - Math.cos(angle));
    const vCoord = 0.02 + 0.06 * t;
    const ring = pushPolarRing(
      y,
      (theta) => applyApicalFlutes(theta, y, rBase, config.fluteCount),
      vCoord,
    );
    apexRings.push(ring);
  }

  // Fan apex pole to first ring (normals point -Y / outward)
  for (let j = 0; j < N_SEG; j++) {
    const jNext = (j + 1) % N_SEG;
    addTri(poleApex, apexRings[0][j], apexRings[0][jNext]);
  }
  for (let s = 0; s < apexRings.length - 1; s++) {
    connectRings(apexRings[s], apexRings[s + 1]);
  }
  const bottomBoundaryRing = apexRings[apexRings.length - 1];

  // =========================================================================
  // 2. CONTINUOUS HELICAL EXTERNAL THREAD BODY (y = 0.95 -> 10.65 mm)
  // =========================================================================
  const yHelixStart = 0.95;
  const pitch = config.threadPitchMm;
  const nTurns = 10;
  const nSteps = nTurns * N_SEG;
  const K_EXT = EXT_THREAD_PROFILE.length;

  const extHelixVerts: number[] = new Array((nSteps + 1) * K_EXT);
  for (let i = 0; i <= nSteps; i++) {
    const u = i / N_SEG;
    const theta = u * Math.PI * 2;
    const uWrap = (i % N_SEG) / N_SEG;

    for (let k = 0; k < K_EXT; k++) {
      const [phase, hNorm] = EXT_THREAD_PROFILE[k];
      const y = yHelixStart + (u + phase) * pitch;
      const coreR = coreRadiusAt(y);
      const depth = extThreadDepthAt(y, config.threadDepthMm);
      const rWithThread = coreR + depth * hNorm;
      const rFinal = applyApicalFlutes(theta, y, rWithThread, config.fluteCount);
      const vCoord = 0.08 + clamp((y - 0.85) / (10.65 - 0.85), 0, 1) * 0.58;
      extHelixVerts[i * K_EXT + k] = pushVertex(
        rFinal * Math.cos(theta),
        y,
        rFinal * Math.sin(theta),
        uWrap,
        vCoord,
      );
    }
  }

  const hIdx = (i: number, k: number) => extHelixVerts[i * K_EXT + k];

  // Main continuous helical mesh quads
  for (let i = 0; i < nSteps; i++) {
    for (let k = 0; k < K_EXT - 1; k++) {
      addQuad(hIdx(i, k), hIdx(i, k + 1), hIdx(i + 1, k + 1), hIdx(i + 1, k));
    }
    if (i < nSteps - N_SEG) {
      addQuad(
        hIdx(i, K_EXT - 1),
        hIdx(i + N_SEG, 0),
        hIdx(i + 1 + N_SEG, 0),
        hIdx(i + 1, K_EXT - 1),
      );
    }
  }

  // Bottom wedge stitching horizontal apex shoulder to start of helix
  for (let j = 0; j < N_SEG; j++) {
    const jNext = (j + 1) % N_SEG;
    addQuad(bottomBoundaryRing[j], hIdx(j, 0), hIdx(j + 1, 0), bottomBoundaryRing[jNext]);
  }
  for (let k = 0; k < K_EXT - 1; k++) {
    addTri(bottomBoundaryRing[0], hIdx(0, k + 1), hIdx(0, k));
  }
  addTri(bottomBoundaryRing[0], hIdx(N_SEG, 0), hIdx(0, K_EXT - 1));

  // Top collar transition ring at y = 10.65 mm
  const yCollarBase = 10.65;
  const collarBaseRing = pushPolarRing(yCollarBase, () => 2.22, 0.7);

  // Top wedge stitching end of helix to horizontal collar base ring
  for (let m = 0; m < N_SEG; m++) {
    const mNext = (m + 1) % N_SEG;
    const iBot = nSteps - N_SEG + m;
    addQuad(hIdx(iBot, K_EXT - 1), collarBaseRing[m], collarBaseRing[mNext], hIdx(iBot + 1, K_EXT - 1));
  }
  for (let k = 0; k < K_EXT - 1; k++) {
    addTri(collarBaseRing[0], hIdx(nSteps, k), hIdx(nSteps, k + 1));
  }
  addTri(collarBaseRing[0], hIdx(nSteps - N_SEG, K_EXT - 1), hIdx(nSteps, 0));

  // =========================================================================
  // 3. CORONAL COLLAR (0.85 mm tall: y = 10.65 -> 11.50 mm, Ø4.50 mm)
  // =========================================================================
  const rPlatformOuter = config.platformDiameterMm / 2; // 2.25 mm
  const collarProfile: Array<[number, number, number]> = [
    // [y, radius, uv.v] — subtle micro-grooved neck + smooth machined collar + top chamfer
    [10.74, 2.24, 0.72],
    [10.79, 2.215, 0.73], // micro-groove 1
    [10.84, 2.245, 0.74],
    [10.92, 2.248, 0.76],
    [10.97, 2.222, 0.77], // micro-groove 2
    [11.02, 2.25, 0.78],
    [11.41, rPlatformOuter, 0.82],
    [11.5, 2.15, 0.835], // coronal rim bevel
    [11.5, 1.58, 0.855], // flat platform seat
  ];

  let prevRing = collarBaseRing;
  for (const [y, r, vCoord] of collarProfile) {
    const nextRing = pushPolarRing(y, () => r, vCoord);
    connectRings(prevRing, nextRing);
    prevRing = nextRing;
  }

  // =========================================================================
  // 4. INTERNAL HEXAGON SOCKET & STEPPED BORE (y = 11.50 -> 8.50 mm)
  // =========================================================================
  const hexCircumRadius = 1.35; // Flat-to-flat ~2.34 mm
  const internalProfile: Array<[number, (theta: number) => number, number]> = [
    [11.18, () => 1.38, 0.875], // 45-deg coronal lead-in chamfer
    [11.02, (th) => hexRadiusAt(th, hexCircumRadius), 0.89], // top of internal hex
    [9.1, (th) => hexRadiusAt(th, hexCircumRadius), 0.92], // bottom of internal hex (1.92 mm hex height)
    [8.86, () => 1.03, 0.935], // conical step down to screw pilot bore
    [8.62, () => 1.02, 0.945], // top transition into internal helical screw bore
  ];

  for (const [y, rFn, vCoord] of internalProfile) {
    const nextRing = pushPolarRing(y, rFn, vCoord);
    connectRings(prevRing, nextRing);
    prevRing = nextRing;
  }
  const intHelixTopRing = prevRing;

  // =========================================================================
  // 5. INTERNAL HELICAL SCREW CHANNEL (y = 8.62 -> 5.50 mm, 6.0 mm total depth)
  // =========================================================================
  const intPitch = 0.4;
  const intTurns = 6;
  const intSteps = intTurns * N_SEG;
  const yIntStart = 5.72; // + 6 * 0.40 = 8.12, + 0.82*0.40 = 8.448 < 8.62
  const K_INT = INT_THREAD_PROFILE.length;

  const intHelixVerts: number[] = new Array((intSteps + 1) * K_INT);
  for (let i = 0; i <= intSteps; i++) {
    const u = i / N_SEG;
    const theta = u * Math.PI * 2;
    const uWrap = (i % N_SEG) / N_SEG;

    for (let k = 0; k < K_INT; k++) {
      const [phase, hNorm] = INT_THREAD_PROFILE[k];
      const y = yIntStart + (u + phase) * intPitch;
      // Internal thread crests protrude INWARD from major radius (1.04) to minor radius (0.86)
      const fade = smoothstep(5.82, 6.18, y) * (1 - smoothstep(8.1, 8.45, y));
      const r = 1.04 - 0.18 * fade * hNorm;
      const vCoord = 0.95 + clamp((8.62 - y) / 3.12, 0, 1) * 0.045;
      intHelixVerts[i * K_INT + k] = pushVertex(
        r * Math.cos(theta),
        y,
        r * Math.sin(theta),
        uWrap,
        vCoord,
      );
    }
  }

  const ihIdx = (i: number, k: number) => intHelixVerts[i * K_INT + k];

  // Reverse quad winding so normals point INWARD toward centerline (hollow bore)
  for (let i = 0; i < intSteps; i++) {
    for (let k = 0; k < K_INT - 1; k++) {
      addQuadInward(ihIdx(i, k), ihIdx(i, k + 1), ihIdx(i + 1, k + 1), ihIdx(i + 1, k));
    }
    if (i < intSteps - N_SEG) {
      addQuadInward(
        ihIdx(i, K_INT - 1),
        ihIdx(i + N_SEG, 0),
        ihIdx(i + 1 + N_SEG, 0),
        ihIdx(i + 1, K_INT - 1),
      );
    }
  }

  // Top internal wedge stitching intHelixTopRing (y = 8.52; wait - ensure intHelix top <= 8.52? Let's check!)
  // Wait: at i = intSteps - N_SEG, y_top_max = 5.75 + 6 * 0.42 = 8.27 + 0.82*0.42 = 8.61 > 8.52!
  // Let's adjust yIntStart to 5.65 so 5.65 + 6*0.42 + 0.42 = 8.59, or intPitch = 0.40 -> 5.72 + 6*0.40 + 0.40 = 8.52!
  // Better: adjust yIntStart = 5.72 and intPitch = 0.40 -> max y of internal helix = 5.72 + 7*0.40 = 8.52! Wait: let's make intHelixTopRing at y = 8.60!
  // Actually let's set yIntStart = 5.72, intPitch = 0.40 -> highest vertex at i=intSteps, k=K_INT-1 is 5.72 + (6 + 0.82)*0.40 = 8.448 < 8.52!
  // Wait: we already pushed intHelixVerts above with yIntStart = 5.75 and intPitch = 0.42 (max y = 5.75 + 6.82*0.42 = 8.614).
  // Let's simply use a clean loop with intPitch = 0.40 and yIntStart = 5.72? Since we haven't finished the file yet, let's fix those two constants right above when writing! Let's check: 5.72 + 6*0.40 + 0.40 = 8.52, and at y = 8.52 intHelixTopRing is at 8.52 -> wait, keep intHelixTopRing at 8.62 (above 8.448) so the wedge never folds! Let's double check:
  // If internalProfile ends at y = 8.62 and yIntStart = 5.72 with intPitch = 0.40:
  //   - Bottom of internal helix: y = 5.72 .. 6.12 -> stitches cleanly down to intBottomRing at y = 5.66, then drill-tip at y = 5.50 (total depth = 11.50 - 5.50 = 6.00 mm!).
  //   - Top of internal helix: y = 8.12 .. 8.52 -> stitches cleanly up to intHelixTopRing at y = 8.62!

  // Top internal wedge: connect top of internal helix UP to intHelixTopRing (inward normals)
  for (let m = 0; m < N_SEG; m++) {
    const mNext = (m + 1) % N_SEG;
    const iBot = intSteps - N_SEG + m;
    addQuadInward(
      ihIdx(iBot, K_INT - 1),
      intHelixTopRing[m],
      intHelixTopRing[mNext],
      ihIdx(iBot + 1, K_INT - 1),
    );
  }
  for (let k = 0; k < K_INT - 1; k++) {
    addTri(intHelixTopRing[0], ihIdx(intSteps, k + 1), ihIdx(intSteps, k));
  }
  addTri(intHelixTopRing[0], ihIdx(intSteps, 0), ihIdx(intSteps - N_SEG, K_INT - 1));

  // Bottom internal wedge: connect intBottomRing (y = 5.66) UP to bottom of internal helix
  const intBottomRing = pushPolarRing(5.66, () => 0.92, 0.99);
  for (let j = 0; j < N_SEG; j++) {
    const jNext = (j + 1) % N_SEG;
    addQuadInward(intBottomRing[j], ihIdx(j, 0), ihIdx(j + 1, 0), intBottomRing[jNext]);
  }
  for (let k = 0; k < K_INT - 1; k++) {
    addTri(intBottomRing[0], ihIdx(0, k), ihIdx(0, k + 1));
  }
  addTri(intBottomRing[0], ihIdx(0, K_INT - 1), ihIdx(N_SEG, 0));

  // Close the bottom of the 6.0 mm screw channel with a conical drill-point floor at y = 5.50 mm
  const yChannelBottom = config.lengthMm - config.internalChannelDepthMm; // 5.50 mm
  const poleChannelBottom = pushVertex(0, yChannelBottom, 0, 0.5, 1.0);
  for (let j = 0; j < N_SEG; j++) {
    const jNext = (j + 1) % N_SEG;
    addTri(poleChannelBottom, intBottomRing[jNext], intBottomRing[j]);
  }

  // Assemble BufferGeometry and apply creased normals for crisp machined bevels & hex corners
  const rawGeometry = new THREE.BufferGeometry();
  rawGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  rawGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  rawGeometry.setIndex(indices);

  const creasedGeometry = toCreasedNormals(rawGeometry, THREE.MathUtils.degToRad(42));
  rawGeometry.dispose();
  creasedGeometry.computeBoundingBox();
  creasedGeometry.computeBoundingSphere();

  return creasedGeometry;
}
