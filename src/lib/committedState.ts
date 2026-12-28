/** Commit event-driven state immediately; React receives a value, never a side-effectful updater. */
export function commitStateUpdate<T>(
  ref: { current: T },
  update: T | ((previous: T) => T),
  publish: (value: T) => void,
): void {
  const previous = ref.current;
  const next = typeof update === 'function' ? (update as (previous: T) => T)(previous) : update;
  if (Object.is(previous, next)) return;
  ref.current = next;
  publish(next);
}
