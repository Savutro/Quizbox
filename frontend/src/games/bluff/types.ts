import type { TimedRound } from "../../display/types";
import type { Table } from "../table";
interface Choice {
  id: string;
  text: string;
  authors?: number[];
  voters?: number[];
  truth?: boolean;
  own?: boolean;
}
export interface BluffRound extends TimedRound {
  choices: Choice[];
  entries?: string[];
  answer?: string;
  points?: number[];
  explanation?: string;
  ownText?: string;
  selection?: string;
  solved?: boolean;
  written: number;
  voted: number;
  votersNeeded: number;
  retry: number;
  correct?: boolean[];
}
export type Bluff = Table<BluffRound>;
