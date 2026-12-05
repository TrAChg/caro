import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  applyMove,
  canUndo,
  checkWinAt,
  createBoard,
  createGameState,
  resetGame,
  undoMove,
} from './engine';
import type { Board, Player } from './types';

function placeStones(board: Board, player: Player, coords: [number, number][]): void {
  for (const [r, c] of coords) {
    board[r][c] = player;
  }
}

/**
 * Generates a full 15x15 board pattern that contains no 5-in-a-row for either player.
 * Using a 2x2 repeating block pattern shifted every 2 rows ensures max run length <= 4
 * in horizontal, vertical, and both diagonal directions.
 */
function createDrawBoardExceptLastCell(): { board: Board; lastRow: number; lastCol: number; lastPlayer: Player } {
  const board = createBoard();
  // Pattern: every 2x2 block alternates, shifted horizontally every 2 rows:
  // Actually, let's use a known Gomoku no-5-in-a-row tiling:
  // row-pair 0 (r%4 in 0,1): X X O O X X O O ...
  // row-pair 1 (r%4 in 2,3): O O X X O O X X ...
  // Check max run:
  // Horizontal: at most 2
  // Vertical: at most 2
  // Diagonal: let's check (0,0)=X, (1,1)=X, (2,2)=X, (3,3)=X, (4,4)=X -> wait!
  // Let's shift by 1 column every 2 rows instead so diagonals break every 2-3 cells!
  // Better yet: (Math.floor(r / 2) + Math.floor(c / 2)) % 2 gives:
  // r=0,1: XXOOXXOO...
  // r=2,3: OOXXOOXX...
  // Diagonal (0,0)=X, (1,1)=X, (2,2)=X, (3,3)=X -> that's 5+!
  // Instead, use row-by-row shift of 2 every row:
  // Pattern: ((r % 2 === 0 ? 0 : 1) + Math.floor(c / 2)) % 2
  // r=0: X X O O X X O O
  // r=1: O O X X O O X X
  // r=2: X X O O X X O O
  // Horizontal: max 2!
  // Vertical: alternates every row -> max 1!
  // Diagonal down-right from (0,0): (0,0)X, (1,1)O, (2,2)O, (3,3)X, (4,4)X -> max 2!
  // Diagonal down-left from (0,4): (0,4)X, (1,3)X, (2,2)O, (3,1)O, (4,0)X -> max 2!
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const val = ((r % 2) + Math.floor(c / 2)) % 2;
      board[r][c] = val === 0 ? 'X' : 'O';
    }
  }
  const lastRow = BOARD_SIZE - 1;
  const lastCol = BOARD_SIZE - 1;
  const lastPlayer = board[lastRow][lastCol] as Player;
  board[lastRow][lastCol] = null;
  return { board, lastRow, lastCol, lastPlayer };
}

describe('Caro Engine — win detection', () => {
  it('detects horizontal 5-in-a-row', () => {
    const board = createBoard();
    placeStones(board, 'X', [
      [7, 3],
      [7, 4],
      [7, 5],
      [7, 6],
      [7, 7],
    ]);

    const win = checkWinAt(board, 7, 5, true);
    expect(win).not.toBeNull();
    expect(win?.winner).toBe('X');
    expect(win?.line).toHaveLength(5);
  });

  it('detects vertical 5-in-a-row', () => {
    const board = createBoard();
    placeStones(board, 'O', [
      [2, 9],
      [3, 9],
      [4, 9],
      [5, 9],
      [6, 9],
    ]);

    const win = checkWinAt(board, 6, 9, true);
    expect(win).not.toBeNull();
    expect(win?.winner).toBe('O');
    expect(win?.line).toHaveLength(5);
  });

  it('detects diagonal down-right 5-in-a-row', () => {
    const board = createBoard();
    placeStones(board, 'X', [
      [3, 3],
      [4, 4],
      [5, 5],
      [6, 6],
      [7, 7],
    ]);

    const win = checkWinAt(board, 5, 5, true);
    expect(win).not.toBeNull();
    expect(win?.winner).toBe('X');
    expect(win?.line).toHaveLength(5);
  });

  it('detects diagonal down-left 5-in-a-row', () => {
    const board = createBoard();
    placeStones(board, 'O', [
      [3, 11],
      [4, 10],
      [5, 9],
      [6, 8],
      [7, 7],
    ]);

    const win = checkWinAt(board, 3, 11, true);
    expect(win).not.toBeNull();
    expect(win?.winner).toBe('O');
    expect(win?.line).toHaveLength(5);
  });

  it('does not trigger a win for 4-in-a-row', () => {
    const board = createBoard();
    placeStones(board, 'X', [
      [7, 4],
      [7, 5],
      [7, 6],
      [7, 7],
    ]);

    expect(checkWinAt(board, 7, 6, false)).toBeNull();
    expect(checkWinAt(board, 7, 6, true)).toBeNull();
  });
});

