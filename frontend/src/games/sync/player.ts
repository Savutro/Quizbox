export function ownSyncParticipant(state: {
  participants: { id: string; name: string; syncTeamId: string }[];
  selfParticipantId?: string;
}) {
  return state?.participants.find((item) => item.id === state.selfParticipantId) || null;
}
