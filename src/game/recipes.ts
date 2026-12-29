import type { Level } from '../shared/config';
import type { Shape } from '../shared/shapes';
import { pick, shuffle, type Rng } from './rng';

/** 그림의 재료. 뒤에 적은 조각일수록 위에 겹친다. */
export interface Part {
  shapes: Shape[];
  x: number;
  y: number;
  sizes: number[];
  rots: number[];
  /** 조각 수를 맞출 때 빼도 되는지 */
  optional?: boolean;
}

export interface Recipe {
  /** 제목에 들어가는 이름 */
  subject: string;
  /** 그림을 바로 알아챌 수 있는 낱말 */
  noun: string;
  /** 그림을 돌려 말할 때 쓰기 쉬운 낱말 */
  hints: string[];
  parts: (rng: Rng) => Part[];
}

type Many<T> = T | T[];
const list = <T>(v: Many<T>): T[] => (Array.isArray(v) ? v : [v]);
const p = (shapes: Many<Shape>, x: number, y: number, sizes: Many<number>, rots: Many<number> = 0): Part => ({
  shapes: list(shapes),
  x,
  y,
  sizes: list(sizes),
  rots: list(rots),
});
const o = (...args: Parameters<typeof p>): Part => ({ ...p(...args), optional: true });
const fixed = (...parts: Part[]) => () => parts;

const EASY: Recipe[] = [
  {
    subject: '찻주전자', noun: '주전자', hints: ['뚜껑', '손잡이', '물'],
    parts: fixed(p('circle', 190, 560, [2, 3]), p(['drop', 'triangle', 'bar'], 640, 510, 2, [30, 45]), p(['oval', 'circle'], 400, 570, [4, 5]), o(['half', 'triangle'], 400, 420, 2)),
  },
  {
    subject: '금붕어', noun: '물고기', hints: ['지느러미', '꼬리', '바다'],
    parts: fixed(p(['triangle', 'half', 'star'], 190, 500, [2, 3], [90, 75, 105]), p(['oval', 'circle', 'drop'], 430, 500, [4, 5], [0, 345]), p('circle', 520, 470, [0, 1]), o(['triangle', 'half'], 410, 350, 2, [0, 15])),
  },
  {
    subject: '송이버섯', noun: '버섯', hints: ['숲', '우산', '갓'],
    parts: fixed(p(['bar', 'oval', 'square'], 400, 660, 4, 90), p(['half', 'triangle'], 400, 440, 5), p(['circle', 'star'], 320, 430, [0, 1]), o(['circle', 'star'], 480, 440, [0, 1])),
  },
  {
    subject: '아이스크림', noun: '아이스크림', hints: ['간식', '콘', '여름'],
    parts: fixed(o('bar', 540, 330, 1, [105, 120, 60]), p('triangle', 400, 660, [4, 5], 180), p(['circle', 'half', 'oval'], 400, 450, [3, 4]), p(['star', 'drop', 'circle'], 400, 300, [1, 2])),
  },
  {
    subject: '꼬마눈사람', noun: '눈사람', hints: ['겨울', '모자', '머리'],
    parts: fixed(p(['circle', 'oval'], 400, 700, [4, 5]), p(['circle', 'square'], 400, 440, 3), p(['triangle', 'drop'], 450, 440, [0, 1], 90), o(['half', 'triangle', 'star'], 400, 300, 2)),
  },
  {
    subject: '종이돛단배', noun: '돛단배', hints: ['바다', '배', '바람'],
    parts: fixed(p(['triangle', 'half'], 450, 480, [3, 4], [0, 15]), p(['half', 'oval'], 400, 710, 5, 180), p(['triangle', 'bar', 'star'], 280, 390, 1, [270, 90]), o(['circle', 'star'], 190, 220, [1, 2])),
  },
  {
    subject: '달팽이', noun: '달팽이', hints: ['집', '더듬이', '느림보'],
    parts: fixed(p(['bar', 'oval'], 390, 700, 5), p(['circle', 'star', 'square'], 450, 560, [3, 4], [0, 15]), p(['circle', 'oval', 'drop'], 210, 610, [1, 2]), o(['bar', 'drop'], 180, 520, 0, [75, 105])),
  },
  {
    subject: '종이로켓', noun: '로켓', hints: ['우주', '불꽃', '발사'],
    parts: fixed(o(['triangle', 'half'], 400, 640, 4), p(['drop', 'star'], 400, 760, 2, 180), p(['oval', 'drop'], 400, 480, 5, 90), p(['circle', 'star', 'square'], 400, 430, 1)),
  },
  {
    subject: '생일양초', noun: '양초', hints: ['불', '케이크', '촛불'],
    parts: fixed(p(['bar', 'square'], 400, 580, [4, 5], 90), p(['drop', 'star'], 400, 300, [1, 2]), p(['half', 'oval', 'bar'], 400, 800, 4, 180), o(['star', 'circle'], 210, 260, [0, 1])),
  },
  {
    subject: '열기구', noun: '열기구', hints: ['하늘', '풍선', '바구니'],
    parts: fixed(o('bar', 400, 620, 2, 90), p(['circle', 'drop', 'oval'], 400, 380, 5, [0, 180]), p(['square', 'half'], 400, 750, [1, 2], [0, 180]), p(['star', 'circle', 'square'], 400, 370, [1, 2])),
  },
];

