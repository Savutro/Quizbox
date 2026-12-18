export function isGameSnapshot(payload: unknown) {
  return (
    !!payload &&
    typeof payload === "object" &&
    "teams" in payload &&
    "completedQuestionIds" in payload &&
    Array.isArray(payload.teams) &&
    Array.isArray(payload.completedQuestionIds) &&
    Object.hasOwn(payload, "round")
  );
}
