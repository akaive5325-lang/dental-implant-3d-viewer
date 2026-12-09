import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImplantViewport } from './components/ImplantViewport';
import { AnnotationOverlay } from './components/AnnotationOverlay';
import { ControlDock } from './components/ControlDock';
import { CameraPresetId, ProjectedAnnotation } from './types/implant';

export default function App() {
  const mainRef = useRef<HTMLElement | null>(null);
  const userToggledSpecRef = useRef<boolean>(false);

  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [isSection, setIsSection] = useState<boolean>(false);
  const [sliceZ, setSliceZ] = useState<number>(0);
  const [isWireframe, setIsWireframe] = useState<boolean>(false);
  const [showAnnotations, setShowAnnotations] = useState<boolean>(true);
  const [showDimensions, setShowDimensions] = useState<boolean>(true);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [specCollapsed, setSpecCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<ProjectedAnnotation[]>([]);
  const [pxPerMm, setPxPerMm] = useState<number>(32);
  const [cameraPreset, setCameraPreset] = useState<{
    id: CameraPresetId;
    nonce: number;
  }>({ id: 'perspective', nonce: 0 });

  useEffect(() => {
    const el = mainRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (!width || userToggledSpecRef.current) return;
      setSpecCollapsed(width < 768);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleToggleSpec = useCallback(() => {
    userToggledSpecRef.current = true;
    setSpecCollapsed((v) => !v);
  }, []);

  const handleToggleSection = useCallback(() => {
    setIsSection((prev) => {
      const next = !prev;
      if (next) {
        setCameraPreset((c) => ({ id: 'front', nonce: c.nonce + 1 }));
      }
      return next;
    });
  }, []);

  const handleSelectPreset = useCallback((id: CameraPresetId) => {
    setCameraPreset((c) => ({ id, nonce: c.nonce + 1 }));
  }, []);

  const handleResetView = useCallback(() => {
    setAutoRotate(false);
    setActiveAnnotationId(null);
    setCameraPreset((c) => ({ id: 'perspective', nonce: c.nonce + 1 }));
  }, []);

  return (
    <main
      ref={mainRef}
      className="relative w-full h-full overflow-hidden select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #ffffff 0%, #f1f5f9 62%, #e4ecf4 100%)',
      }}
    >
      {/* Subtle clinical lecture slide grid texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.16) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />

      {/* Dedicated 3D WebGL Viewport */}
      <ImplantViewport
        autoRotate={autoRotate}
        isSection={isSection}
        sliceZ={sliceZ}
        isWireframe={isWireframe}
        showAnnotations={showAnnotations}
        showDimensions={showDimensions}
        dockCollapsed={dockCollapsed}
        specCollapsed={specCollapsed}
        cameraPreset={cameraPreset}
        activeAnnotationId={activeAnnotationId}
        onAnnotationsUpdate={setAnnotations}
        onScaleUpdate={setPxPerMm}
      />

      {/* 3D-to-2D Projected Korean Anatomical Annotations */}
      <AnnotationOverlay
        visible={showAnnotations}
        annotations={annotations}
        activeId={activeAnnotationId}
        onSelect={setActiveAnnotationId}
      />

      {/* Lecture Slide HUD: Collapsible Spec Panel, Scale Bar & Bottom Control Dock */}
      <ControlDock
        autoRotate={autoRotate}
        onToggleAutoRotate={() => setAutoRotate((v) => !v)}
        isSection={isSection}
        onToggleSection={handleToggleSection}
        sliceZ={sliceZ}
        onChangeSliceZ={setSliceZ}
        isWireframe={isWireframe}
        onToggleWireframe={() => setIsWireframe((v) => !v)}
        showAnnotations={showAnnotations}
        onToggleAnnotations={() => setShowAnnotations((v) => !v)}
        showDimensions={showDimensions}
        onToggleDimensions={() => setShowDimensions((v) => !v)}
        activePreset={cameraPreset.id}
        onSelectPreset={handleSelectPreset}
        onResetView={handleResetView}
        dockCollapsed={dockCollapsed}
        onToggleDock={() => setDockCollapsed((v) => !v)}
        specCollapsed={specCollapsed}
        onToggleSpec={handleToggleSpec}
        pxPerMm={pxPerMm}
      />
    </main>
  );
}
