import type { Team, ScoreEntry } from "./host/types";
import type { Picture } from "./media";
import type { TimedRound } from "./display/types";

export interface Track {
  src: string;
  label: string;
}
export interface Tile {
  question?: string;
  questionImage?: Picture;
  questionAudio?: Track;
  answer?: string;
  answerImage?: Picture;
  answerAudio?: Track;
}
export interface Task {
  id: string;
  title: string;
  prompt: string;
  timeLimitSeconds: number;
}
export interface OrderTask extends Task {
  items: string[];
  itemMaps?: Record<string, Picture>;
  solutionImage?: Picture;
}
export interface ListTask extends Task {
  displayCategory: string;
}
export interface Games {
  jeopardy: {
    categories: { name: string; questions: Tile[]; reviewQuestionAfterAnswer?: boolean }[];
    values: number[];
  };
  ordering: { questions: OrderTask[]; pointsPerCorrect: number; scoringMode?: "relative" | "exact" };
  listing: { questions: ListTask[] };
  sync: { questions: { id: string; prompt: string }[]; timeLimitSeconds: number; pointsPerSync: number };
}
export interface LobbyTeam {
  id: string;
  name: string;
  color: string;
  memberCount: number;
  startingScore: number;
  currentScore: number;
}
export interface Lobby {
  version: number;
  phase: string;
  teams: LobbyTeam[];
  maxTeams: number;
  selectedTeamId?: string;
  ownedTeamId?: string;
  colorPalette: { id: string; value: string; label: string; text: string }[];
}
export interface Roster {
  version: number;
  teams: string[];
  teamsRevision: string;
}
export interface Buzz {
  teamIndex: number;
  teamName: string;
  position: number;
  responseMs: number;
}
export interface Buzzer extends Roster {
  round: { id: string; questionId: string; open: boolean; buzzes: Buzz[]; activeTeamIndex: number | null };
}
interface Item {
  id: string;
  text: string;
}
export interface OrderRound extends TimedRound {
  questionId: string;
  shuffledItems: Item[];
  correctItems: Item[];
  teamOrders: string[][];
  teamOrder: string[];
  revealed: number[];
  scoringMode: "relative" | "exact";
  pointsPerCorrect: number;
  pointsRevealed: boolean;
  rowPoints: number[][];
  roundPoints: number[];
}
export interface ListRound extends TimedRound {
  drafts: string[][];
  questionId: string;
  teamItems: string[];
  teamSubmitted: boolean;
  submittedCount: number;
  submitted: boolean[];
  placementPoints: number[];
  review: {
    teamIndex: number;
    teamPosition: number;
    teamTotal: number;
    teamValidCount: number;
    teamDecidedCount: number;
    teamItemCount: number;
    decidedCount: number;
    total: number;
    teams: { teamIndex: number; itemCount: number; decidedCount: number; validCount: number }[];
    items: { itemId: string; decision: number | null; text: string }[];
  };
  results: {
    teamIndex: number;
    place: number;
    points: number;
    acceptedCount: number;
    items: { status: string; text: string }[];
  }[];
  resultView?: { mode: string; teamPosition: number };
}
export interface Member {
  id: string;
  name: string;
  syncTeamId: string;
  isTest: boolean;
}
export interface SyncTeam {
  id: string;
  name: string;
  quizTeamIndices: number[];
}
export interface SyncRound extends TimedRound {
  questionId: string;
  submittedCount: number;
  ownSelectionId?: string;
  pointsPerSync: number;
  results: {
    syncTeamId: string;
    points: number;
    synced: boolean;
    votes: { participantId: string; selectedParticipantId: string }[];
  }[];
}
export interface RoundState<T> extends Roster {
  round: T | null;
  completedQuestionIds: string[];
  connectedTeamCount: number;
}
export type Ordering = RoundState<OrderRound>;
export type Listing = RoundState<ListRound>;
export interface Sync extends RoundState<SyncRound> {
  rosterLocked: boolean;
  syncTeams: SyncTeam[];
  participants: Member[];
  connectedParticipantIds: string[];
  selfParticipantId?: string;
}
export interface Slide {
  id: string;
  title: string;
  cards: { title: string; names: string; value: string; detail?: string }[];
}
export interface Step {
  kind: string;
  rank: number;
  names: string;
  score: number;
}
export interface AudioSettings {
  effectsEnabled: boolean;
  tensionMusicEnabled: boolean;
  ambientMusicEnabled: boolean;
}
export interface AudioCommand {
  action: string;
  target: string | null;
  id: string;
}
export interface Example {
  gameId: string;
  value: number;
  pointsPerCorrect: number;
  scoringMode: string;
  placementPoints: number[];
  pointsPerSync: number;
}
export interface Presentation {
  screen: string;
  version: number;
  serverSessionId: string;
  teams: Team[];
  logos: Record<string, string>;
  joinUrl: string;
  joinOverlay?: { joinUrl: string };
  audioSettings: AudioSettings;
  games: string[];
  highlightedGame: string;
  example: Example;
  question: Tile & { id: string; answerRevealed: boolean; value: number; audioCommand?: AudioCommand };
  board: Games["jeopardy"];
  questionSelection?: { selectedQuestion?: Partial<OrderTask> };
  steps: Step[];
  revealedCount: number;
  scoreHistory: ScoreEntry[];
  gameIds: string[];
  cards: Slide["cards"];
  scoreAdjustment?: { id: string; teamIndex: number; amount: number };
}
export interface Drag {
  row: HTMLElement;
  startIndex: number;
  order: string[];
  pointerId: number;
  startX: number;
  startY: number;
  offsetY: number;
  started: boolean;
  ghost: HTMLElement | null;
  onMove: (event: PointerEvent) => void;
  onEnd: (event: PointerEvent) => void;
  onCancel: (event: PointerEvent) => void;
}
export interface Transition {
  animations: Animation[];
  nodes: HTMLElement[];
  target: HTMLElement;
}
export interface Award {
  teamIndex: number;
  oldScore: number;
  newScore: number;
  points: number;
}
export type Metric = { names?: string; label?: string; value?: number };
export interface Instance {
  name: string;
  variationId: string;
  variationAvailable: boolean;
  hasState: boolean;
  hasResults: boolean;
  lastStartedAt?: string;
}