describe('Caro Engine — standard vs. Vietnamese blocked-both-ends rule', () => {
  it('blocks an exact 5-in-a-row surrounded by opponent pieces when blockTwoEnds is enabled, but allows it when disabled', () => {
    const board = createBoard();
    // O X X X X X O
    placeStones(board, 'O', [
      [7, 2],
      [7, 8],
    ]);
    placeStones(board, 'X', [
      [7, 3],
      [7, 4],
      [7, 5],
      [7, 6],
      [7, 7],
    ]);

    expect(checkWinAt(board, 7, 5, true)).toBeNull();

    const standardWin = checkWinAt(board, 7, 5, false);
    expect(standardWin).not.toBeNull();
    expect(standardWin?.winner).toBe('X');
  });

  it('blocks diagonal exact 5-in-a-row blocked on both ends when blockTwoEnds is enabled', () => {
    const board = createBoard();
    placeStones(board, 'X', [
      [2, 2],
      [8, 8],
    ]);
    placeStones(board, 'O', [
      [3, 3],
      [4, 4],
      [5, 5],
      [6, 6],
      [7, 7],
    ]);

    expect(checkWinAt(board, 5, 5, true)).toBeNull();
    expect(checkWinAt(board, 5, 5, false)?.winner).toBe('O');
  });

  it('wins when only one end is blocked by opponent under blockTwoEnds', () => {
    const board = createBoard();
    // O X X X X X _
    placeStones(board, 'O', [[7, 2]]);
    placeStones(board, 'X', [
      [7, 3],
      [7, 4],
      [7, 5],
      [7, 6],
      [7, 7],
    ]);

    const win = checkWinAt(board, 7, 7, true);
    expect(win).not.toBeNull();
    expect(win?.winner).toBe('X');
  });

  it('wins at the edge of the board even when the inner end is blocked by opponent', () => {
    const board = createBoard();
    // |edge| X X X X X O
    placeStones(board, 'X', [
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
    ]);
    placeStones(board, 'O', [[0, 5]]);

    const winLeftEdge = checkWinAt(board, 0, 2, true);
    expect(winLeftEdge).not.toBeNull();
    expect(winLeftEdge?.winner).toBe('X');

    // Bottom-right vertical edge: O above 5 X's ending at row 14
    const board2 = createBoard();
    placeStones(board2, 'O', [[9, 14]]);
    placeStones(board2, 'X', [
      [10, 14],
      [11, 14],
      [12, 14],
      [13, 14],
      [14, 14],
    ]);

    const winBottomEdge = checkWinAt(board2, 14, 14, true);
    expect(winBottomEdge).not.toBeNull();
    expect(winBottomEdge?.winner).toBe('X');
  });

  it('wins on an overline (6-in-a-row) even with opponent pieces at both outer ends', () => {
    const board = createBoard();
    // O X X X X X X O
    placeStones(board, 'O', [
      [7, 2],
      [7, 9],
    ]);
    placeStones(board, 'X', [
      [7, 3],
      [7, 4],
      [7, 5],
      [7, 6],
      [7, 7],
      [7, 8],
    ]);

    const win = checkWinAt(board, 7, 5, true);
    expect(win).not.toBeNull();
    expect(win?.winner).toBe('X');
    expect(win?.line).toHaveLength(6);
  });

  it('wins if a move forms both a blocked-both-ends 5 and an unblocked 5 in another direction', () => {
    const board = createBoard();
    // Horizontal blocked-both-ends at row 7: O X X X X X O (cols 2..8)
    placeStones(board, 'O', [
      [7, 2],
      [7, 8],
    ]);
    placeStones(board, 'X', [
      [7, 3],
      [7, 4],
      [7, 5],
      [7, 6],
      [7, 7],
    ]);
    // Vertical unblocked through (7, 5): rows 5..9
    placeStones(board, 'X', [
      [5, 5],
      [6, 5],
      [8, 5],
      [9, 5],
    ]);

    const win = checkWinAt(board, 7, 5, true);
    expect(win).not.toBeNull();
    expect(win?.winner).toBe('X');
    expect(win?.line).toEqual([
      { row: 5, col: 5 },
      { row: 6, col: 5 },
      { row: 7, col: 5 },
      { row: 8, col: 5 },
      { row: 9, col: 5 },
    ]);
  });
});

