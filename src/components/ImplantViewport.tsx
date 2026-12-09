import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraPresetId,
  IMPLANT_ANNOTATIONS,
  ProjectedAnnotation,
} from '../types/implant';
import { createDentalImplantGeometry } from '../three/implantGeometry';
import { createTitaniumTextures } from '../three/proceduralTextures';
import { createDimensionLines } from '../three/dimensionLines';

export interface ImplantViewportProps {
  autoRotate: boolean;
  isSection: boolean;
  sliceZ: number; // -2.25 to +2.25 mm
  isWireframe: boolean;
  showAnnotations: boolean;
  showDimensions: boolean;
  dockCollapsed: boolean;
  specCollapsed: boolean;
  cameraPreset: { id: CameraPresetId; nonce: number };
  activeAnnotationId: string | null;
  onAnnotationsUpdate: (items: ProjectedAnnotation[]) => void;
  onScaleUpdate: (pxPerMm: number) => void;
}

// Reusable math objects outside render loop (zero per-frame allocations)
const _projVec = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _toAnchor = new THREE.Vector3();

const IMPLANT_CENTER_Y = 5.75;

const PRESET_SPECS: Record<
  CameraPresetId,
  {
    dir: [number, number, number];
    targetY: number;
    boxW: number;
    boxH: number;
  }
> = {
  perspective: {
    dir: [0.46, 0.22, 0.86],
    targetY: IMPLANT_CENTER_Y,
    boxW: 9.8,
    boxH: 15.8,
  },
  front: {
    dir: [0, 0, 1],
    targetY: IMPLANT_CENTER_Y,
    boxW: 9.8,
    boxH: 15.8,
  },
  occlusal: {
    dir: [0.001, 0.94, 0.34],
    targetY: 9.6,
    boxW: 7.4,
    boxH: 7.4,
  },
  apical: {
    dir: [0.48, -0.3, 0.82],
    targetY: 5.2,
    boxW: 9.4,
    boxH: 15.0,
  },
};

function computeSafeBounds(
  w: number,
  h: number,
  dockCollapsed: boolean,
  isSection: boolean,
  specCollapsed: boolean,
) {
  const isWide = w >= 768;
  const safeLeft = isWide ? (specCollapsed ? 28 : 236) : 16;
  const safeRight = isWide ? 28 : 16;
  const safeTop = isWide ? 24 : specCollapsed ? 64 : 172;
  const safeBottom = dockCollapsed ? 58 : isSection ? 156 : 112;

  const safeW = Math.max(180, w - safeLeft - safeRight);
  const safeH = Math.max(180, h - safeTop - safeBottom);
  const safeCenterX = safeLeft + safeW / 2;
  const safeCenterY = safeTop + safeH / 2;

  return { safeLeft, safeRight, safeTop, safeBottom, safeW, safeH, safeCenterX, safeCenterY };
}

