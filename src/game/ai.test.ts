import { describe, expect, it } from 'vitest';
import { chooseAiMove } from './ai';
import { BOARD_SIZE, createBoard, isInBounds } from './engine';
import type { AiDifficulty, Board, Player } from './types';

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

describe('Caro AI — difficulty levels (easy, medium, hard)', () => {
  const difficulties: AiDifficulty[] = ['easy', 'medium', 'hard'];

  it.each(difficulties)('%s takes an immediate 5-in-a-row win', (difficulty) => {
    const board = createBoard();
    placeStones(board, 'O', [
      [7, 4],
      [7, 5],
      [7, 6],
      [7, 7],
    ]);
    placeStones(board, 'X', [
      [8, 4],
      [8, 5],
      [8, 6],
    ]);

    const move = chooseAiMove(board, 'O', true, difficulty);
    expect([
      { row: 7, col: 3 },
      { row: 7, col: 8 },
    ]).toContainEqual(move);
  });

  it.each(difficulties)('%s blocks an opponent immediate 5-in-a-row win', (difficulty) => {
    const board = createBoard();
    placeStones(board, 'O', [[3, 7]]);
    placeStones(board, 'X', [
      [4, 7],
      [5, 7],
      [6, 7],
      [7, 7],
    ]);

    const move = chooseAiMove(board, 'O', true, difficulty);
    expect(move).toEqual({ row: 8, col: 7 });
  });

  it('easy selects legal moves with controlled variety among top candidates', () => {
    const board = createBoard();
    placeStones(board, 'X', [
      [7, 7],
      [7, 8],
    ]);
    placeStones(board, 'O', [[6, 7]]);

    const lowRoll = chooseAiMove(board, 'O', true, 'easy', { rng: () => 0.0 });
    const highRoll = chooseAiMove(board, 'O', true, 'easy', { rng: () => 0.95 });

    expect(lowRoll).not.toBeNull();
    expect(highRoll).not.toBeNull();
    if (lowRoll && highRoll) {
      expect(isInBounds(lowRoll.row, lowRoll.col, BOARD_SIZE)).toBe(true);
      expect(isInBounds(highRoll.row, highRoll.col, BOARD_SIZE)).toBe(true);
      expect(board[lowRoll.row][lowRoll.col]).toBeNull();
      expect(board[highRoll.row][highRoll.col]).toBeNull();
      expect(lowRoll).not.toEqual(highRoll);
    }
  });

  it('hard finds a 2-move forcing win via lookahead', () => {
    const board = createBoard();
    // O has two intersecting lines meeting at (7, 7):
    // Horizontal: (7, 5), (7, 6) with (7, 8) already placed -> playing (7, 7) makes an open 4 (7,5..8)
    // Plus a distracting opponent open-3 elsewhere: X at (11, 5), (11, 6), (11, 7)
    // Playing (7, 7) creates an unstoppable open 4 and wins in 2 moves even though X has an open 3.
    placeStones(board, 'O', [
      [7, 5],
      [7, 6],
      [7, 8],
    ]);
    placeStones(board, 'X', [
      [11, 5],
      [11, 6],
      [11, 7],
      [6, 4],
    ]);

    const move = chooseAiMove(board, 'O', true, 'hard');
    expect(move).toEqual({ row: 7, col: 7 });
  });

  it('hard finds a 2-move forcing defense to prevent an unstoppable opponent open-four', () => {
    const board = createBoard();
    // X threatens to play (7, 7) on the next turn to create an unstoppable open 4:
    // (7, 5), (7, 6), _, (7, 8) with both outer ends (7, 4) and (7, 9) open.
    // O has a quiet two-stone group nearby, so O must block (7, 7) immediately.
    placeStones(board, 'X', [
      [7, 5],
      [7, 6],
      [7, 8],
    ]);
    placeStones(board, 'O', [
      [4, 4],
      [4, 5],
      [9, 9],
    ]);

    const move = chooseAiMove(board, 'O', true, 'hard');
    expect(move).toEqual({ row: 7, col: 7 });
  });

  it('hard respects blockTwoEnds during lookahead search', () => {
    const board = createBoard();
    // Row 3 has an O 4-in-a-row pocket blocked by X on both outer ends:
    // X at (3, 2) and (3, 8), O at (3, 3), (3, 4), (3, 5), (3, 6).
    // Playing (3, 7) is a dead exact-5 when blockTwoEnds=true, but an immediate win when blockTwoEnds=false.
    // Meanwhile O has a live open-3 at (7, 6), (7, 7), (7, 8) that wins in 2 moves.
    placeStones(board, 'X', [
      [3, 2],
      [3, 8],
      [10, 10],
      [10, 11],
    ]);
    placeStones(board, 'O', [
      [3, 3],
      [3, 4],
      [3, 5],
      [3, 6],
      [7, 6],
      [7, 7],
      [7, 8],
    ]);

    const moveWithRule = chooseAiMove(board, 'O', true, 'hard');
    expect([
      { row: 7, col: 5 },
      { row: 7, col: 9 },
    ]).toContainEqual(moveWithRule);

    const moveWithoutRule = chooseAiMove(board, 'O', false, 'hard');
    expect(moveWithoutRule).toEqual({ row: 3, col: 7 });
  });

  it('hard ignores dead 5-cell pockets during multi-ply lookahead under blockTwoEnds', () => {
    const board = createBoard();
    // Row 3 has a 5-cell pocket for X bounded by O at (3, 2) and (3, 8): O _ X X X _ O
    // Under blockTwoEnds=true, X can never win in that pocket, so O should build its own
    // live open-3 at row 10 instead of wasting a move inside row 3.
    placeStones(board, 'O', [
      [3, 2],
      [3, 8],
      [10, 6],
      [10, 7],
      [10, 8],
    ]);
    placeStones(board, 'X', [
      [3, 4],
      [3, 5],
      [3, 6],
    ]);

    const moveWithRule = chooseAiMove(board, 'O', true, 'hard');
    expect([
      { row: 10, col: 5 },
      { row: 10, col: 9 },
    ]).toContainEqual(moveWithRule);
  });

  it('hard stays responsive under tight node and time budgets', () => {
    const board = createBoard();
    placeStones(board, 'X', [
      [7, 7],
      [7, 8],
      [8, 6],
    ]);
    placeStones(board, 'O', [
      [6, 7],
      [8, 8],
    ]);

    const start = Date.now();
    const move = chooseAiMove(board, 'O', true, 'hard', {
      timeBudgetMs: 50,
      maxNodes: 1500,
    });
    const elapsed = Date.now() - start;

    expect(move).not.toBeNull();
    if (move) {
      expect(isInBounds(move.row, move.col, BOARD_SIZE)).toBe(true);
      expect(board[move.row][move.col]).toBeNull();
    }
    expect(elapsed).toBeLessThan(200);
  });
});
