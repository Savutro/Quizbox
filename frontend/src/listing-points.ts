export function listingPlacementPoints(teamCount: number, maximum = 300) {
  if (!Number.isInteger(teamCount) || teamCount <= 0) return [];
  if (teamCount === 1) return [maximum];
  return Array.from({ length: teamCount }, (_, index) =>
    Math.round((maximum * (teamCount - index - 1)) / Math.max(1, teamCount - 1)),
  );
}
