import tap from './sounds/tap.mp3?no-inline';
import tick from './sounds/tick.mp3?no-inline';
import pop from './sounds/pop.mp3?no-inline';
import turn from './sounds/turn.mp3?no-inline';
import tear from './sounds/tear.mp3?no-inline';
import clock from './sounds/clock.mp3?no-inline';
import bell from './sounds/bell.mp3?no-inline';
import clap from './sounds/clap.mp3?no-inline';
import polka from './sounds/polka.mp3?no-inline';
import piano from './sounds/piano.mp3?no-inline';
import pencil from './sounds/pencil.mp3?no-inline';
import knock from './sounds/knock.mp3?no-inline';
import magic from './sounds/magic.mp3?no-inline';
import buzz from './sounds/buzz.mp3?no-inline';

/** 소리 파일. scripts/sounds.sh가 위키미디어 공용의 녹음에서 잘라 만든다. */
export const ALL = { tap, tick, pop, turn, tear, clock, bell, clap, polka, piano, pencil, knock, magic, buzz };
export type Name = keyof typeof ALL;

/** 장난감 피아노는 만든 사람과 이용 조건을 밝혀야 쓸 수 있다. 나머지는 모두 저작권이 없는 녹음이다. */
export const CREDIT =
  '소리 출처: <a href="https://commons.wikimedia.org/wiki/Category:PDsounds.org" target="_blank" rel="noopener">위키미디어 공용</a>. 장난감 피아노는 <a href="https://commons.wikimedia.org/wiki/File:Escala_de_Do_mayor_ascendente_en_un_piano_de_juguete_Schoenhut.wav" target="_blank" rel="noopener">Luis Alvaz의 녹음</a>을 잘라 썼어요 (<a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ko" target="_blank" rel="noopener">CC BY-SA 4.0</a>).';
