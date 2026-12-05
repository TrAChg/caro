import { DEFAULT_CONFIG } from './engine';
import type { AiDifficulty, GameConfig, GameMode, GameState, Player, Scoreboard } from './types';

export const SETTINGS_STORAGE_KEY = 'caro.settings.v1';
export const SCOREBOARD_STORAGE_KEY = 'caro.scoreboard.v1';

export const DEFAULT_SCOREBOARD: Scoreboard = {
  xWins: 0,
  oWins: 0,
  draws: 0,
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage === null) {
    return null;
  }
  return storage ?? getDefaultStorage();
}

function isGameMode(value: unknown): value is GameMode {
  return value === 'pvp' || value === 'ai';
}

function isPlayer(value: unknown): value is Player {
  return value === 'X' || value === 'O';
}

function isAiDifficulty(value: unknown): value is AiDifficulty {
  return value === 'easy' || value === 'medium' || value === 'hard';
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function loadSettings(storage?: StorageLike | null): GameConfig {
  const store = resolveStorage(storage);
  if (!store) {
    return { ...DEFAULT_CONFIG };
  }

  try {
    const raw = store.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_CONFIG };
    }

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return { ...DEFAULT_CONFIG };
    }

    return {
      mode: isGameMode(parsed.mode) ? parsed.mode : DEFAULT_CONFIG.mode,
      humanPlayer: isPlayer(parsed.humanPlayer) ? parsed.humanPlayer : DEFAULT_CONFIG.humanPlayer,
      aiDifficulty: isAiDifficulty(parsed.aiDifficulty)
        ? parsed.aiDifficulty
        : DEFAULT_CONFIG.aiDifficulty,
      blockTwoEnds:
        typeof parsed.blockTwoEnds === 'boolean'
          ? parsed.blockTwoEnds
          : DEFAULT_CONFIG.blockTwoEnds,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveSettings(settings: GameConfig, storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store) {
    return false;
  }

  try {
    const payload: GameConfig = {
      mode: settings.mode,
      humanPlayer: settings.humanPlayer,
      aiDifficulty: settings.aiDifficulty,
      blockTwoEnds: settings.blockTwoEnds,
    };
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadScoreboard(storage?: StorageLike | null): Scoreboard {
  const store = resolveStorage(storage);
  if (!store) {
    return { ...DEFAULT_SCOREBOARD };
  }

  try {
    const raw = store.getItem(SCOREBOARD_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SCOREBOARD };
    }

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return { ...DEFAULT_SCOREBOARD };
    }

    return {
      xWins: isNonNegativeInt(parsed.xWins) ? parsed.xWins : 0,
      oWins: isNonNegativeInt(parsed.oWins) ? parsed.oWins : 0,
      draws: isNonNegativeInt(parsed.draws) ? parsed.draws : 0,
    };
  } catch {
    return { ...DEFAULT_SCOREBOARD };
  }
}

export function saveScoreboard(scoreboard: Scoreboard, storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store) {
    return false;
  }

  try {
    const payload: Scoreboard = {
      xWins: isNonNegativeInt(scoreboard.xWins) ? scoreboard.xWins : 0,
      oWins: isNonNegativeInt(scoreboard.oWins) ? scoreboard.oWins : 0,
      draws: isNonNegativeInt(scoreboard.draws) ? scoreboard.draws : 0,
    };
    store.setItem(SCOREBOARD_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export interface OutcomeRecordResult {
  scoreboard: Scoreboard;
  scored: boolean;
}

/**
 * Increments the scoreboard at most once when a game transitions from `playing`
 * to `won` or `draw`. Once `alreadyScored` is true for a game, subsequent
 * undo/replay or settings changes will not double-count that game.
 */
export function recordGameOutcome(
  scoreboard: Scoreboard,
  prevState: GameState,
  nextState: GameState,
  alreadyScored: boolean,
): OutcomeRecordResult {
  if (alreadyScored) {
    return { scoreboard, scored: true };
  }

  if (prevState.status !== 'playing') {
    return { scoreboard, scored: false };
  }

  if (nextState.status === 'won' && nextState.winner) {
    const updated: Scoreboard =
      nextState.winner === 'X'
        ? { ...scoreboard, xWins: scoreboard.xWins + 1 }
        : { ...scoreboard, oWins: scoreboard.oWins + 1 };
    return { scoreboard: updated, scored: true };
  }

  if (nextState.status === 'draw') {
    return {
      scoreboard: { ...scoreboard, draws: scoreboard.draws + 1 },
      scored: true,
    };
  }

  return { scoreboard, scored: false };
}
