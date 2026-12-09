import React from 'react';
import { ProjectedAnnotation } from '../types/implant';

interface AnnotationOverlayProps {
  visible: boolean;
  annotations: ProjectedAnnotation[];
  activeId: string | null;
  onSelect: (id: string | null) => void;
}

export const AnnotationOverlay: React.FC<AnnotationOverlayProps> = ({
  visible,
  annotations,
  activeId,
  onSelect,
}) => {
  if (!visible || annotations.length === 0) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      aria-label="임플란트 해부학적 명칭 주석"
    >
      {/* SVG Leader Lines */}
      <svg className="absolute inset-0 w-full h-full">
        {annotations.map((item) => {
          if (!item.visible) return null;
          const isSelected = activeId === item.id;
          const elbowX =
            item.side === 'right'
              ? item.anchorX + (item.labelX - item.anchorX) * 0.45
              : item.anchorX + (item.labelX - item.anchorX) * 0.45;
          const strokeColor = isSelected
            ? '#0369a1'
            : item.occluded
            ? 'rgba(100, 116, 139, 0.35)'
            : 'rgba(51, 65, 85, 0.72)';

          return (
            <g key={item.id}>
              <polyline
                points={`${item.anchorX},${item.anchorY} ${elbowX},${item.labelY} ${item.labelX},${item.labelY}`}
                fill="none"
                stroke={strokeColor}
                strokeWidth={isSelected ? 1.75 : 1.2}
                strokeDasharray={item.occluded ? '3 3' : undefined}
              />
              <circle
                cx={item.anchorX}
                cy={item.anchorY}
                r={isSelected ? 4.2 : 3.2}
                fill={isSelected ? '#0369a1' : '#ffffff'}
                stroke={isSelected ? '#ffffff' : strokeColor}
                strokeWidth={1.6}
              />
            </g>
          );
        })}
      </svg>

      {/* Semantic HTML Callout Labels */}
      {annotations.map((item) => {
        if (!item.visible) return null;
        const isSelected = activeId === item.id;

        return (
          <div
            key={item.id}
            style={{
              transform: `translate(${item.labelX}px, ${item.labelY}px) translate(${
                item.side === 'left' ? '-100%' : '0%'
              }, -50%)`,
            }}
            className="pointer-events-auto absolute top-0 left-0 transition-opacity duration-150"
          >
            <button
              type="button"
              onClick={() => onSelect(isSelected ? null : item.id)}
              className={`group text-left px-2.5 py-1.5 rounded-md border transition-all duration-150 focus-visible:outline-2 focus-visible:outline-sky-700 ${
                isSelected
                  ? 'bg-sky-50 border-sky-700 shadow-md text-slate-900'
                  : item.occluded
                  ? 'bg-white/75 border-slate-200/80 text-slate-500 hover:bg-white hover:text-slate-900'
                  : 'bg-white/95 border-slate-300/90 shadow-sm text-slate-900 hover:border-sky-600'
              }`}
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className={`text-[13px] font-semibold tracking-tight ${
                    isSelected ? 'text-sky-800' : 'text-slate-900'
                  }`}
                >
                  {item.label}
                </span>
              </div>
              <div className="text-[11px] font-mono-num text-slate-500 whitespace-nowrap leading-tight mt-0.5">
                {item.subLabel}
              </div>
              {isSelected && (
                <p className="mt-1.5 pt-1.5 border-t border-sky-200/80 text-[11.5px] leading-snug text-slate-700 max-w-[210px] whitespace-normal">
                  {item.description}
                </p>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
};