describe('Caro Engine — draw detection, undo, and reset', () => {
  it('detects a draw when the 15x15 board is completely filled with no winning line', () => {
    const { board, lastRow, lastCol, lastPlayer } = createDrawBoardExceptLastCell();
    const state = {
      ...createGameState({ mode: 'pvp', blockTwoEnds: true }),
      board,
      currentPlayer: lastPlayer,
      history: Array.from({ length: BOARD_SIZE * BOARD_SIZE - 1 }, () => ({
        row: 0,
        col: 0,
        player: 'X' as Player,
      })),
    };

    const next = applyMove(state, lastRow, lastCol);
    expect(next.status).toBe('draw');
    expect(next.winner).toBeNull();
    expect(next.winningLine).toEqual([]);
  });

  it('prioritizes a win over a draw on the final cell of the board', () => {
    const { board, lastRow, lastCol } = createDrawBoardExceptLastCell();
    // Create 4 X's leading into (14, 14) along row 14
    placeStones(board, 'X', [
      [14, 10],
      [14, 11],
      [14, 12],
      [14, 13],
    ]);
    const state = {
      ...createGameState({ mode: 'pvp', blockTwoEnds: false }),
      board,
      currentPlayer: 'X' as Player,
      history: Array.from({ length: BOARD_SIZE * BOARD_SIZE - 1 }, () => ({
        row: 0,
        col: 0,
        player: 'X' as Player,
      })),
    };

    const next = applyMove(state, lastRow, lastCol);
    expect(next.status).toBe('won');
    expect(next.winner).toBe('X');
  });

  it('rejects moves on occupied cells, out-of-bounds coordinates, or after game over', () => {
    let state = createGameState({ mode: 'pvp' });
    state = applyMove(state, 7, 7);
    expect(applyMove(state, 7, 7)).toBe(state);
    expect(applyMove(state, -1, 0)).toBe(state);
    expect(applyMove(state, BOARD_SIZE, 0)).toBe(state);

    // Finish a game
    state = applyMove(state, 0, 0); // O
    state = applyMove(state, 7, 8); // X
    state = applyMove(state, 0, 1); // O
    state = applyMove(state, 7, 9); // X
    state = applyMove(state, 0, 2); // O
    state = applyMove(state, 7, 10); // X
    state = applyMove(state, 0, 3); // O
    state = applyMove(state, 7, 11); // X wins

    expect(state.status).toBe('won');
    expect(applyMove(state, 1, 1)).toBe(state);
  });

  it('undoes moves cleanly in PvP mode, including from a won state', () => {
    let state = createGameState({ mode: 'pvp' });
    expect(canUndo(state)).toBe(false);

    state = applyMove(state, 7, 3); // X
    state = applyMove(state, 0, 0); // O
    state = applyMove(state, 7, 4); // X
    state = applyMove(state, 0, 1); // O
    state = applyMove(state, 7, 5); // X
    state = applyMove(state, 0, 2); // O
    state = applyMove(state, 7, 6); // X
    state = applyMove(state, 0, 3); // O
    state = applyMove(state, 7, 7); // X wins

    expect(state.status).toBe('won');
    expect(canUndo(state)).toBe(true);

    const undone = undoMove(state);
    expect(undone.status).toBe('playing');
    expect(undone.winner).toBeNull();
    expect(undone.winningLine).toEqual([]);
    expect(undone.currentPlayer).toBe('X');
    expect(undone.board[7][7]).toBeNull();
    expect(undone.history).toHaveLength(8);
  });

  it('undoes both AI and human moves in vs. AI mode', () => {
    let state = createGameState({ mode: 'ai', humanPlayer: 'X' });
    state = applyMove(state, 7, 7); // Human X
    state = applyMove(state, 7, 8); // AI O

    expect(canUndo(state)).toBe(true);
    const undone = undoMove(state);
    expect(undone.history).toHaveLength(0);
    expect(undone.board[7][7]).toBeNull();
    expect(undone.board[7][8]).toBeNull();
    expect(undone.currentPlayer).toBe('X');
  });

  it('does not allow undoing AI opening move when human plays O and has not moved yet', () => {
    let state = createGameState({ mode: 'ai', humanPlayer: 'O' });
    state = applyMove(state, 7, 7); // AI X opening move
    expect(canUndo(state)).toBe(false);
    expect(undoMove(state)).toBe(state);
  });

  it('resets board and history while keeping settings and applying overrides', () => {
    let state = createGameState({ mode: 'ai', blockTwoEnds: false, humanPlayer: 'O' });
    state = applyMove(state, 7, 7);
    state = applyMove(state, 7, 8);

    const fresh = resetGame(state);
    expect(fresh.history).toHaveLength(0);
    expect(fresh.board[7][7]).toBeNull();
    expect(fresh.currentPlayer).toBe('X');
    expect(fresh.status).toBe('playing');
    expect(fresh.mode).toBe('ai');
    expect(fresh.blockTwoEnds).toBe(false);
    expect(fresh.humanPlayer).toBe('O');

    const switched = resetGame(state, { mode: 'pvp', blockTwoEnds: true });
    expect(switched.mode).toBe('pvp');
    expect(switched.blockTwoEnds).toBe(true);
  });
});
