import { describe, expect, it } from 'vitest';
import { chooseAiMove } from './ai';
import { BOARD_SIZE, createBoard, isInBounds } from './engine';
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
    expect([
      { row: 5, col: 3 },
      { row: 5, col: 8 },
    ]).toContainEqual(move);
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
    expect([
      { row: 10, col: 6 },
      { row: 10, col: 11 },
    ]).toContainEqual(move);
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
    placeStones(board, 'X', [
      [3, 2],
      [3, 8],
    ]);
    placeStones(board, 'O', [
      [3, 3],
      [3, 4],
      [3, 5],
      [3, 6],
    ]);
    placeStones(board, 'O', [
      [7, 6],
      [7, 7],
      [7, 8],
      [7, 9],
    ]);

    const moveWithRule = chooseAiMove(board, 'O', true);
    expect([
      { row: 7, col: 5 },
      { row: 7, col: 10 },
    ]).toContainEqual(moveWithRule);

    const moveWithoutRule = chooseAiMove(board, 'O', false);
    expect(moveWithoutRule).toEqual({ row: 3, col: 7 });
  });

  it('ignores dead 5-cell pockets bounded by opponent stones under blockTwoEnds', () => {
    const openThreePocket = createBoard();
    placeStones(openThreePocket, 'O', [
      [7, 2],
      [7, 8],
      [12, 5],
      [12, 8],
    ]);
    placeStones(openThreePocket, 'X', [
      [7, 4],
      [7, 6],
    ]);

    expect([
      { row: 12, col: 6 },
      { row: 12, col: 7 },
    ]).toContainEqual(chooseAiMove(openThreePocket, 'O', true));

    const brokenFourPocket = createBoard();
    placeStones(brokenFourPocket, 'O', [
      [7, 2],
      [7, 8],
      [12, 5],
      [12, 8],
    ]);
    placeStones(brokenFourPocket, 'X', [
      [7, 3],
      [7, 5],
      [7, 6],
    ]);

    expect([
      { row: 12, col: 6 },
      { row: 12, col: 7 },
    ]).toContainEqual(chooseAiMove(brokenFourPocket, 'O', true));
    expect(chooseAiMove(brokenFourPocket, 'O', false)).toEqual({ row: 7, col: 4 });
  });

  it('ranks a combined open three and broken four above a plain open three', () => {
    const board = createBoard();
    placeStones(board, 'X', [
      [5, 5],
      [5, 6],
      [5, 8],
      [9, 5],
      [9, 6],
    ]);
    placeStones(board, 'O', [[5, 9]]);

    expect(chooseAiMove(board, 'X', true)).toEqual({ row: 5, col: 4 });
    expect(chooseAiMove(board, 'O', true)).toEqual({ row: 5, col: 4 });
  });
});
