import type { Level, Mode } from './config';
import type { Stroke } from './ink';
import type { Piece } from './shapes';

/** 손그림에 갑자기 나오는 라운드. master는 그림체부터 다른 명작이다. */
export type Epic = 'epic' | 'master';

export type Phase = 'lobby' | 'draw' | 'result' | 'gallery';

export interface Settings {
  mode: Mode;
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
  /** 손그림 원본. 크기가 커서 같은 장면에서는 처음 한 번만 채워 보내고 그 뒤에는 비운다. */
  svg?: string;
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
  /** 조각 배치의 자동 채점 */
  scored: Scored | null;
  /** 손그림에서 함께 고른 별점 */
  stars: number | null;
  /** 금지어 감점까지 반영한 점수. 별점을 고르기 전에는 없다. */
  final: number | null;
}

export interface ResultView {
  key: string;
  title: string;
  describer: number;
  source: Piece[];
  svg?: string;
  forbidden: string[];
  /** 실제로 말한 금지어와 횟수 */
  said: { word: string; count: number }[];
  penalty: number;
  entries: EntryView[];
}

export interface GameView {
  code: string;
  seat: number;
  /** 설정을 바꾸고 시작하는 자리. 접속해 있는 첫 번째 사람이다. */
  host: number;
  /** 혼자 해 보는 방인지 */
  solo: boolean;
  phase: Phase;
  settings: Settings;
  players: PlayerView[];
  round: number;
  describer: number;
  /** 설명하는 사람이 그림을 펼쳤는지 */
  opened: boolean;
  /** 갑자기 나온 대작이나 명작 라운드인지. 무슨 그림인지는 알려 주지 않는다. */
  epic: Epic | null;
  /** 자리를 잃은 기기가 다시 들어오려고 기다리는지 */
  rejoinRequest: boolean;
  /** 끊긴 사람을 기다리지 않고 공개할 수 있는지 (3명 이상일 때) */
  canSkip: boolean;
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
  /** 혼자 할 때 원본을 덮고 만들기 시작한다 */
  | { t: 'cover'; round: number }
  | { t: 'draw'; round: number; pieces: Piece[] }
  /** 앞의 from획은 그대로 두고 그 뒤를 strokes로 바꾼다. 되돌리기도 이것으로 보낸다. */
  | { t: 'ink'; round: number; from: number; strokes: Stroke[] }
  | { t: 'star'; round: number; seat: number; stars: number }
  | { t: 'done'; round: number; done: boolean }
  | { t: 'tap'; round: number; word: string }
  | { t: 'untap'; round: number }
  /** 끊긴 사람을 빼고 결과를 공개한다 */
  | { t: 'skip'; round: number }
  | { t: 'next'; round: number }
  | { t: 'again' };

export type ClientMessage =
  | { t: 'join'; token?: string; recent?: string[] }
  | { t: 'admit'; ok: boolean }
  | { t: 'leave' }
  | Action;

export type RefuseReason = 'missing' | 'full' | 'started' | 'denied';

export type ServerMessage =
  | { t: 'joined'; token: string }
  /** 손그림은 커서 화면 정보와 따로, 필요할 때 한 번만 보낸다. */
  | { t: 'ink'; round: number; seat: number; strokes: Stroke[] }
  | { t: 'view'; view: GameView }
  | { t: 'waiting' }
  | { t: 'refused'; reason: RefuseReason };

export const PING = 'ping';
export const PONG = 'pong';
/** 같은 자리로 새 연결이 들어와 이전 연결을 닫을 때 */
export const CLOSE_REPLACED = 4001;
export const CLOSE_REFUSED = 4002;
