export type WidgetTextSize = 'sm' | 'md' | 'lg' | 'xl';

export interface WidgetTextSizeOption {
  id: WidgetTextSize;
  label: string;
  titleSp: number;
  sourceSp: number;
  metaSp: number;
  previewClass: string;
}

const LS_WIDGET_TEXT_SIZE_KEY = 'feedmiao_widget_text_size_v1';

export const WIDGET_TEXT_SIZE_OPTIONS: WidgetTextSizeOption[] = [
  {
    id: 'sm',
    label: 'Piccola',
    titleSp: 15,
    sourceSp: 12,
    metaSp: 11.5,
    previewClass: 'text-[15px]',
  },
  {
    id: 'md',
    label: 'Normale',
    titleSp: 17,
    sourceSp: 13.5,
    metaSp: 13,
    previewClass: 'text-[17px]',
  },
  {
    id: 'lg',
    label: 'Grande',
    titleSp: 19,
    sourceSp: 14.5,
    metaSp: 14,
    previewClass: 'text-[19px]',
  },
  {
    id: 'xl',
    label: 'Molto grande',
    titleSp: 21,
    sourceSp: 15.5,
    metaSp: 15,
    previewClass: 'text-[21px]',
  },
];

const VALID_WIDGET_SIZES: readonly WidgetTextSize[] = ['sm', 'md', 'lg', 'xl'];

export function getWidgetTextSizeOption(size: WidgetTextSize): WidgetTextSizeOption {
  return (
    WIDGET_TEXT_SIZE_OPTIONS.find((opt) => opt.id === size) ??
    WIDGET_TEXT_SIZE_OPTIONS[1]
  );
}

export function readWidgetTextSize(): WidgetTextSize {
  if (typeof window === 'undefined') return 'md';
  try {
    const raw = window.localStorage.getItem(LS_WIDGET_TEXT_SIZE_KEY) as WidgetTextSize | null;
    return raw && VALID_WIDGET_SIZES.includes(raw) ? raw : 'md';
  } catch {
    return 'md';
  }
}

export function writeWidgetTextSize(size: WidgetTextSize): void {
  if (typeof window === 'undefined') return;
  try {
    const safe = VALID_WIDGET_SIZES.includes(size) ? size : 'md';
    window.localStorage.setItem(LS_WIDGET_TEXT_SIZE_KEY, safe);
  } catch {
    // Ignore storage error
  }
}
