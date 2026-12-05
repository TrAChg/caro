import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  applyMove,
  createGameState,
  resetGame,
  undoMove,
} from './engine';
import {
  DEFAULT_SCOREBOARD,
  SCOREBOARD_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  loadScoreboard,
  loadSettings,
  recordGameOutcome,
  saveScoreboard,
  saveSettings,
  type StorageLike,
} from './storage';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

class ThrowingStorage implements StorageLike {
  getItem(): string | null {
    throw new Error('Storage access denied');
  }

  setItem(): void {
    throw new Error('Quota exceeded');
  }
}

describe('Caro Storage — settings and scoreboard persistence', () => {
  it('saves and loads valid settings', () => {
    const store = new MemoryStorage();
    const custom = {
      mode: 'pvp' as const,
      humanPlayer: 'O' as const,
      aiDifficulty: 'hard' as const,
      blockTwoEnds: false,
    };

    expect(saveSettings(custom, store)).toBe(true);
    expect(loadSettings(store)).toEqual(custom);
  });

  it('saves and loads valid scoreboard', () => {
    const store = new MemoryStorage();
    const board = { xWins: 4, oWins: 2, draws: 1 };

    expect(saveScoreboard(board, store)).toBe(true);
    expect(loadScoreboard(store)).toEqual(board);
  });

  it('falls back safely on corrupt JSON or invalid schemas', () => {
    const store = new MemoryStorage();
    store.setItem(SETTINGS_STORAGE_KEY, '{not valid json');
    store.setItem(SCOREBOARD_STORAGE_KEY, 'not-json');

    expect(loadSettings(store)).toEqual(DEFAULT_CONFIG);
    expect(loadScoreboard(store)).toEqual(DEFAULT_SCOREBOARD);

    // Non-object JSON
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(['pvp']));
    store.setItem(SCOREBOARD_STORAGE_KEY, JSON.stringify(42));
    expect(loadSettings(store)).toEqual(DEFAULT_CONFIG);
    expect(loadScoreboard(store)).toEqual(DEFAULT_SCOREBOARD);

    // Partial / invalid field types fall back field-by-field
    store.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        mode: 'invalid',
        humanPlayer: 'O',
        aiDifficulty: 'impossible',
        blockTwoEnds: 'yes',
      }),
    );
    expect(loadSettings(store)).toEqual({
      mode: DEFAULT_CONFIG.mode,
      humanPlayer: 'O',
      aiDifficulty: DEFAULT_CONFIG.aiDifficulty,
      blockTwoEnds: DEFAULT_CONFIG.blockTwoEnds,
    });

    store.setItem(
      SCOREBOARD_STORAGE_KEY,
      JSON.stringify({
        xWins: -3,
        oWins: 2.5,
        draws: 7,
      }),
    );
    expect(loadScoreboard(store)).toEqual({
      xWins: 0,
      oWins: 0,
      draws: 7,
    });
  });

  it('handles unavailable or throwing storage gracefully', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_CONFIG);
    expect(saveSettings(DEFAULT_CONFIG, null)).toBe(false);
    expect(loadScoreboard(null)).toEqual(DEFAULT_SCOREBOARD);
    expect(saveScoreboard(DEFAULT_SCOREBOARD, null)).toBe(false);

    const throwing = new ThrowingStorage();
    expect(loadSettings(throwing)).toEqual(DEFAULT_CONFIG);
    expect(saveSettings(DEFAULT_CONFIG, throwing)).toBe(false);
    expect(loadScoreboard(throwing)).toEqual(DEFAULT_SCOREBOARD);
    expect(saveScoreboard(DEFAULT_SCOREBOARD, throwing)).toBe(false);
  });
});

describe('Caro Scoreboard — score-increment invariants', () => {
  it('increments exactly once on win and does not double-count after undo/replay or setting switches', () => {
    let scoreboard = { ...DEFAULT_SCOREBOARD };
    let scored = false;
    let state = createGameState({ mode: 'pvp', blockTwoEnds: true });

    const moves: [number, number][] = [
      [7, 3], // X
      [0, 0], // O
      [7, 4], // X
      [0, 1], // O
      [7, 5], // X
      [0, 2], // O
      [7, 6], // X
      [0, 3], // O
    ];

    for (const [r, c] of moves) {
      const prev = state;
      state = applyMove(prev, r, c);
      const res = recordGameOutcome(scoreboard, prev, state, scored);
      scoreboard = res.scoreboard;
      scored = res.scored;
    }

    expect(scoreboard).toEqual({ xWins: 0, oWins: 0, draws: 0 });
    expect(scored).toBe(false);

    // Winning move for X
    const beforeWin = state;
    state = applyMove(beforeWin, 7, 7);
    expect(state.status).toBe('won');
    expect(state.winner).toBe('X');

    let res = recordGameOutcome(scoreboard, beforeWin, state, scored);
    scoreboard = res.scoreboard;
    scored = res.scored;
    expect(scoreboard).toEqual({ xWins: 1, oWins: 0, draws: 0 });
    expect(scored).toBe(true);

    // Switching settings on a finished game must not increment again
    const toggled = { ...state, blockTwoEnds: false };
    res = recordGameOutcome(scoreboard, state, toggled, scored);
    expect(res.scoreboard).toEqual({ xWins: 1, oWins: 0, draws: 0 });

    // Undoing the winning move and replaying it must not double-count
    const undone = undoMove(state);
    expect(undone.status).toBe('playing');
    const replayedWin = applyMove(undone, 7, 7);
    expect(replayedWin.status).toBe('won');

    res = recordGameOutcome(scoreboard, undone, replayedWin, scored);
    expect(res.scoreboard).toEqual({ xWins: 1, oWins: 0, draws: 0 });
    expect(res.scored).toBe(true);

    // Starting a new game resets scored flag and allows counting the next game
    const fresh = resetGame(state);
    expect(fresh.status).toBe('playing');
    const simulatedDraw = { ...fresh, status: 'draw' as const, winner: null };
    res = recordGameOutcome(scoreboard, fresh, simulatedDraw, false);
    expect(res.scoreboard).toEqual({ xWins: 1, oWins: 0, draws: 1 });
    expect(res.scored).toBe(true);
  });

  it('increments oWins when O wins', () => {
    const prev = createGameState({ mode: 'pvp' });
    const wonByO = { ...prev, status: 'won' as const, winner: 'O' as const };
    const res = recordGameOutcome(DEFAULT_SCOREBOARD, prev, wonByO, false);
    expect(res.scoreboard).toEqual({ xWins: 0, oWins: 1, draws: 0 });
    expect(res.scored).toBe(true);
  });
});
