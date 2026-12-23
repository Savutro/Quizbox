export function listingPlacementPoints(teamCount: number, maximum = 300) {
  if (!Number.isInteger(teamCount) || teamCount <= 0) return [];
  const bonus = maximum / 4;
  if (teamCount === 1) return [Math.round(bonus)];
  return Array.from({ length: teamCount }, (_, index) =>
    Math.round((bonus * (teamCount - index - 1)) / Math.max(1, teamCount - 1)),
  );
}
