import * as THREE from 'three';

export interface DimensionLinesGroup {
  group: THREE.Group;
  internalChannelGroup: THREE.Group;
  dispose: () => void;
}

function createTextSprite(
  text: string,
  color = '#0f172a',
  bgColor = 'rgba(248, 250, 252, 0.92)',
  borderColor = 'rgba(148, 163, 184, 0.55)',
  maxAnisotropy = 4,
): { sprite: THREE.Sprite; texture: THREE.CanvasTexture; material: THREE.SpriteMaterial } {
  const canvas = document.createElement('canvas');
  const dpr = 2;
  const fontSize = 26 * dpr;
  const padX = 16 * dpr;
  const padY = 8 * dpr;

  const ctx = canvas.getContext('2d')!;
  ctx.font = `600 ${fontSize}px "JetBrains Mono", "Noto Sans KR", monospace`;
  const metrics = ctx.measureText(text);
  const w = Math.ceil(metrics.width + padX * 2);
  const h = Math.ceil(fontSize + padY * 2);

  canvas.width = w;
  canvas.height = h;

  ctx.font = `600 ${fontSize}px "JetBrains Mono", "Noto Sans KR", monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  // Crisp subtle engineering tag background
  const r = 8 * dpr;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, r);
  ctx.fill();

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.5 * dpr;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);
  const worldHeight = 0.68;
  sprite.scale.set((w / h) * worldHeight, worldHeight, 1);
  sprite.renderOrder = 20;

  return { sprite, texture, material };
}

export function createDimensionLines(maxAnisotropy: number): DimensionLinesGroup {
  const group = new THREE.Group();
  group.name = 'DimensionLines';

  const disposables: Array<{ dispose: () => void }> = [];

  const lineMat = new THREE.LineBasicMaterial({
    color: 0x475569,
    transparent: true,
    opacity: 0.72,
  });
  disposables.push(lineMat);

  const accentLineMat = new THREE.LineBasicMaterial({
    color: 0x0369a1,
    transparent: true,
    opacity: 0.85,
  });
  disposables.push(accentLineMat);

  // Helper to push line segments
  const addLineSegs = (
    pts: number[],
    mat: THREE.LineBasicMaterial,
    parent: THREE.Object3D,
  ) => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    disposables.push(geom);
    const lines = new THREE.LineSegments(geom, mat);
    lines.renderOrder = 15;
    parent.add(lines);
  };

  // 1. Overall Length: 11.5 mm (left side at x = -3.35)
  const xLen = -3.35;
  addLineSegs(
    [
      // Main vertical line
      xLen, 0.0, 0, xLen, 11.5, 0,
      // Top & bottom extension ticks toward implant
      -0.4, 0.0, 0, xLen - 0.25, 0.0, 0,
      -2.45, 11.5, 0, xLen - 0.25, 11.5, 0,
      // Arrowheads
      xLen, 0.0, 0, xLen - 0.14, 0.35, 0,
      xLen, 0.0, 0, xLen + 0.14, 0.35, 0,
      xLen, 11.5, 0, xLen - 0.14, 11.15, 0,
      xLen, 11.5, 0, xLen + 0.14, 11.15, 0,
    ],
    lineMat,
    group,
  );
  const lenLbl = createTextSprite('11.5 mm', '#0f172a', 'rgba(255,255,255,0.94)', 'rgba(100,116,139,0.45)', maxAnisotropy);
  lenLbl.sprite.position.set(xLen - 0.1, 5.75, 0);
  group.add(lenLbl.sprite);
  disposables.push(lenLbl.texture, lenLbl.material);

  // 2. Coronal Platform Diameter: Ø4.5 mm (above platform at y = 12.55)
  const yTop = 12.55;
  addLineSegs(
    [
      -2.25, yTop, 0, 2.25, yTop, 0,
      -2.25, 11.65, 0, -2.25, yTop + 0.22, 0,
      2.25, 11.65, 0, 2.25, yTop + 0.22, 0,
      -2.25, yTop, 0, -1.9, yTop + 0.14, 0,
      -2.25, yTop, 0, -1.9, yTop - 0.14, 0,
      2.25, yTop, 0, 1.9, yTop + 0.14, 0,
      2.25, yTop, 0, 1.9, yTop - 0.14, 0,
    ],
    lineMat,
    group,
  );
  const platLbl = createTextSprite('Ø4.5 mm', '#0f172a', 'rgba(255,255,255,0.94)', 'rgba(100,116,139,0.45)', maxAnisotropy);
  platLbl.sprite.position.set(0, yTop + 0.58, 0);
  group.add(platLbl.sprite);
  disposables.push(platLbl.texture, platLbl.material);

  // 3. Apical Diameter: Ø3.0 mm (below apex at y = -0.95)
  const yBot = -0.95;
  addLineSegs(
    [
      -1.5, yBot, 0, 1.5, yBot, 0,
      -1.5, 1.35, 0, -1.5, yBot - 0.22, 0,
      1.5, 1.35, 0, 1.5, yBot - 0.22, 0,
      -1.5, yBot, 0, -1.15, yBot + 0.13, 0,
      -1.5, yBot, 0, -1.15, yBot - 0.13, 0,
      1.5, yBot, 0, 1.15, yBot + 0.13, 0,
      1.5, yBot, 0, 1.15, yBot - 0.13, 0,
    ],
    lineMat,
    group,
  );
  const apexLbl = createTextSprite('Ø3.0 mm', '#0f172a', 'rgba(255,255,255,0.94)', 'rgba(100,116,139,0.45)', maxAnisotropy);
  apexLbl.sprite.position.set(0, yBot - 0.56, 0);
  group.add(apexLbl.sprite);
  disposables.push(apexLbl.texture, apexLbl.material);

  // 4. Internal Screw Channel Depth: 6.0 mm (shown cleanly when cross-section is active)
  const internalChannelGroup = new THREE.Group();
  internalChannelGroup.name = 'InternalChannelDimension';
  const xInt = 3.25;
  addLineSegs(
    [
      xInt, 5.5, 0, xInt, 11.5, 0,
      0.2, 5.5, 0, xInt + 0.25, 5.5, 0,
      2.3, 11.5, 0, xInt + 0.25, 11.5, 0,
      xInt, 5.5, 0, xInt - 0.14, 5.85, 0,
      xInt, 5.5, 0, xInt + 0.14, 5.85, 0,
      xInt, 11.5, 0, xInt - 0.14, 11.15, 0,
      xInt, 11.5, 0, xInt + 0.14, 11.15, 0,
    ],
    accentLineMat,
    internalChannelGroup,
  );
  const chLbl = createTextSprite('내부 채널 6.0 mm', '#0369a1', 'rgba(240,249,255,0.96)', 'rgba(3,105,161,0.45)', maxAnisotropy);
  chLbl.sprite.position.set(xInt + 0.15, 8.5, 0);
  internalChannelGroup.add(chLbl.sprite);
  disposables.push(chLbl.texture, chLbl.material);
  group.add(internalChannelGroup);

  return {
    group,
    internalChannelGroup,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
