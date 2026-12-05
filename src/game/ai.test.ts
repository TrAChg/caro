import { describe, expect, it } from 'vitest';
import { chooseAiMove } from './ai';
import { BOARD_SIZE, checkWinAt, createBoard, isInBounds } from './engine';
import type { Board, Player } from './types';

function placeStones(board: Board, player: Player, coords: [number, number][]): void {
  for (const [r, c] of coords) {
    board[r][c] = player;
  }
}

describe('Caro AI — move generation', () => {
  it('plays the center cell on an empty board', () => {
    const board = createBoard();
    const move = chooseAiMove(board, 'X', true);
    expect(move).toEqual({ row: 7, col: 7 });
  });

  it('returns a valid in-bounds empty cell on a non-empty board', () => {
    const board = createBoard();
    board[7][7] = 'X';
    const move = chooseAiMove(board, 'O', true);
    expect(move).not.toBeNull();
    if (move) {
      expect(isInBounds(move.row, move.col, BOARD_SIZE)).toBe(true);
      expect(board[move.row][move.col]).toBeNull();
    }
  });

  it('returns null on a completely full board', () => {
    const board = createBoard();
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        board[r][c] = (r + c) % 2 === 0 ? 'X' : 'O';
      }
    }
    expect(chooseAiMove(board, 'O', true)).toBeNull();
  });

  it('takes an immediate winning move when available', () => {
    const board = createBoard();
    placeStones(board, 'O', [
      [5, 4],
      [5, 5],
      [5, 6],
      [5, 7],
    ]);
    placeStones(board, 'X', [
      [6, 4],
      [6, 5],
      [6, 6],
    ]);

    const move = chooseAiMove(board, 'O', true);
    expect(move).not.toBeNull();
    if (move) {
      board[move.row][move.col] = 'O';
      expect(checkWinAt(board, move.row, move.col, true)?.winner).toBe('O');
    }
  });

  it('blocks an opponent immediate winning move (4-in-a-row)', () => {
    const board = createBoard();
    // Human X has 4 in a row vertically with one end already blocked
    placeStones(board, 'O', [[2, 7]]);
    placeStones(board, 'X', [
      [3, 7],
      [4, 7],
      [5, 7],
      [6, 7],
    ]);

    const move = chooseAiMove(board, 'O', true);
    expect(move).toEqual({ row: 7, col: 7 });
  });

  it('prioritizes its own immediate winning move over blocking opponent 4-in-a-row', () => {
    const board = createBoard();
    // Opponent X threatens to win at (2, 7) or (7, 7)
    placeStones(board, 'X', [
      [3, 7],
      [4, 7],
      [5, 7],
      [6, 7],
    ]);
    // AI O can win immediately at (10, 6) or (10, 11)
    placeStones(board, 'O', [
      [10, 7],
      [10, 8],
      [10, 9],
      [10, 10],
    ]);

    const move = chooseAiMove(board, 'O', true);
    expect(move).not.toBeNull();
    if (move) {
      board[move.row][move.col] = 'O';
      expect(checkWinAt(board, move.row, move.col, true)?.winner).toBe('O');
    }
  });

  it('blocks an opponent open 3 threat', () => {
    const board = createBoard();
    // Human X has an open 3 horizontally: _ X X X _
    placeStones(board, 'X', [
      [7, 6],
      [7, 7],
      [7, 8],
    ]);
    placeStones(board, 'O', [
      [6, 6],
      [8, 8],
    ]);

    const move = chooseAiMove(board, 'O', true);
    expect(move).not.toBeNull();
    expect(
      (move?.row === 7 && move?.col === 5) || (move?.row === 7 && move?.col === 9),
    ).toBe(true);
  });

  it('respects the Vietnamese blocked-both-ends rule when evaluating winning moves', () => {
    const board = createBoard();
    // O has 4 in a row between two X's with a gap: X O O O O _ X
    // Completing at (7, 7) creates X O O O O O X which does NOT win under blockTwoEnds=true
    placeStones(board, 'X', [
      [7, 2],
      [7, 8],
    ]);
    placeStones(board, 'O', [
      [7, 3],
      [7, 4],
      [7, 5],
      [7, 6],
    ]);
    // Meanwhile O has a genuine winning move at (3, 10)
    placeStones(board, 'O', [
      [3, 6],
      [3, 7],
      [3, 8],
      [3, 9],
    ]);

    const move = chooseAiMove(board, 'O', true);
    expect(move).not.toBeNull();
    if (move) {
      board[move.row][move.col] = 'O';
      expect(checkWinAt(board, move.row, move.col, true)?.winner).toBe('O');
    }
  });
});
