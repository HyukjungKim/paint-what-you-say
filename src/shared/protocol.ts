import type { Level } from './config';
import type { Piece } from './shapes';

export type Phase = 'lobby' | 'draw' | 'result' | 'gallery';

export interface Settings {
  level: Level;
  timed: boolean;
}

export interface PieceScore {
  /** 짝지어진 결과 조각의 번호 */
  drawn: number | null;
  points: number;
  /** 아래 항목은 0~1 */
  position: number;
  rotation: number;
  size: number;
  color: number;
  order: number;
  sameShape: boolean;
}

export interface Scored {
  score: number;
  pieces: PieceScore[];
  extra: number;
  /** 가장 많이 어긋난 원본 조각 */
  worst: number | null;
  /** 항목별 평균 0~100 */
  parts: { position: number; rotation: number; size: number; color: number; order: number };
}

export interface PlayerView {
  character: number;
  online: boolean;
  /** 이번 라운드를 다 만들었는지 */
  done: boolean;
  /** 결과를 보고 다음으로 넘어갈 준비가 됐는지 */
  ready: boolean;
}

export interface ClockView {
  stage: 'main' | 'last';
  remainingMs: number;
  running: boolean;
}

export interface DescriberView {
  title: string;
  pieces: Piece[];
  forbidden: string[];
}

export interface DrawerView {
  /** 진짜 3개와 가짜 6개가 섞인 낱말 */
  words: string[];
  pieces: Piece[];
  taps: number;
}

export interface EntryView {
  seat: number;
  pieces: Piece[];
  scored: Scored;
  final: number;
}

export interface ResultView {
  key: string;
  title: string;
  describer: number;
  source: Piece[];
  forbidden: string[];
  /** 실제로 말한 금지어와 횟수 */
  said: { word: string; count: number }[];
  penalty: number;
  entries: EntryView[];
}

export interface GameView {
  code: string;
  seat: number;
  phase: Phase;
  settings: Settings;
  players: PlayerView[];
  round: number;
  describer: number;
  /** 설명하는 사람이 그림을 펼쳤는지 */
  opened: boolean;
  /** 자리를 잃은 기기가 다시 들어오려고 기다리는지 */
  rejoinRequest: boolean;
  clock?: ClockView;
  describing?: DescriberView;
  drawing?: DrawerView;
  result?: ResultView;
  gallery?: ResultView[];
}

export type Action =
  | { t: 'settings'; settings: Settings }
  | { t: 'start' }
  | { t: 'open' }
  | { t: 'draw'; round: number; pieces: Piece[] }
  | { t: 'done'; round: number; done: boolean }
  | { t: 'tap'; round: number; word: string }
  | { t: 'untap'; round: number }
  | { t: 'next'; round: number }
  | { t: 'again' };

export type ClientMessage =
  | { t: 'join'; token?: string; recent?: string[] }
  | { t: 'admit'; ok: boolean }
  | { t: 'leave' }
  | Action;

export type RefuseReason = 'missing' | 'full' | 'denied';

export type ServerMessage =
  | { t: 'joined'; token: string }
  | { t: 'view'; view: GameView }
  | { t: 'waiting' }
  | { t: 'refused'; reason: RefuseReason };

export const PING = 'ping';
export const PONG = 'pong';
/** 같은 자리로 새 연결이 들어와 이전 연결을 닫을 때 */
export const CLOSE_REPLACED = 4001;
export const CLOSE_REFUSED = 4002;
