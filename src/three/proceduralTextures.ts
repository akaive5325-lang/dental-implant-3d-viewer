import * as THREE from 'three';

export interface TitaniumTextureSet {
  albedoMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  capAlbedoMap: THREE.CanvasTexture;
  capRoughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates procedural titanium surface textures keyed by UV.y zone:
 *  - v in [0.00, 0.68]: SLA sandblasted / acid-etched body & threads (medium-cool titanium gray)
 *  - v in [0.68, 0.84]: Precision CNC-turned coronal collar (brighter brushed titanium)
 *  - v in [0.84, 1.00]: Recessed internal hex & 6 mm screw cavity (darker shadowed bore so void reads deeply)
 */
export function createTitaniumTextures(maxAnisotropy: number): TitaniumTextureSet {
  const width = 512;
  const height = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;

  const aImg = aCtx.createImageData(width, height);
  const rImg = rCtx.createImageData(width, height);
  const bImg = bCtx.createImageData(width, height);

  // Deterministic PRNG so textures are consistent across renders
  let seed = 133742;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let y = 0; y < height; y++) {
    // Canvas y=0 is top -> v = 1.0 in Three.js CanvasTexture (flipY = true)
    const v = 1 - y / (height - 1);

    const turningRing = Math.sin(v * Math.PI * 240) * 0.5 + 0.5;
    const fineLathe = Math.sin(v * Math.PI * 520) * 0.5 + 0.5;

    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const grain = rand() - 0.5;
      const microPit = rand() > 0.92 ? -1 : 0;

      let baseR = 140;
      let baseG = 146;
      let baseB = 154;
      let roughVal = 0.36;
      let bumpVal = 128;

      if (v < 0.68) {
        // SLA sandblasted + acid-etched titanium fixture body (rich contrast against white slide)
        const sla = grain * 14 + microPit * 10 + (turningRing - 0.5) * 4;
        baseR = 134 + sla;
        baseG = 140 + sla;
        baseB = 148 + sla;
        roughVal = 0.37 + grain * 0.06;
        bumpVal = 128 + grain * 42 + microPit * 24;
      } else if (v < 0.84) {
        // Smooth machined coronal collar (brighter brushed titanium)
        const lathe = (turningRing - 0.5) * 7 + (fineLathe - 0.5) * 4 + grain * 4;
        baseR = 172 + lathe;
        baseG = 178 + lathe;
        baseB = 186 + lathe;
        roughVal = 0.23 + (turningRing - 0.5) * 0.03 + grain * 0.02;
        bumpVal = 128 + (turningRing - 0.5) * 14 + grain * 6;
      } else {
        // Internal hex socket & screw channel: natural depth AO darkening toward bore bottom
        const depthT = Math.max(0, Math.min(1, (v - 0.84) / 0.16));
        const aoShade = 1.0 - 0.42 * depthT; // Darkens from ~114 at top hex to ~66 at screw channel tip
        const innerLathe = (fineLathe - 0.5) * 7 + grain * 5;
        baseR = (112 + innerLathe) * aoShade;
        baseG = (118 + innerLathe) * aoShade;
        baseB = (128 + innerLathe) * aoShade;
        roughVal = 0.42 + depthT * 0.14 + grain * 0.03;
        bumpVal = 128 + (fineLathe - 0.5) * 14 + grain * 8;
      }

      aImg.data[idx] = Math.max(0, Math.min(255, baseR));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, baseG));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, baseB));
      aImg.data[idx + 3] = 255;

      const rByte = Math.max(0, Math.min(255, Math.round(roughVal * 255)));
      rImg.data[idx] = rByte;
      rImg.data[idx + 1] = rByte;
      rImg.data[idx + 2] = rByte;
      rImg.data[idx + 3] = 255;

      const bByte = Math.max(0, Math.min(255, Math.round(bumpVal)));
      bImg.data[idx] = bByte;
      bImg.data[idx + 1] = bByte;
      bImg.data[idx + 2] = bByte;
      bImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  // Cross-section solid cut face texture: clean lighter-machined titanium with subtle 45-deg engineering hatch
  const capSize = 512;
  const capAlbedoCanvas = document.createElement('canvas');
  capAlbedoCanvas.width = capSize;
  capAlbedoCanvas.height = capSize;
  const caCtx = capAlbedoCanvas.getContext('2d')!;

  const capRoughCanvas = document.createElement('canvas');
  capRoughCanvas.width = capSize;
  capRoughCanvas.height = capSize;
  const crCtx = capRoughCanvas.getContext('2d')!;

  // Base lighter-machined titanium shade (distinct against white slide AND dark inner cavity)
  caCtx.fillStyle = '#adb7c4';
  caCtx.fillRect(0, 0, capSize, capSize);

  crCtx.fillStyle = 'rgb(142, 142, 142)'; // ~0.56 roughness
  crCtx.fillRect(0, 0, capSize, capSize);

  // Seamless 45-degree diagonal engineering section hatch lines
  caCtx.strokeStyle = 'rgba(71, 85, 105, 0.34)';
  caCtx.lineWidth = 2.2;
  crCtx.strokeStyle = 'rgb(178, 178, 178)';
  crCtx.lineWidth = 2.2;

  const step = 16; // seamless tile divisor of 512
  for (let d = -capSize; d < capSize * 2; d += step) {
    caCtx.beginPath();
    caCtx.moveTo(d, 0);
    caCtx.lineTo(d + capSize, capSize);
    caCtx.stroke();

    crCtx.beginPath();
    crCtx.moveTo(d, 0);
    crCtx.lineTo(d + capSize, capSize);
    crCtx.stroke();
  }

  const capAlbedoMap = new THREE.CanvasTexture(capAlbedoCanvas);
  capAlbedoMap.colorSpace = THREE.SRGBColorSpace;
  capAlbedoMap.wrapS = THREE.RepeatWrapping;
  capAlbedoMap.wrapT = THREE.RepeatWrapping;
  capAlbedoMap.repeat.set(4, 7.75); // Matches 7.2 x 14 mm plane aspect (~1:1.94) so hatch stays true 45 deg
  capAlbedoMap.anisotropy = maxAnisotropy;

  const capRoughnessMap = new THREE.CanvasTexture(capRoughCanvas);
  capRoughnessMap.colorSpace = THREE.NoColorSpace;
  capRoughnessMap.wrapS = THREE.RepeatWrapping;
  capRoughnessMap.wrapT = THREE.RepeatWrapping;
  capRoughnessMap.repeat.set(4, 7.75);
  capRoughnessMap.anisotropy = maxAnisotropy;

  return {
    albedoMap,
    roughnessMap,
    bumpMap,
    capAlbedoMap,
    capRoughnessMap,
    dispose: () => {
      albedoMap.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
      capAlbedoMap.dispose();
      capRoughnessMap.dispose();
    },
  };
}
