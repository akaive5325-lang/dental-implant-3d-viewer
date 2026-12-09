import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Grid3x3,
  RotateCcw,
  RotateCw,
  Ruler,
  Scissors,
  Tag,
} from 'lucide-react';
import { CameraPresetId, IMPLANT_SPECS } from '../types/implant';

interface ControlDockProps {
  autoRotate: boolean;
  onToggleAutoRotate: () => void;
  isSection: boolean;
  onToggleSection: () => void;
  sliceZ: number;
  onChangeSliceZ: (val: number) => void;
  isWireframe: boolean;
  onToggleWireframe: () => void;
  showAnnotations: boolean;
  onToggleAnnotations: () => void;
  showDimensions: boolean;
  onToggleDimensions: () => void;
  activePreset: CameraPresetId;
  onSelectPreset: (id: CameraPresetId) => void;
  onResetView: () => void;
  dockCollapsed: boolean;
  onToggleDock: () => void;
  specCollapsed: boolean;
  onToggleSpec: () => void;
  pxPerMm: number;
}

const PRESET_BUTTONS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'perspective', label: '입체 뷰' },
  { id: 'front', label: '정면(단면)' },
  { id: 'occlusal', label: '상부(육각)' },
  { id: 'apical', label: '근단부' },
];

export const ControlDock: React.FC<ControlDockProps> = ({
  autoRotate,
  onToggleAutoRotate,
  isSection,
  onToggleSection,
  sliceZ,
  onChangeSliceZ,
  isWireframe,
  onToggleWireframe,
  showAnnotations,
  onToggleAnnotations,
  showDimensions,
  onToggleDimensions,
  activePreset,
  onSelectPreset,
  onResetView,
  dockCollapsed,
  onToggleDock,
  specCollapsed,
  onToggleSpec,
  pxPerMm,
}) => {
  const candidateMm = [1, 2, 5, 10];
  let barMm = 5;
  for (const c of candidateMm) {
    const px = c * pxPerMm;
    if (px >= 56 && px <= 145) {
      barMm = c;
      break;
    }
    if (c === 10 && px < 56) barMm = 10;
    if (c === 1 && px > 145) barMm = 1;
  }
  const barWidthPx = Math.max(36, Math.min(180, Math.round(barMm * pxPerMm)));

  return (
    <>
      {/* Top-Left Compact & Collapsible Spec Panel */}
      <aside className="pointer-events-auto absolute top-3 left-3 sm:top-5 sm:left-5 z-20 w-[206px] sm:w-[234px] bg-white/95 border border-slate-200/90 rounded-lg shadow-sm px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-[13px] sm:text-[14px] font-bold tracking-tight text-slate-900 truncate">
              치과용 임플란트 픽스처
            </h1>
            <p className="text-[10.5px] sm:text-[11px] text-slate-500 font-mono-num truncate">
              Ø4.5 × 11.5 mm · 테이퍼형
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleSpec}
            aria-expanded={!specCollapsed}
            aria-label={specCollapsed ? '제원 펼치기' : '제원 접기'}
            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors shrink-0"
          >
            {specCollapsed ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>
        </div>

        {!specCollapsed && (
          <dl className="mt-2 pt-2 border-t border-slate-200/80 space-y-1 text-[11px]">
            {IMPLANT_SPECS.map((spec) => (
              <div
                key={spec.label}
                className="flex items-baseline justify-between gap-2"
              >
                <dt className="text-slate-500 shrink-0">{spec.label}</dt>
                <dd className="text-slate-900 font-medium text-right font-mono-num truncate">
                  {spec.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </aside>

      {/* Top-Right Compact Calibrated mm Scale Bar (unobtrusive, zero preset clutter) */}
      <div className="pointer-events-auto absolute top-3 right-3 sm:top-5 sm:right-5 z-20 bg-white/95 border border-slate-200/90 rounded-lg shadow-sm px-2.5 py-1.5 flex items-center gap-2.5">
        <span className="text-[10.5px] font-medium text-slate-500 whitespace-nowrap">
          축척
        </span>
        <div className="flex flex-col items-center">
          <div
            style={{ width: `${barWidthPx}px` }}
            className="h-1.5 border-x-2 border-b-2 border-slate-800 relative transition-[width] duration-150"
          >
            <div className="absolute left-1/2 bottom-0 w-px h-1 bg-slate-400 -translate-x-1/2" />
          </div>
          <span className="text-[10.5px] font-mono-num font-semibold text-slate-800 mt-0.5 leading-none">
            {barMm} mm
          </span>
        </div>
      </div>

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div
        className={`pointer-events-auto absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(960px,calc(100%-24px))] transition-transform duration-200 ease-out ${
          dockCollapsed ? 'translate-y-[calc(100%+16px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center -mt-7 mb-1">
          <button
            type="button"
            onClick={onToggleDock}
            aria-expanded={!dockCollapsed}
            className="inline-flex items-center gap-1 px-3 py-0.5 text-[11px] font-medium text-slate-700 bg-white/95 border border-slate-200 rounded-t-md shadow-sm hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <ChevronDown className="w-3.5 h-3.5" />
            <span>컨트롤 숨기기</span>
          </button>
        </div>

        <div className="bg-white/95 border border-slate-200/95 rounded-xl shadow-lg px-3 py-2 sm:px-3.5 sm:py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Interactive Inspection Toggles */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleSection}
                aria-pressed={isSection}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isSection
                    ? 'bg-sky-700 border-sky-700 text-white shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>단면 보기</span>
              </button>

              <button
                type="button"
                onClick={onToggleAutoRotate}
                aria-pressed={autoRotate}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  autoRotate
                    ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>자동 회전</span>
              </button>

              <button
                type="button"
                onClick={onToggleAnnotations}
                aria-pressed={showAnnotations}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  showAnnotations
                    ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>구조 주석</span>
              </button>

              <button
                type="button"
                onClick={onToggleDimensions}
                aria-pressed={showDimensions}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  showDimensions
                    ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>치수선</span>
              </button>

              <button
                type="button"
                onClick={onToggleWireframe}
                aria-pressed={isWireframe}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isWireframe
                    ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Grid3x3 className="w-3.5 h-3.5" />
                <span>와이어프레임</span>
              </button>
            </div>

            {/* Camera View Presets + Reset View */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200/80 rounded-lg">
                {PRESET_BUTTONS.map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => onSelectPreset(btn.id)}
                    className={`px-2 py-1 text-[11.5px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activePreset === btn.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onResetView}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>초기화</span>
              </button>
            </div>
          </div>

          {/* Section Plane Slider Row */}
          {isSection && (
            <div className="mt-2 pt-2 border-t border-slate-200/80 flex items-center gap-3">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-sky-800 whitespace-nowrap shrink-0">
                <Eye className="w-3.5 h-3.5" />
                <span>단면 절단 위치</span>
              </div>
              <input
                type="range"
                min={-2.25}
                max={2.25}
                step={0.05}
                value={sliceZ}
                onChange={(e) => onChangeSliceZ(parseFloat(e.target.value))}
                aria-label="단면 절단 위치 (mm)"
                className="clinical-slider flex-1 min-w-[120px]"
              />
              <span className="text-[11.5px] font-mono-num font-semibold text-slate-800 w-16 text-right shrink-0">
                {sliceZ >= 0 ? `+${sliceZ.toFixed(2)}` : sliceZ.toFixed(2)} mm
              </span>
              <button
                type="button"
                onClick={() => onChangeSliceZ(0)}
                className="px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap shrink-0"
              >
                중심축(0 mm)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Floating Re-Expand Trigger when Dock is collapsed */}
      {dockCollapsed && (
        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto absolute bottom-4 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium text-slate-700 bg-white/95 border border-slate-200 rounded-lg shadow-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <ChevronUp className="w-3.5 h-3.5" />
          <span>컨트롤 표시</span>
        </button>
      )}
    </>
  );
};
