/** 게임 수치는 모두 여기에서 고친다. */
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const ROUNDS = 6;

export const MODES = {
  pieces: { label: '조각 배치', hint: '도형을 옮겨 맞추고 자동으로 채점해요' },
  sketch: { label: '손그림', hint: '펜으로 따라 그리고 함께 별점을 줘요' },
} as const;
export type Mode = keyof typeof MODES;

/** 손그림 별점. 별 하나를 이만큼의 점수로 바꾼 뒤 금지어 감점을 뺀다. */
export const STARS = { max: 5, worth: 20 };

export const LEVELS = {
  easy: { label: '쉬움', hint: '조각 3~4개', min: 3, max: 4 },
  normal: { label: '보통', hint: '조각 5~6개', min: 5, max: 6 },
  hard: { label: '어려움', hint: '이상한 생물과 기계, 7~9개', min: 7, max: 9 },
} as const;
export type Level = keyof typeof LEVELS;

/** 대작이 나오면 mainMs 대신 epicMs를 준다. */
export const CLOCK = { mainMs: 180_000, epicMs: 300_000, lastMs: 20_000 };

export const FORBIDDEN = {
  penalty: 5,
  /** 같은 낱말을 이 시간 안에 여러 번 누르면 1회로 친다 */
  mergeMs: 5_000,
};

/** 한 장에 올릴 수 있는 조각 수 */
export const MAX_PIECES = 16;

export const SCORE = {
  weights: { position: 40, rotation: 15, size: 15, color: 20, order: 10 },
  /** 이만큼(화면 가로 800 기준)까지는 손가락 오차로 본다 */
  freeDistance: 8,
  zeroDistance: 320,
  freeAngle: 3,
  /** 도형이 다르면 그 조각 점수에 곱한다 */
  wrongShape: 0.35,
  /** 남는 조각 하나가 깎는 양 (조각 하나 몫에 대한 비율) */
  extraPiece: 0.5,
};

export const NETWORK = {
  pingMs: 4_000,
  staleMs: 10_000,
  watchMs: 3_000,
  roomIdleMs: 24 * 3600_000,
};
