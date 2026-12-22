import type { Games } from "../contracts";
import type { Library, SavedLedger } from "../generated/api";
export type { Team, Library, ScoreEntry } from "../generated/api";
export type AnalyticsEvent = { id: string; questionId: string } & (
  | {
      type: "jeopardy-answer";
      teamIndex: number;
      category: string;
      responseMs: number | null;
      value: number;
      points: number;
      correct: boolean;
      buzzPosition: number;
    }
  | {
      type: "ordering-round";
      title: string;
      totalUnits: number;
      teams: { teamIndex: number; accuracy: number; points: number; correctUnits: number }[];
    }
  | {
      type: "listing-round";
      title: string;
      teams: {
        teamIndex: number;
        place: number;
        points: number;
        accepted: number;
        rejected: number;
        duplicate: number;
        penalized: number;
      }[];
    }
  | {
      type: "bluff-round";
      correct: boolean[];
      points: number[];
    }
  | {
      type: "riskit-round";
      points: number[];
      transactions: {
        questionId: string;
        bids: { team: number; amount: number; at: number }[] | null;
        winner: number;
        correct: boolean;
        void: boolean;
        balances: number[];
      }[];
    }
  | {
      type: "sync-round";
      prompt: string;
      teams: { teamIndex: number; syncTeamId: string; synced: boolean; points: number }[];
    }
);
export interface QuizConfig {
  title: string;
  teams: { name: string; startingScore: number; color?: string }[];
  games: Partial<Games> & Record<string, unknown>;
}
export interface SavedState extends Omit<SavedLedger, "analyticsEvents"> {
  analyticsEvents: AnalyticsEvent[];
  invalid?: false;
}
type SetKeys = "shownRuleGameIds" | "revealVisitedGameIds";
export type HostState = Omit<
  SavedState,
  SetKeys | "version" | "usedTiles" | "activeQuestion" | "appliedAwards"
> &
  Record<SetKeys, Set<string>> & {
    config: QuizConfig | null;
    library: Library | null;
    savedState: SavedState | { invalid: true; error: string } | null;
  };
export type Route = {
  controller: {
    mount: (
      element: HTMLElement,
      options: { navigate: (id: string) => void; showRules: () => Promise<void> },
    ) => Promise<void | (() => void)> | void | (() => void);
  };
  requiresGame: boolean;
  requiresConfig?: boolean;
  gameId?: string;
  scoreboard: string;
  hostControls?: string;
  template: string;
};
