import type { Games, Instance } from "../contracts";
export interface Team {
  name: string;
  score: number;
  color: string;
}
export interface ScoreEntry {
  scores: number[];
  game: string | null;
}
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
export interface Library {
  variations: { id: string; url: string }[];
  instances: Instance[];
  activeInstanceName: string;
  activeConfigUrl?: string;
  activeLogoUrls?: Record<string, string>;
  configError?: string;
}
export interface SavedState {
  version: number;
  revision: number;
  gameStarted: boolean;
  teams: Team[];
  usedTiles: string[];
  activeQuestion: { categoryIndex: number; rowIndex: number; answerRevealed: boolean } | null;
  appliedAwards: string[];
  scoreHistory: ScoreEntry[];
  scoreHistoryGame: string | null;
  shownRuleGameIds: string[];
  revealVisitedGameIds: string[];
  analyticsEvents: AnalyticsEvent[];
  invalid?: false;
}
type SetKeys = "usedTiles" | "appliedAwards" | "shownRuleGameIds" | "revealVisitedGameIds";
export type HostState = Omit<SavedState, SetKeys | "version"> &
  Record<SetKeys, Set<string>> & {
    config: QuizConfig | null;
    library: Library | null;
    savedState: SavedState | { invalid: true; error: string } | null;
    activeValue: number;
    saveChain: Promise<void>;
    jeopardyVisibleCategoryCount: number;
    orderingVisibleQuestionCount: number;
    listingVisibleQuestionCount: number;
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
