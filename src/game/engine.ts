import type {
  Board,
  Coord,
  GameConfig,
  GameState,
  Move,
  Player,
  WinResult,
} from './types';

export const BOARD_SIZE = 15;
export const WIN_LENGTH = 5;

export const DIRECTIONS: readonly [number, number][] = [
  [0, 1],  // Horizontal
  [1, 0],  // Vertical
  [1, 1],  // Diagonal down-right
  [1, -1], // Diagonal down-left
];

export const DEFAULT_CONFIG: GameConfig = {
  mode: 'ai',
  blockTwoEnds: true,
  humanPlayer: 'X',
  aiDifficulty: 'medium',
};

export function getOpponent(player: Player): Player {
  return player === 'X' ? 'O' : 'X';
}

export function isInBounds(row: number, col: number, size = BOARD_SIZE): boolean {
  return row >= 0 && row < size && col >= 0 && col < size;
}

export function createBoard(size = BOARD_SIZE): Board {
  return Array.from({ length: size }, () => Array<Player | null>(size).fill(null));
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => [...row]);
}

export function createGameState(config: Partial<GameConfig> = {}): GameState {
  const merged: GameConfig = {
    ...DEFAULT_CONFIG,
    ...config,
  };

  return {
    ...merged,
    board: createBoard(),
    currentPlayer: 'X',
    status: 'playing',
    winner: null,
    winningLine: [],
    history: [],
  };
}

export function isBoardFull(board: Board): boolean {
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      if (board[r][c] === null) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Checks whether the piece at (row, col) forms a winning line.
 *
 * When `blockTwoEnds` is true (Vietnamese Caro rule):
 * - An exact line of 5 whose two immediate ends are both blocked by the
 *   opponent's pieces does NOT win.
 * - Board edges are NOT opponent pieces, so a line of 5 touching a board edge
 *   with the other end blocked by an opponent piece still wins.
 * - Overlines (> 5) still win because they are not an exact line of 5 blocked
 *   on both immediate ends.
 *
 * When `blockTwoEnds` is false (standard Gomoku rule):
 * - Any contiguous line of 5 or more wins.
 */
export function checkWinAt(
  board: Board,
  row: number,
  col: number,
  blockTwoEnds: boolean,
): WinResult | null {
  const size = board.length;
  if (!isInBounds(row, col, size)) {
    return null;
  }

  const player = board[row][col];
  if (player === null) {
    return null;
  }

  const opponent = getOpponent(player);

  for (const [dr, dc] of DIRECTIONS) {
    const backward: Coord[] = [];
    let r = row - dr;
    let c = col - dc;
    while (isInBounds(r, c, size) && board[r][c] === player) {
      backward.push({ row: r, col: c });
      r -= dr;
      c -= dc;
    }
    backward.reverse();

    const forward: Coord[] = [];
    r = row + dr;
    c = col + dc;
    while (isInBounds(r, c, size) && board[r][c] === player) {
      forward.push({ row: r, col: c });
      r += dr;
      c += dc;
    }

    const line: Coord[] = [...backward, { row, col }, ...forward];

    if (line.length < WIN_LENGTH) {
      continue;
    }

    if (!blockTwoEnds || line.length > WIN_LENGTH) {
      return { winner: player, line };
    }

    // Exact line of 5 with Vietnamese Caro blocked-both-ends rule enabled
    const first = line[0];
    const last = line[line.length - 1];

    const beforeRow = first.row - dr;
    const beforeCol = first.col - dc;
    const afterRow = last.row + dr;
    const afterCol = last.col + dc;

    const blockedBefore =
      isInBounds(beforeRow, beforeCol, size) && board[beforeRow][beforeCol] === opponent;
    const blockedAfter =
      isInBounds(afterRow, afterCol, size) && board[afterRow][afterCol] === opponent;

    if (!(blockedBefore && blockedAfter)) {
      return { winner: player, line };
    }
  }

  return null;
}

export function applyMove(state: GameState, row: number, col: number): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  if (!isInBounds(row, col, state.board.length)) {
    return state;
  }

  if (state.board[row][col] !== null) {
    return state;
  }

  const nextBoard = cloneBoard(state.board);
  const player = state.currentPlayer;
  nextBoard[row][col] = player;

  const move: Move = { row, col, player };
  const nextHistory = [...state.history, move];

  const win = checkWinAt(nextBoard, row, col, state.blockTwoEnds);
  if (win) {
    return {
      ...state,
      board: nextBoard,
      status: 'won',
      winner: win.winner,
      winningLine: win.line,
      history: nextHistory,
    };
  }

  if (nextHistory.length >= state.board.length * state.board.length || isBoardFull(nextBoard)) {
    return {
      ...state,
      board: nextBoard,
      status: 'draw',
      winner: null,
      winningLine: [],
      history: nextHistory,
    };
  }

  return {
    ...state,
    board: nextBoard,
    currentPlayer: getOpponent(player),
    status: 'playing',
    winner: null,
    winningLine: [],
    history: nextHistory,
  };
}

export function getUndoSteps(state: GameState): number {
  if (state.history.length === 0) {
    return 0;
  }

  if (state.mode === 'pvp') {
    return 1;
  }

  const aiPlayer = getOpponent(state.humanPlayer);
  const lastMove = state.history[state.history.length - 1];

  if (lastMove.player === aiPlayer) {
    // Only allow undo if the human has made at least one move before AI's last move
    return state.history.length >= 2 ? 2 : 0;
  }

  return 1;
}

export function canUndo(state: GameState): boolean {
  return getUndoSteps(state) > 0;
}

export function undoMove(state: GameState, steps?: number): GameState {
  const count = steps ?? getUndoSteps(state);
  if (count <= 0 || state.history.length === 0) {
    return state;
  }

  const actualSteps = Math.min(count, state.history.length);
  const nextBoard = cloneBoard(state.board);
  const nextHistory = state.history.slice(0, state.history.length - actualSteps);

  for (let i = state.history.length - actualSteps; i < state.history.length; i++) {
    const move = state.history[i];
    nextBoard[move.row][move.col] = null;
  }

  const nextPlayer: Player = nextHistory.length % 2 === 0 ? 'X' : 'O';

  return {
    ...state,
    board: nextBoard,
    currentPlayer: nextPlayer,
    status: 'playing',
    winner: null,
    winningLine: [],
    history: nextHistory,
  };
}

export function resetGame(state: GameState, overrides: Partial<GameConfig> = {}): GameState {
  return createGameState({
    mode: overrides.mode ?? state.mode,
    blockTwoEnds: overrides.blockTwoEnds ?? state.blockTwoEnds,
    humanPlayer: overrides.humanPlayer ?? state.humanPlayer,
    aiDifficulty: overrides.aiDifficulty ?? state.aiDifficulty,
  });
}

export function getLastMove(state: GameState): Move | null {
  return state.history.length > 0 ? state.history[state.history.length - 1] : null;
}

export function isAiTurn(state: GameState): boolean {
  return (
    state.status === 'playing' &&
    state.mode === 'ai' &&
    state.currentPlayer !== state.humanPlayer
  );
}
