import type { TimedRound } from "../../display/types";
import type { Table } from "../table";
export interface Auction extends TimedRound {
  clue: string;
  answer?: string;
  explanation?: string;
  rest: number;
  top: number;
  nextBid: number;
  maxBid: number;
  bidLimits: number[];
  step: number;
  winner: number;
  canBid?: boolean;
  solvent: number;
  bids: { amount: number; team: number }[] | null;
  result?: { correct: boolean; void: boolean };
}
export interface Risk extends Table<Auction> {
  balances: number[] | null;
  payouts: number[] | null;
  cashed: boolean;
  settlementId: string;
}
