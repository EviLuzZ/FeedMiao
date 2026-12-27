export interface KeyboardViewportState {
  baseline: number;
  orientation: string;
  visible: boolean;
}

export interface KeyboardViewportReading {
  layoutHeight: number;
  visualHeight: number;
  scale: number;
  editing: boolean;
  mobile: boolean;
  orientation: string;
}

/** Infer keyboard occlusion from either a resized layout or a smaller visual viewport.
 * The baseline is the last unoccluded height, not the physical screen height. */
export function updateKeyboardViewport(
  previous: KeyboardViewportState | null,
  reading: KeyboardViewportReading
): KeyboardViewportState {
  const scale = Number.isFinite(reading.scale) && reading.scale > 0 ? reading.scale : 1;
  const layout = Math.max(0, reading.layoutHeight);
  const visual = reading.visualHeight > 0 ? reading.visualHeight * scale : layout;
  const available = Math.min(layout, visual);
  const prior = previous?.orientation === reading.orientation ? previous : null;
  const baseline = Math.max(prior?.baseline ?? 0, layout);
  const threshold = Math.max(100, baseline * 0.15);
  const visible = Boolean(
    reading.mobile &&
      (reading.editing || prior?.visible) &&
      baseline - available >= threshold
  );
  return {
    baseline: reading.mobile && (reading.editing || visible) ? baseline : available,
    orientation: reading.orientation,
    visible,
  };
}
