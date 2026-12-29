import { DurableObject } from 'cloudflare:workers';
import { act, current, drawersOf, hostOf, minPlayers, newGame, remember, tick, type Game } from '../game/engine';
import { svgOf } from '../game/sketches';
import { inksFor, viewFor } from '../game/view';
import { CHARACTERS } from '../shared/characters';
import { MAX_PLAYERS, NETWORK } from '../shared/config';
import type { Stroke } from '../shared/ink';
import { CLOSE_REFUSED, CLOSE_REPLACED, PING, PONG, type ClientMessage, type RefuseReason, type ServerMessage } from '../shared/protocol';
import type { Env } from './index';

interface SeatData {
  token: string;
  character: number;
}

interface Saved {
  code: string;
  seats: SeatData[];
  game: Game;
  touchedAt: number;
}

/** 소켓마다 붙여 두는 정보. 객체가 잠들었다 깨어나도 남는다. */
interface Tag {
  token: string | null;
  waiting: boolean;
  since: number;
  /** 어느 장면의 원본과 손그림까지 보냈는지 */
  ink?: string;
}

const random = () => crypto.getRandomValues(new Uint32Array(1))[0];

export class Room extends DurableObject<Env> {
  private saved: Saved | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    ctx.blockConcurrencyWhile(async () => {
      this.saved = (await ctx.storage.get<Saved>('room')) ?? null;
      if (this.saved) await this.restore(this.saved);
    });
  }

  /** 비어 있는 번호면 방을 만들고 첫 번째 자리의 토큰을 돌려준다. */
  async create(code: string, solo = false): Promise<string | null> {
    if (this.saved) return null;
    this.saved = { code, seats: [], game: newGame(solo), touchedAt: Date.now() };
    const { token } = this.addSeat();
    await this.save();
    return token;
  }

  async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    this.tag(server, { token: null, waiting: false, since: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 60_000) return;
    let message: ClientMessage;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;
    if (message.t === 'join') return this.join(ws, message.token, message.recent);

    let seat = this.seatOf(ws);
    if (seat < 0 || !this.saved) return;
    this.tag(ws, { ...this.tagOf(ws), since: Date.now() });
    if (message.t === 'admit') return this.admit(message.ok === true);
    if (message.t === 'leave') return this.leave(ws, seat);

    const { game } = this.saved;
    let online = this.presence();
    if (message.t === 'start' && game.phase === 'lobby' && seat === hostOf(online) && online.filter(Boolean).length >= minPlayers(game)) {
      // 대기실에서 끊긴 사람은 빼고 시작한다.
      this.saved.seats = this.saved.seats.filter((_, i) => online[i]);
      // 자리는 없어졌는데 소켓만 남아 있으면 끊는다. 다시 접속하면 이미 시작했다고 알려 준다.
      for (const other of this.ctx.getWebSockets()) if (this.tagOf(other).token && this.seatOf(other) < 0) other.close(4000, 'gone');
      seat = this.seatOf(ws);
      online = this.presence();
    }
    // 시간이 다 됐으면 늦게 온 행동보다 먼저 처리한다.
    tick(game, online, Date.now(), random());
    const changed = act(game, seat, online, message, Date.now(), random());
    this.saved.touchedAt = Date.now();
    // 그림 조각을 옮기는 동안에는 저장만 하고 아무에게도 알리지 않는다.
    if ((message.t === 'draw' || message.t === 'ink') && game.phase === 'draw') {
      if (changed) return this.save(message.t === 'ink' ? seat : undefined);
      // 서버에 없는 획 뒤에 이어 그리려 했으면, 서버의 그림을 다시 보내 맞추게 한다.
      if (message.t === 'ink' && message.from > (current(game).inks[seat]?.length ?? 0)) {
        this.tag(ws, { ...this.tagOf(ws), ink: undefined });
        await this.sync();
      }
      return;
    }
    if (changed && (message.t === 'start' || message.t === 'again')) await this.dropInks();
    await this.sync();
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.dropped(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.dropped(ws);
  }

  async alarm(): Promise<void> {
    if (!this.saved) return;
    if (Date.now() - this.saved.touchedAt >= NETWORK.roomIdleMs) return this.erase();
    await this.sync();
  }

  private async erase(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) this.refuse(ws, 'missing');
    this.saved = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private addSeat(): SeatData {
    const { seats } = this.saved!;
    const free = CHARACTERS.map((_, i) => i).filter((i) => !seats.some((s) => s.character === i));
    const seat = { token: crypto.randomUUID(), character: free[random() % free.length] };
    seats.push(seat);
    return seat;
  }

  private async join(ws: WebSocket, token?: string, recent?: string[]): Promise<void> {
    if (!this.saved) return this.refuse(ws, 'missing');
    const { seats, game } = this.saved;
    if (this.seatOf(ws) >= 0 || this.tagOf(ws).waiting) return;
    if (game.phase === 'lobby' && Array.isArray(recent)) remember(game, recent.filter((k) => typeof k === 'string' && k.length < 40).slice(-300));
    let seat = seats.find((s) => s.token === token);
    if (!seat && !game.solo && game.phase === 'lobby' && seats.length < MAX_PLAYERS) seat = this.addSeat();
    if (seat) return this.sit(ws, seat);

    // 혼자 해 보는 방에는 아무도 들어오지 않는다.
    if (game.solo) return this.refuse(ws, 'full');

    // 빈자리는 없지만 끊긴 사람이 있으면, 남은 사람에게 물어본다.
    const online = this.presence();
    const waiting = this.ctx.getWebSockets().some((s) => s.readyState === WebSocket.OPEN && this.tagOf(s).waiting);
    if (waiting || online.every(Boolean) || !online.some(Boolean)) return this.refuse(ws, seats.length < MAX_PLAYERS ? 'started' : 'full');
    this.tag(ws, { token: null, waiting: true, since: Date.now() });
    this.send(ws, { t: 'waiting' });
    await this.sync();
  }

  private async sit(ws: WebSocket, seat: SeatData): Promise<void> {
    for (const old of this.ctx.getWebSockets()) {
      if (old !== ws && this.tagOf(old).token === seat.token) {
        this.tag(old, { token: null, waiting: false, since: 0 });
        old.close(CLOSE_REPLACED, 'replaced');
      }
    }
    this.tag(ws, { token: seat.token, waiting: false, since: Date.now() });
    this.saved!.touchedAt = Date.now();
    this.send(ws, { t: 'joined', token: seat.token });
    await this.sync();
  }

  private async admit(ok: boolean): Promise<void> {
    const ws = this.ctx.getWebSockets().find((s) => this.tagOf(s).waiting && s.readyState === WebSocket.OPEN);
    if (!ws) return this.sync();
    const seat = this.saved!.seats[this.presence().indexOf(false)];
    if (!ok || !seat) {
      this.refuse(ws, 'denied');
      return this.sync();
    }
    seat.token = crypto.randomUUID();
    await this.sit(ws, seat);
  }

  /** 대기실에서 나가면 자리를 비우고, 게임 중에는 돌아올 수 있게 남겨 둔다. */
  private async leave(ws: WebSocket, seat: number): Promise<void> {
    const { seats, game } = this.saved!;
    if (game.phase === 'lobby') seats.splice(seat, 1);
    this.tag(ws, { token: null, waiting: false, since: 0 });
    ws.close(1000, 'left');
    if (!seats.length) return this.erase();
    await this.sync();
  }

  private async dropped(ws: WebSocket): Promise<void> {
    this.tag(ws, { token: null, waiting: false, since: 0 });
    await this.sync();
  }

  private refuse(ws: WebSocket, reason: RefuseReason): void {
    this.send(ws, { t: 'refused', reason });
    this.tag(ws, { token: null, waiting: false, since: 0 });
    ws.close(CLOSE_REFUSED, reason);
  }

  private seatOf(ws: WebSocket): number {
    const { token } = this.tagOf(ws);
    return token === null || !this.saved ? -1 : this.saved.seats.findIndex((s) => s.token === token);
  }

  private presence(): boolean[] {
    const alive = new Set(
      this.ctx
        .getWebSockets()
        .filter((ws) => {
          if (ws.readyState !== WebSocket.OPEN) return false;
          const heard = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
          return Date.now() - Math.max(heard, this.tagOf(ws).since) < NETWORK.staleMs;
        })
        .map((ws) => this.tagOf(ws).token),
    );
    return this.saved!.seats.map((s) => alive.has(s.token));
  }

  /** 시간과 연결 상태를 반영해 저장하고, 각 자리에 맞는 화면을 보낸다. */
  private async sync(): Promise<void> {
    if (!this.saved) return;
    const now = Date.now();
    const online = this.presence();
    tick(this.saved.game, online, now, random());
    await this.save();
    if (!this.saved) return;

    const { game } = this.saved;
    const sockets = this.ctx.getWebSockets();
    const presence = {
      code: this.saved.code,
      characters: this.saved.seats.map((s) => s.character),
      online,
      rejoinRequest: sockets.some((s) => this.tagOf(s).waiting && s.readyState === WebSocket.OPEN),
    };
    for (const ws of sockets) {
      const seat = this.seatOf(ws);
      if (seat < 0) continue;
      const scene = `${game.phase}:${game.rounds.length}:${game.rounds.at(-1)?.picture.key ?? ''}`;
      const view = viewFor(game, seat, presence, now);
      if (this.tagOf(ws).ink === scene) {
        // 원본은 이미 보냈다.
        for (const part of [view.describing, view.result, ...(view.gallery ?? [])]) if (part?.svg) part.svg = '';
      } else {
        for (const ink of inksFor(game, seat)) this.send(ws, { t: 'ink', ...ink });
        this.tag(ws, { ...this.tagOf(ws), ink: scene });
      }
      this.send(ws, { t: 'view', view });
    }
  }

  /** 손그림은 방 정보와 따로 저장한다. 한 값의 크기에 제한이 있고, 획마다 전부 다시 쓰지 않기 위해서다. */
  private async save(inkSeat?: number): Promise<void> {
    const { game, touchedAt } = this.saved!;
    // 원본도 획마다 다시 쓰기에는 커서, 깨어날 때 제목으로 찾는다.
    const rounds = game.rounds.map((round) => ({ ...round, inks: {}, picture: { ...round.picture, svg: undefined } }));
    const writes = [this.ctx.storage.put('room', { ...this.saved!, game: { ...game, rounds } })];
    if (inkSeat !== undefined) writes.push(this.ctx.storage.put(`ink:${rounds.length - 1}:${inkSeat}`, current(game).inks[inkSeat]));
    await Promise.all(writes);
    // 3분 모드에서는 시간 초과와 끊김을 짧은 간격으로 확인한다.
    const watching = game.phase === 'draw' && game.clock && this.ctx.getWebSockets().length > 0;
    const next = watching ? Math.min(game.clock!.endsAt ?? Infinity, Date.now() + NETWORK.watchMs) : touchedAt + NETWORK.roomIdleMs;
    await this.ctx.storage.setAlarm(next);
  }

  private async restore({ game, seats }: Saved): Promise<void> {
    // 손그림이 생기기 전에 만든 방도 이어서 할 수 있게 한다.
    game.settings.mode ??= 'pieces';
    for (const round of game.rounds) {
      round.inks = {};
      if (game.settings.mode === 'sketch') round.picture.svg ??= svgOf(round.picture.key);
      // 명작이 생기기 전에는 대작인지만 참, 거짓으로 적었다.
      if ((round.epic as unknown) === true) round.epic = 'epic';
      round.stars ??= {};
      round.entrants ??= drawersOf(round, seats.length);
    }
    for (const [key, strokes] of await this.ctx.storage.list<Stroke[]>({ prefix: 'ink:' })) {
      const [, round, seat] = key.split(':').map(Number);
      if (game.rounds[round]) game.rounds[round].inks[seat] = strokes;
    }
  }

  private async dropInks(): Promise<void> {
    const keys = [...(await this.ctx.storage.list({ prefix: 'ink:' })).keys()];
    for (let i = 0; i < keys.length; i += 128) await this.ctx.storage.delete(keys.slice(i, i + 128));
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // 이미 닫힌 연결이다. 다시 들어오면 최신 화면을 받는다.
    }
  }

  private tag(ws: WebSocket, tag: Tag): void {
    ws.serializeAttachment(tag);
  }

  private tagOf(ws: WebSocket): Tag {
    return (ws.deserializeAttachment() as Tag | null) ?? { token: null, waiting: false, since: 0 };
  }
}
