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

/** 소리 파일. scripts/sounds.sh가 위키미디어 공용의 녹음에서 잘라 만들고, piano와 polka는 scripts/musicbox.py가 만든다. */
export const ALL = { tap, tick, pop, turn, tear, clock, bell, clap, polka, piano, pencil, knock, magic, buzz };
export type Name = keyof typeof ALL;

export const CREDIT =
  '효과음은 <a href="https://commons.wikimedia.org/wiki/Category:PDsounds.org" target="_blank" rel="noopener">위키미디어 공용</a>의 퍼블릭 도메인 녹음이고, 오르골 소리는 새로 만들었어요.';
