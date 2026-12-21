export function formatDuration(minutes: number): string {
  if (!Number.isSafeInteger(minutes) || minutes < 0) throw new RangeError("Invalid minute count");
  const hours = Math.floor(minutes / 60);
  return hours + "h " + String(minutes % 60).padStart(2, "0") + "m";
}
