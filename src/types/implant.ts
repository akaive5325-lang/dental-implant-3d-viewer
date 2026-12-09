export type CameraPresetId = 'perspective' | 'front' | 'occlusal' | 'apical';

export interface ImplantAnnotation {
  id: string;
  label: string;
  subLabel: string;
  description: string;
  /** 3D position on the implant in mm (y = 0 apex, y = 11.5 platform) */
  anchor: [number, number, number];
  /** Preferred side for label offset */
  side: 'left' | 'right';
  /** Vertical pixel offset hint to keep lecture labels well separated */
  yBiasPx?: number;
  /** Only highlight/prioritize when cross-section is active if internal */
  requiresSection?: boolean;
}

export interface ProjectedAnnotation {
  id: string;
  label: string;
  subLabel: string;
  description: string;
  side: 'left' | 'right';
  anchorX: number;
  anchorY: number;
  labelX: number;
  labelY: number;
  visible: boolean;
  occluded: boolean;
}

export const IMPLANT_ANNOTATIONS: ImplantAnnotation[] = [
  {
    id: 'platform',
    label: '플랫폼',
    subLabel: 'Coronal Platform · Ø4.5 mm',
    description: '보철물(지대주)이 안착하는 상단 직경 4.5 mm 기준면 및 매끈한 치관부 칼라(0.9 mm)',
    anchor: [2.21, 11.15, 0.0],
    side: 'right',
    yBiasPx: -26,
  },
  {
    id: 'internal-hex',
    label: '내부 육각 연결부',
    subLabel: 'Internal Hex & Screw Channel',
    description: '회전 방지를 위한 내부 육각 소켓과 깊이 6.0 mm의 고정 나사 채널',
    anchor: [0.0, 10.1, 0.0],
    side: 'left',
    yBiasPx: -20,
    requiresSection: true,
  },
  {
    id: 'thread',
    label: '나사산',
    subLabel: 'Helical Thread · Pitch 0.9 mm',
    description: '테이퍼 외형을 따라 연속적으로 감기는 피치 0.9 mm · 깊이 0.35 mm의 나선형 나사산',
    anchor: [1.85, 6.2, 0.0],
    side: 'right',
    yBiasPx: 0,
  },
  {
    id: 'flutes',
    label: '셀프태핑 홈',
    subLabel: 'Self-Tapping Cutting Flutes ×3',
    description: '골 삭제 및 초기 고정력 확보를 위해 근단부 1/3에 형성된 3개의 절삭 홈',
    anchor: [-1.25, 2.35, 0.45],
    side: 'left',
    yBiasPx: 14,
  },
  {
    id: 'apex',
    label: '근단부',
    subLabel: 'Rounded Apex · Ø3.0 mm',
    description: '해부학적 구조물 손상을 줄이기 위해 완만하게 라운드 처리된 끝단부',
    anchor: [0.68, 0.32, 0.0],
    side: 'right',
    yBiasPx: 26,
  },
];

export const IMPLANT_SPECS = [
  { label: '규격', value: 'Ø4.5 × 11.5 mm' },
  { label: '형태', value: '테이퍼형 (Tapered)' },
  { label: '연결부', value: '내부 육각 (Internal Hex)' },
  { label: '나사산', value: '연속 나선형 · 피치 0.9 mm' },
  { label: '근단부', value: '셀프태핑 홈 3조 · 둔단형' },
  { label: '재질', value: '의료용 티타늄 표면 질감' },
];
