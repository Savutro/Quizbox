export interface Selection {
  selectedQuestion?: { title: string; prompt: string; items: string[] };
  questions: { id: string; title: string; displayCategory: string; completed: boolean }[];
  highlightedQuestionId?: string;
  revealedQuestionCount: number;
}
export interface TimedRound {
  id: string;
  phase: string;
  title: string;
  prompt: string;
  deadlineAt: number;
  timeLimitSeconds: number;
}
export interface GameState<R> {
  teams: string[];
  connectedTeamCount: number;
  round: R | null;
}
