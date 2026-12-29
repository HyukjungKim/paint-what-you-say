import type { ClientMessage } from '../shared/protocol';

/** 보냈으면 true */
export type Send = (message: ClientMessage) => boolean;

/** 조각 판과 손그림 판이 함께 지키는 약속 */
export interface Pad {
  readonly el: HTMLElement;
  readonly empty: boolean;
  /** 아직 보내지 못한 것을 보낸다. 모두 전했으면 true */
  push(round: number, send: Send): boolean;
  /** 다시 이어졌을 때 전하지 못했을 수 있는 것을 다시 보내게 한다 */
  resend(): void;
  /** 손을 떼지 않은 채 시간이 끝나 갈 때, 지금까지의 모습을 남긴다 */
  settle(): void;
}