const NORMAL: Recipe[] = [
  {
    subject: '골목고양이', noun: '고양이', hints: ['귀', '꼬리', '수염'],
    parts: fixed(o(['bar', 'drop'], 600, 710, 3, [300, 315]), p(['oval', 'half', 'drop'], 400, 700, [4, 5]), p('triangle', 300, 300, 2, [330, 345]), p('triangle', 500, 300, 2, [15, 30]), p(['circle', 'square', 'oval'], 400, 430, 4), p(['triangle', 'circle'], 400, 460, [0, 1], 180)),
  },
  {
    subject: '대왕문어', noun: '문어', hints: ['다리', '바다', '먹물'],
    parts: fixed(p(['bar', 'drop'], 250, 640, 3, [105, 120]), p(['bar', 'drop'], 400, 680, 3, 90), p(['bar', 'drop'], 550, 640, 3, [60, 75]), p(['circle', 'half', 'oval'], 400, 400, 5), p('circle', 330, 390, [0, 1]), o('circle', 470, 390, [0, 1])),
  },
  {
    subject: '꼬마기관차', noun: '기차', hints: ['바퀴', '굴뚝', '역'],
    parts: fixed(p(['bar', 'triangle'], 230, 420, 2, [90, 180]), p(['oval', 'bar'], 330, 560, 5), p(['square', 'half'], 550, 500, [3, 4]), p(['circle', 'star'], 250, 710, 2), p(['circle', 'star'], 540, 710, [2, 3]), o(['circle', 'oval'], 190, 250, [1, 2])),
  },
  {
    subject: '깡통로봇', noun: '로봇', hints: ['기계', '안테나', '눈'],
    parts: fixed(o(['bar', 'drop'], 400, 190, 1, 90), p('bar', 320, 790, 2, 90), p('bar', 480, 790, 2, 90), p(['square', 'half', 'oval'], 400, 590, 4), p(['square', 'circle'], 400, 330, 3), p(['circle', 'star', 'oval'], 400, 330, [0, 1])),
  },
  {
    subject: '밤샘부엉이', noun: '부엉이', hints: ['새', '날개', '밤'],
    parts: fixed(o('bar', 400, 830, 5), p(['oval', 'drop'], 400, 560, 5, 90), p('circle', 320, 430, [1, 2]), p('circle', 480, 430, [1, 2]), p(['triangle', 'drop'], 400, 520, [0, 1], 180), p(['half', 'drop'], 270, 660, 2, [75, 90, 105])),
  },
  {
    subject: '꼬마잠수함', noun: '잠수함', hints: ['바다', '물속', '창문'],
    parts: fixed(p(['bar', 'drop'], 440, 300, 2, 90), p(['square', 'half'], 410, 410, 3), p(['star', 'triangle'], 170, 580, 2, [0, 15]), p(['oval', 'half'], 430, 580, 5), p(['circle', 'star'], 370, 580, 1), o(['circle', 'star'], 520, 580, 1)),
  },
  {
    subject: '호랑나비', noun: '나비', hints: ['날개', '꽃', '곤충'],
    parts: fixed(p(['circle', 'drop', 'oval'], 260, 400, 4, [315, 330]), p(['circle', 'drop', 'oval'], 540, 400, 4, [30, 45]), p(['circle', 'triangle', 'star'], 290, 650, 3, [0, 15]), p(['circle', 'triangle', 'star'], 510, 650, 3, [0, 345]), p(['bar', 'oval'], 400, 520, 4, 90), o(['circle', 'star'], 400, 300, [1, 2])),
  },
  {
    subject: '거북이', noun: '거북이', hints: ['등', '바다', '느림보'],
    parts: fixed(p(['bar', 'oval'], 280, 690, 2, 90), p(['bar', 'oval'], 530, 690, 2, 90), p(['circle', 'oval', 'drop'], 640, 590, 2, [0, 30]), p(['half', 'triangle'], 400, 530, 5), p(['star', 'square', 'circle'], 400, 510, [1, 2], [0, 15]), o('triangle', 190, 630, 1, 270)),
  },
  {
    subject: '허수아비', noun: '허수아비', hints: ['밭', '모자', '팔'],
    parts: fixed(p('bar', 400, 790, 4, 90), p('bar', 400, 510, 5, [0, 15, 345]), p(['triangle', 'square', 'half'], 400, 590, 4), p(['circle', 'square'], 400, 360, 3), p(['triangle', 'half'], 400, 230, 3), o(['star', 'circle'], 400, 600, 1)),
  },
  {
    subject: '선인장', noun: '선인장', hints: ['가시', '화분', '사막'],
    parts: fixed(p(['oval', 'bar', 'drop'], 240, 450, 2, [60, 105]), p(['oval', 'bar', 'drop'], 560, 520, 2, [75, 120]), p(['oval', 'bar'], 400, 510, 5, 90), p(['half', 'square'], 400, 790, [3, 4], 180), p(['star', 'drop'], 400, 280, 2), o(['circle', 'star'], 400, 530, [0, 1])),
  },
];