function computeFittedPreset(
  presetId: CameraPresetId,
  fovDeg: number,
  w: number,
  h: number,
  dockCollapsed: boolean,
  isSection: boolean,
  specCollapsed: boolean,
) {
  const spec = PRESET_SPECS[presetId];
  const safeW_px = Math.max(180, w);
  const safeH_px = Math.max(180, h);
  const { safeTop, safeBottom, safeW, safeH } = computeSafeBounds(
    safeW_px,
    safeH_px,
    dockCollapsed,
    isSection,
    specCollapsed,
  );

  const aspect = safeW_px / safeH_px;
  const vFov = THREE.MathUtils.degToRad(fovDeg);
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfH = tanHalfV * aspect;

  const vertRatio = (safeH / safeH_px) * 0.86;
  const horizRatio = (safeW / safeW_px) * 0.8;

  const distY = spec.boxH / 2 / (tanHalfV * Math.max(0.2, vertRatio));
  const distX = spec.boxW / 2 / (tanHalfH * Math.max(0.2, horizRatio));
  const dist = Math.max(distX, distY);

  // Shift look target vertically so the fixture sits centered in the dock-free vertical area
  const safeCenterY = safeTop + safeH / 2;
  const centerShiftPx = safeCenterY - safeH_px / 2;
  const worldPerPx = (2 * tanHalfV * dist) / safeH_px;

  const target = new THREE.Vector3(0, spec.targetY, 0);
  if (presetId === 'occlusal') {
    target.z -= centerShiftPx * worldPerPx;
  } else {
    target.y += centerShiftPx * worldPerPx;
  }

  const dir = new THREE.Vector3(...spec.dir).normalize();
  const pos = target.clone().addScaledVector(dir, dist);

  return { pos, target };
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.04,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.20)');
  grad.addColorStop(0.45, 'rgba(30, 41, 59, 0.08)');
  grad.addColorStop(1, 'rgba(30, 41, 59, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const ImplantViewport: React.FC<ImplantViewportProps> = ({
  autoRotate,
  isSection,
  sliceZ,
  isWireframe,
  showAnnotations,
  showDimensions,
  dockCollapsed,
  specCollapsed,
  cameraPreset,
  activeAnnotationId,
  onAnnotationsUpdate,
  onScaleUpdate,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const propsRef = useRef({
    autoRotate,
    isSection,
    sliceZ,
    isWireframe,
    showAnnotations,
    showDimensions,
    dockCollapsed,
    specCollapsed,
    activeAnnotationId,
    onAnnotationsUpdate,
    onScaleUpdate,
  });
  propsRef.current = {
    autoRotate,
    isSection,
    sliceZ,
    isWireframe,
    showAnnotations,
    showDimensions,
    dockCollapsed,
    specCollapsed,
    activeAnnotationId,
    onAnnotationsUpdate,
    onScaleUpdate,
  };

  const sceneCtrlRef = useRef<{
    applyState: () => void;
    refreshProjections: () => void;
    triggerPreset: (id: CameraPresetId) => void;
    requestRender: () => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const getSize = () => ({
      w: Math.max(1, container.clientWidth || window.innerWidth || 800),
      h: Math.max(1, container.clientHeight || window.innerHeight || 600),
    });
    const initialSize = getSize();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      stencil: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialSize.w, initialSize.h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap; // r187+ (PCFSoftShadowMap removed)
    renderer.setClearColor(0x000000, 0);

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRenderTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      34,
      initialSize.w / initialSize.h,
      0.2,
      240,
    );

    const initialFit = computeFittedPreset(
      'perspective',
      camera.fov,
      initialSize.w,
      initialSize.h,
      propsRef.current.dockCollapsed,
      propsRef.current.isSection,
      propsRef.current.specCollapsed,
    );
    camera.position.copy(initialFit.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(initialFit.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.minDistance = 8.0;
    controls.maxDistance = 95;
    controls.autoRotate = propsRef.current.autoRotate;
    controls.autoRotateSpeed = 1.6;
    controls.update();

    // 3-Point Studio Lighting + Cool Rim (paired with RoomEnvironment IBL)
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    keyLight.position.set(12, 19, 14);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 50;
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xcbd5e1, 1.05);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.55);
    rimLight.position.set(-11, 11, -13);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xf8fafc, 0.9);
    fillLight.position.set(-12, 5, 10);
    scene.add(fillLight);

    // Contact shadow plane beneath fixture
    const shadowTex = createContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(11, 11);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.75,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -1.95, 0);
    scene.add(shadowPlane);

    // Implant Fixture Geometry & Titanium PBR Materials
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createTitaniumTextures(maxAniso);
    const implantGeo = createDentalImplantGeometry();

    // Clipping plane along Z axis: normal (0, 0, -1) keeps z <= sliceZ, exposing interior toward +Z
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), propsRef.current.sliceZ);

    const titaniumMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.albedoMap,
      roughnessMap: textures.roughnessMap,
      bumpMap: textures.bumpMap,
      bumpScale: 0.018,
      metalness: 0.86,
      roughness: 1.0, // modulated by roughnessMap (0.23..0.56)
      envMapIntensity: 1.15,
      clearcoat: 0.05,
      clearcoatRoughness: 0.35,
      clipShadows: true,
    });

    const implantMesh = new THREE.Mesh(implantGeo, titaniumMat);
    implantMesh.castShadow = !isSoftwareGl;
    implantMesh.receiveShadow = !isSoftwareGl;
    implantMesh.renderOrder = 4;
    scene.add(implantMesh);

    // Stencil Cross-Section Capping Passes (exact watertight solid cut face)
    const backStencilMat = new THREE.MeshBasicMaterial({
      depthWrite: false,
      depthTest: false,
      colorWrite: false,
      side: THREE.BackSide,
      stencilWrite: true,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilFail: THREE.IncrementWrapStencilOp,
      stencilZFail: THREE.IncrementWrapStencilOp,
      stencilZPass: THREE.IncrementWrapStencilOp,
      clippingPlanes: [clipPlane],
    });
    const backStencilMesh = new THREE.Mesh(implantGeo, backStencilMat);
    backStencilMesh.renderOrder = 1;
    scene.add(backStencilMesh);

    const frontStencilMat = new THREE.MeshBasicMaterial({
      depthWrite: false,
      depthTest: false,
      colorWrite: false,
      side: THREE.FrontSide,
      stencilWrite: true,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilFail: THREE.DecrementWrapStencilOp,
      stencilZFail: THREE.DecrementWrapStencilOp,
      stencilZPass: THREE.DecrementWrapStencilOp,
      clippingPlanes: [clipPlane],
    });
    const frontStencilMesh = new THREE.Mesh(implantGeo, frontStencilMat);
    frontStencilMesh.renderOrder = 2;
    scene.add(frontStencilMesh);

    // Hatched, satin-machined titanium cut-face cap (distinct against white slide & dark recessed cavity)
    const capPlaneGeo = new THREE.PlaneGeometry(7.2, 14.0);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.capAlbedoMap,
      roughnessMap: textures.capRoughnessMap,
      metalness: 0.25,
      roughness: 1.0,
      envMapIntensity: 0.65,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.ZeroStencilOp,
      stencilZFail: THREE.ZeroStencilOp,
      stencilZPass: THREE.ZeroStencilOp,
    });
    const capMesh = new THREE.Mesh(capPlaneGeo, capMat);
    capMesh.position.set(0, IMPLANT_CENTER_Y, propsRef.current.sliceZ);
    capMesh.renderOrder = 3;
    scene.add(capMesh);

    // 3D CAD Dimension Lines
    const dimLines = createDimensionLines(maxAniso);
    scene.add(dimLines.group);

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let isTransitioning = false;
    let isUpdatingControls = false;
    let prevClippingEnabled: boolean | null = null;
    let prevWireframe: boolean | null = null;
    let lastTime = performance.now();
    let lastScaleRounded = -1;
    let lastAnnSignature = '';

    const updateScreenProjections = () => {
      const { w, h } = getSize();

      const dist = camera.position.distanceTo(controls.target);
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const visibleHeightMm = 2 * Math.tan(vFov / 2) * dist;
      const pxPerMm = h / Math.max(0.001, visibleHeightMm);
      const roundedScale = Math.round(pxPerMm * 10) / 10;
      if (roundedScale !== lastScaleRounded) {
        lastScaleRounded = roundedScale;
        propsRef.current.onScaleUpdate(pxPerMm);
      }

      if (!propsRef.current.showAnnotations) return;

      const {
        safeLeft,
        safeRight,
        safeTop,
        safeBottom,
        safeCenterX,
      } = computeSafeBounds(
        w,
        h,
        propsRef.current.dockCollapsed,
        propsRef.current.isSection,
        propsRef.current.specCollapsed,
      );

      _camDir.copy(camera.position).sub(controls.target).normalize();

      const rawProjected: ProjectedAnnotation[] = IMPLANT_ANNOTATIONS.map((ann) => {
        const anchorZ =
          ann.id === 'internal-hex' && propsRef.current.isSection
            ? Math.min(ann.anchor[2], propsRef.current.sliceZ - 0.15)
            : ann.anchor[2];

        _projVec.set(ann.anchor[0], ann.anchor[1], anchorZ);

        _toAnchor.set(ann.anchor[0], 0, anchorZ);
        const facingAway =
          _toAnchor.lengthSq() > 0.2 && _toAnchor.dot(_camDir) < -0.55;

        _projVec.project(camera);
        const ax = ((_projVec.x + 1) / 2) * w;
        const ay = ((-_projVec.y + 1) / 2) * h;

        const isMobile = w < 768;
        const xSpread = isMobile ? Math.min(92, w * 0.24) : Math.min(185, w * 0.15);

        const minLabelY = safeTop + 26;
        const maxLabelY = h - safeBottom - 26;
        const ly = Math.max(minLabelY, Math.min(maxLabelY, ay + (ann.yBiasPx ?? 0)));

        // Keep left-side labels clear of the top-left spec panel
        const specBottomClearY = isMobile ? safeTop : propsRef.current.specCollapsed ? 85 : 215;
        const effectiveLeftMargin = !isMobile && ly < specBottomClearY ? 260 : 18;
        const minLeftLabelX = Math.max(safeLeft, effectiveLeftMargin) + 152;
        const maxRightLabelX = w - safeRight - 152;

        const lx =
          ann.side === 'right'
            ? Math.max(ax + 44, Math.min(maxRightLabelX, safeCenterX + xSpread))
            : Math.min(ax - 44, Math.max(minLeftLabelX, safeCenterX - xSpread));

        const visible =
          Number.isFinite(ax) &&
          Number.isFinite(ay) &&
          _projVec.z >= -1 &&
          _projVec.z <= 1;

        return {
          id: ann.id,
          label: ann.label,
          subLabel: ann.subLabel,
          description: ann.description,
          side: ann.side,
          anchorX: ax,
          anchorY: ay,
          labelX: lx,
          labelY: ly,
          visible,
          occluded:
            (ann.requiresSection && !propsRef.current.isSection && _camDir.y < 0.45) ||
            facingAway,
        };
      });

      // Vertical de-overlap pass separately for left & right label columns
      const minGapY = 52;
      for (const side of ['left', 'right'] as const) {
        const col = rawProjected
          .filter((p) => p.side === side && p.visible)
          .sort((a, b) => a.labelY - b.labelY);
        for (let i = 1; i < col.length; i++) {
          if (col[i].labelY - col[i - 1].labelY < minGapY) {
            col[i].labelY = col[i - 1].labelY + minGapY;
          }
        }
        const maxLabelY = h - safeBottom - 22;
        if (col.length > 0 && col[col.length - 1].labelY > maxLabelY) {
          col[col.length - 1].labelY = maxLabelY;
          for (let i = col.length - 2; i >= 0; i--) {
            if (col[i + 1].labelY - col[i].labelY < minGapY) {
              col[i].labelY = col[i + 1].labelY - minGapY;
            }
          }
        }
      }

      const sig = rawProjected
        .map(
          (p) =>
            `${p.id}:${Math.round(p.anchorX)},${Math.round(p.anchorY)},${Math.round(
              p.labelX,
            )},${Math.round(p.labelY)},${p.visible ? 1 : 0},${p.occluded ? 1 : 0}`,
        )
        .join('|');

      if (sig !== lastAnnSignature) {
        lastAnnSignature = sig;
        propsRef.current.onAnnotationsUpdate(rawProjected);
      }
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        timerId = window.setTimeout(cb, 60);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let polls = 0;
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        polls++;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED && polls < 20) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(cb, 60);
        }
      };
      timerId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;

      rafId = requestAnimationFrame(() => {
        if (disposed) {
          renderBusy = false;
          return;
        }
        renderDirty = false;
        let keepLooping = false;

        try {
          const now = performance.now();
          const delta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
          lastTime = now;

          if (isTransitioning) {
            const dampFactor = 8.5;
            camera.position.x = THREE.MathUtils.damp(
              camera.position.x,
              _targetPos.x,
              dampFactor,
              delta,
            );
            camera.position.y = THREE.MathUtils.damp(
              camera.position.y,
              _targetPos.y,
              dampFactor,
              delta,
            );
            camera.position.z = THREE.MathUtils.damp(
              camera.position.z,
              _targetPos.z,
              dampFactor,
              delta,
            );
            controls.target.x = THREE.MathUtils.damp(
              controls.target.x,
              _targetLook.x,
              dampFactor,
              delta,
            );
            controls.target.y = THREE.MathUtils.damp(
              controls.target.y,
              _targetLook.y,
              dampFactor,
              delta,
            );
            controls.target.z = THREE.MathUtils.damp(
              controls.target.z,
              _targetLook.z,
              dampFactor,
              delta,
            );

            if (
              camera.position.distanceTo(_targetPos) < 0.02 &&
              controls.target.distanceTo(_targetLook) < 0.02
            ) {
              camera.position.copy(_targetPos);
              controls.target.copy(_targetLook);
              isTransitioning = false;
            }
          }

          isUpdatingControls = true;
          let controlsChanged = false;
          try {
            controlsChanged = controls.update();
          } finally {
            isUpdatingControls = false;
          }

          renderer.render(scene, camera);
          updateScreenProjections();

          keepLooping =
            propsRef.current.autoRotate ||
            isTransitioning ||
            (controls.enableDamping && controlsChanged);
        } catch (err) {
          console.error('ImplantViewport render error:', err);
          isTransitioning = false;
        }

        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (renderDirty || keepLooping) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    };

    const applyState = () => {
      const {
        autoRotate: ar,
        isSection: sec,
        sliceZ: sz,
        isWireframe: wf,
        showDimensions: sd,
      } = propsRef.current;

      controls.autoRotate = ar;
      clipPlane.constant = sz;
      capMesh.position.z = sz;

      renderer.localClippingEnabled = sec;
      titaniumMat.wireframe = wf;
      titaniumMat.clippingPlanes = sec ? [clipPlane] : null;
      titaniumMat.side = wf && sec ? THREE.DoubleSide : THREE.FrontSide;
      if (prevClippingEnabled !== sec || prevWireframe !== wf) {
        prevClippingEnabled = sec;
        prevWireframe = wf;
        titaniumMat.needsUpdate = true;
      }

      const showCap = sec && !wf;
      backStencilMesh.visible = showCap;
      frontStencilMesh.visible = showCap;
      capMesh.visible = showCap;

      dimLines.group.visible = sd;
      dimLines.internalChannelGroup.visible = sd && sec;

      lastAnnSignature = '';
      requestRender();
    };

    const refreshProjections = () => {
      lastAnnSignature = '';
      requestRender();
    };

    const triggerPreset = (id: CameraPresetId) => {
      const { w, h } = getSize();
      const fit = computeFittedPreset(
        id,
        camera.fov,
        w,
        h,
        propsRef.current.dockCollapsed,
        propsRef.current.isSection,
        propsRef.current.specCollapsed,
      );
      _targetPos.copy(fit.pos);
      _targetLook.copy(fit.target);
      isTransitioning = true;
      lastTime = performance.now();
      requestRender();
    };

    sceneCtrlRef.current = {
      applyState,
      refreshProjections,
      triggerPreset,
      requestRender,
    };

    const handleControlStart = () => {
      isTransitioning = false;
    };
    const handleControlChange = () => {
      if (isUpdatingControls) return;
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    let lastW = initialSize.w;
    let lastH = initialSize.h;
    const handleResize = () => {
      if (!container || disposed) return;
      const { w, h } = getSize();
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      lastAnnSignature = '';
      requestRender();
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            handleResize();
          })
        : null;
    resizeObserver?.observe(container);
    window.addEventListener('resize', handleResize);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    const handleContextRestored = () => {
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    applyState();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      implantGeo.dispose();
      capPlaneGeo.dispose();
      shadowPlaneGeo.dispose();
      titaniumMat.dispose();
      backStencilMat.dispose();
      frontStencilMat.dispose();
      capMat.dispose();
      shadowPlaneMat.dispose();
      shadowTex.dispose();
      textures.dispose();
      dimLines.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneCtrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneCtrlRef.current?.applyState();
  }, [autoRotate, isSection, sliceZ, isWireframe, showAnnotations, showDimensions]);

  useEffect(() => {
    sceneCtrlRef.current?.refreshProjections();
  }, [dockCollapsed, specCollapsed, isSection]);

  useEffect(() => {
    if (cameraPreset.nonce === 0) return;
    sceneCtrlRef.current?.triggerPreset(cameraPreset.id);
  }, [cameraPreset]);

  return (
    <div
      ref={mountRef}
      className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      aria-label="3D 치과용 임플란트 픽스처 뷰포트"
    />
  );
};
