import { CREATION, SUNFLOWERS, THINKER } from './masterpieces';
import type { Sketch } from './sketch-kit';

/** 대작 자리에 가끔 끼어드는 명작. 동판화와 유화처럼 그림체부터 다르고 명암까지 있다. */
export const MASTER_SKETCHES: Sketch[] = [
  { title: '생각이 너무 많아 그대로 굳은 사람', forbidden: ['로댕', '생각', '조각'], lines: [], art: THINKER },
  { title: '손끝 하나 차이로 못 만난 두 사람', forbidden: ['천지창조', '손가락', '미켈란젤로'], lines: [], art: CREATION },
  { title: '꽃병이 좁다고 투덜대는 해바라기', forbidden: ['고흐', '해바라기', '꽃병'], lines: [], art: SUNFLOWERS },
];

/** 명작의 금지어만 티가 나지 않게 섞는 가짜 낱말. 실제로는 나오지 않는 작품들이다. */
export const MASTER_DECOYS: [string, string, string][] = [
  ['모나리자', '미소', '다빈치'],
  ['뭉크', '절규', '다리'],
  ['진주', '귀걸이', '소녀'],
  ['클림트', '황금', '입맞춤'],
  ['피카소', '비둘기', '기타'],
  ['모네', '수련', '연못'],
];