const legs = (rng: Rng, y: number, size: number): Part[] => {
  const shape = pick(rng, ['bar', 'drop', 'oval'] as const);
  const lean = pick(rng, [0, 15]);
  return [p(shape, 280, y, size, 90 + lean), p(shape, 520, y, size, 90 - lean), o(shape, 400, y + 20, size, 90)];
};

/** 네 발로 걷는 이상한 생물 */
const walker = (rng: Rng): Part[] => {
  const head = pick(rng, [170, 210]);
  return [
    o(['drop', 'bar', 'triangle'], 660, 480, 2, [30, 45, 60]),
    ...legs(rng, 760, 2),
    p(['oval', 'half', 'square'], 440, 600, [4, 5]),
    p(['star', 'triangle', 'drop'], head, 270, 2, [0, 345]),
    p(['square', 'circle', 'triangle', 'oval'], head, 420, 3, [0, 15]),
    p('circle', head - 20, 410, [0, 1]),
    o(['star', 'half', 'circle'], 470, 590, [1, 2], [0, 180]),
    o(['triangle', 'half'], 470, 420, 2, [0, 15]),
  ];
};

/** 머리가 크고 촉수가 달려 떠다니는 생물 */
const floater = (rng: Rng): Part[] => [
  o(['half', 'triangle', 'drop'], 170, 400, 2, [285, 300]),
  o(['half', 'triangle', 'drop'], 630, 400, 2, [60, 75]),
  ...legs(rng, 700, 3),
  p(['half', 'circle', 'square', 'oval'], 400, 440, 5),
  p('circle', 310, 430, [1, 2]),
  p(['circle', 'star'], 490, 430, [0, 1]),
  p(['triangle', 'half', 'oval'], 400, 550, [0, 1], [0, 180]),
  o(['bar', 'drop', 'star'], 400, 220, 1, 90),
];

/** 마디가 이어진 긴 생물 */
const crawler = (rng: Rng): Part[] => {
  const seg = shuffle(rng, ['circle', 'square', 'star', 'half', 'oval'] as Shape[]);
  return [
    o(['drop', 'triangle'], 670, 780, 1, [120, 135]),
    p(seg[0], 580, 700, 3),
    p(seg[1], 430, 590, 3, [0, 15]),
    p(seg[2], 300, 460, 3),
    p(['bar', 'drop'], 170, 220, 2, [60, 75]),
    p(['bar', 'drop'], 390, 220, 2, [105, 120]),
    p(['circle', 'square', 'oval'], 270, 320, 3),
    p('circle', 250, 310, [0, 1]),
    o(['star', 'triangle'], 520, 470, 1, [0, 30]),
  ];
};

/** 바퀴로 굴러가는 기계 */
const cart = (rng: Rng): Part[] => [
  p(['bar', 'triangle', 'drop'], 250, 330, 2, 90),
  o(['circle', 'star', 'drop'], 230, 180, [1, 2]),
  o('bar', 620, 400, 3, [300, 315]),
  p(['circle', 'half', 'oval', 'square'], 430, 470, 4),
  p('bar', 400, 640, 5),
  p(['circle', 'star'], 240, 750, [2, 3]),
  p(['circle', 'star', 'square'], 560, 750, [2, 3], [0, 15]),
  p(pick(rng, [['circle'], ['star'], ['triangle']] as Shape[][]), 430, 470, [1, 2]),
  o(['circle', 'square'], 560, 640, 0),
];

