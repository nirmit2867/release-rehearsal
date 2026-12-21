export function elapsedMinutes(from: string, to: string): number {
  const duration = Date.parse(to) - Date.parse(from);
  if (!Number.isFinite(duration) || duration < 0) throw new RangeError("Invalid shift interval");
  return Math.floor(duration / 60_000);
}
