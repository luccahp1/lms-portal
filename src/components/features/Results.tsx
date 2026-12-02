export function positionText(position: number | null | undefined) {
  if (position === undefined) return "—";
  if (position === null || position === 0 || position > 30) return "Not in top 30";
  return `#${position}`;
}