/** 위로 쌓아 올린 기계 */
const tower = (rng: Rng): Part[] => {
  const s = shuffle(rng, ['square', 'circle', 'half', 'oval'] as Shape[]);
  return [
    o(['bar', 'drop'], 190, 470, 3, [30, 45]),
    o(['bar', 'drop'], 610, 470, 3, [315, 330]),
    p('bar', 400, 850, 5),
    p(s[0], 400, 720, 4),
    p(s[1], 400, 500, 3, [0, 180]),
    p(s[2], 400, 320, 3),
    p(['star', 'triangle', 'drop'], 400, 180, [1, 2]),
    p(['circle', 'star'], 400, 500, [0, 1]),
    o(['triangle', 'star', 'circle'], 400, 730, 1, [90, 180]),
  ];
};

/** 하늘을 나는 기계 */
const flyer = (): Part[] => [
  p('bar', 400, 240, 5, [0, 15, 345]),
  p(['bar', 'drop'], 400, 330, 2, 90),
  p(['triangle', 'star', 'half'], 180, 510, 2, [270, 285]),
  p(['oval', 'circle', 'drop'], 430, 520, [4, 5], [0, 345]),
  p(['circle', 'half', 'square'], 510, 490, 2, [0, 45]),
  o(['triangle', 'half'], 360, 620, 2, [180, 195]),
  p(['bar', 'oval'], 420, 760, 4),
  o(['star', 'circle'], 350, 510, 1),
  o(['drop', 'star'], 640, 680, 1, [120, 150]),
];

const HARD: Recipe[] = [
  { subject: '뿔난 산책괴물', noun: '괴물', hints: ['뿔', '다리', '산책'], parts: walker },
  { subject: '등짐 진 방랑짐승', noun: '짐승', hints: ['등', '발', '꼬리'], parts: walker },
  { subject: '떠다니는 왕눈이', noun: '왕눈이', hints: ['눈', '유령', '촉수'], parts: floater },
  { subject: '심해에서 온 손님', noun: '해파리', hints: ['바다', '촉수', '외계인'], parts: floater },
  { subject: '마디마디 애벌레', noun: '애벌레', hints: ['벌레', '더듬이', '마디'], parts: crawler },
  { subject: '조립하다 만 지네', noun: '지네', hints: ['벌레', '몸통', '줄줄이'], parts: crawler },
  { subject: '구름 뿜는 수레', noun: '수레', hints: ['바퀴', '굴뚝', '연기'], parts: cart },
  { subject: '잔소리 만드는 기계', noun: '기계', hints: ['바퀴', '공장', '단추'], parts: cart },
  { subject: '별빛 재는 탑', noun: '탑', hints: ['꼭대기', '층', '망원경'], parts: tower },
  { subject: '커피 내리는 거인', noun: '거인', hints: ['팔', '머리', '로봇'], parts: tower },
  { subject: '덜컹덜컹 헬리콥터', noun: '헬리콥터', hints: ['날개', '하늘', '조종석'], parts: flyer },
  { subject: '날아다니는 다리미', noun: '비행기', hints: ['프로펠러', '하늘', '꼬리'], parts: flyer },
];

export const RECIPES: Record<Level, Recipe[]> = { easy: EASY, normal: NORMAL, hard: HARD };

export const MOODS = [
  '월요일이 무서운', '낮잠 시간을 놓친', '비밀번호를 까먹은', '김밥을 처음 먹어 본', '엘리베이터를 기다리는', '칭찬을 기다리는',
  '양말 한 짝을 찾는', '몰래 춤추다 들킨', '우산을 두고 내린', '알람을 다섯 번 끈', '줄 서는 걸 좋아하는', '거울을 처음 본',
  '재채기를 참고 있는', '이사 첫날 길 잃은', '생일을 혼자만 아는', '치과 예약을 미룬', '매운 떡볶이에 진', '퇴근 버스에서 잠든',
  '눈싸움에서 이긴', '장바구니만 채우는', '노래방에서 마이크를 안 놓는', '사진 찍히기 싫은', '택배를 기다리는', '비 오는 날만 신난',
  '숙제를 강아지 탓으로 돌리는', '어제 산 신발을 자랑하는', '다이어트는 내일부터인', '방귀를 뀌고 모른 척하는', '윗집 소리에 귀 기울이는', '고백을 연습하는',
  '지갑을 냉장고에 둔', '운동을 등록만 한', '간지럼을 많이 타는', '막차를 놓치고 웃는', '인사를 두 번 한', '단체 사진에서 눈 감은',
];

