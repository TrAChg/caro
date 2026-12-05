import { BOARD_SIZE, DIRECTIONS, checkWinAt, cloneBoard, getOpponent, isInBounds } from './engine';
import type { Board, Coord, Player } from './types';

const SCORE = {
  WIN: 1_000_000,
  OPEN_FOUR: 100_000,
  FORK_BONUS: 45_000,
  OPEN_THREE: 15_000,
  HALF_FOUR: 12_000,
  BROKEN_FOUR: 10_000,
  BROKEN_OPEN_THREE: 8_000,
  HALF_THREE: 1_500,
  OPEN_TWO: 800,
  HALF_TWO: 120,
  DEAD_FOUR: 200,
  OPEN_ONE: 40,
  HALF_ONE: 10,
} as const;

interface DirectionEval {
  score: number;
  isMajorThreat: boolean;
}

function getCandidateMoves(board: Board): Coord[] {
  const size = board.length;
  let hasStones = false;
  const seen = new Uint8Array(size * size);
  const candidates: Coord[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] !== null) {
        hasStones = true;
        const rMin = Math.max(0, r - 2);
        const rMax = Math.min(size - 1, r + 2);
        const cMin = Math.max(0, c - 2);
        const cMax = Math.min(size - 1, c + 2);

        for (let nr = rMin; nr <= rMax; nr++) {
          for (let nc = cMin; nc <= cMax; nc++) {
            const idx = nr * size + nc;
            if (!seen[idx] && board[nr][nc] === null) {
              seen[idx] = 1;
              candidates.push({ row: nr, col: nc });
            }
          }
        }
      }
    }
  }

  if (!hasStones) {
    const center = Math.floor(size / 2);
    return [{ row: center, col: center }];
  }

  return candidates;
}

function countContiguous(
  board: Board,
  startRow: number,
  startCol: number,
  dr: number,
  dc: number,
  player: Player,
): number {
  const size = board.length;
  let count = 0;
  let r = startRow;
  let c = startCol;
  while (isInBounds(r, c, size) && board[r][c] === player) {
    count++;
    r += dr;
    c += dc;
  }
  return count;
}

function countAvailableSpan(
  board: Board,
  row: number,
  col: number,
  dr: number,
  dc: number,
  opponent: Player,
): number {
  const size = board.length;
  let span = 1;

  let r = row - dr;
  let c = col - dc;
  while (isInBounds(r, c, size) && board[r][c] !== opponent && span < 9) {
    span++;
    r -= dr;
    c -= dc;
  }

  r = row + dr;
  c = col + dc;
  while (isInBounds(r, c, size) && board[r][c] !== opponent && span < 9) {
    span++;
    r += dr;
    c += dc;
  }

  return span;
}

function evaluateDirection(
  board: Board,
  row: number,
  col: number,
  dr: number,
  dc: number,
  player: Player,
  blockTwoEnds: boolean,
): DirectionEval {
  const size = board.length;
  const opponent = getOpponent(player);

  // If fewer than 5 non-opponent cells exist along this axis, no 5-in-a-row is possible
  if (countAvailableSpan(board, row, col, dr, dc, opponent) < 5) {
    return { score: 0, isMajorThreat: false };
  }

  const negCount = countContiguous(board, row - dr, col - dc, -dr, -dc, player);
  const posCount = countContiguous(board, row + dr, col + dc, dr, dc, player);
  const total = 1 + negCount + posCount;

  const beforeRow = row - (negCount + 1) * dr;
  const beforeCol = col - (negCount + 1) * dc;
  const afterRow = row + (posCount + 1) * dr;
  const afterCol = col + (posCount + 1) * dc;

  const beforeInBounds = isInBounds(beforeRow, beforeCol, size);
  const afterInBounds = isInBounds(afterRow, afterCol, size);

  const beforeOpen = beforeInBounds && board[beforeRow][beforeCol] === null;
  const afterOpen = afterInBounds && board[afterRow][afterCol] === null;
  const beforeOpponent = beforeInBounds && board[beforeRow][beforeCol] === opponent;
  const afterOpponent = afterInBounds && board[afterRow][afterCol] === opponent;

  const openEnds = (beforeOpen ? 1 : 0) + (afterOpen ? 1 : 0);

  if (total >= 5) {
    if (blockTwoEnds && total === 5 && beforeOpponent && afterOpponent) {
      return { score: 0, isMajorThreat: false };
    }
    return { score: SCORE.WIN, isMajorThreat: true };
  }

  // Check gapped extensions (one empty cell followed by player stones)
  const negGapCount = beforeOpen
    ? countContiguous(board, beforeRow - dr, beforeCol - dc, -dr, -dc, player)
    : 0;
  const posGapCount = afterOpen
    ? countContiguous(board, afterRow + dr, afterCol + dc, dr, dc, player)
    : 0;

  if (total === 4) {
    if (openEnds === 2) {
      return { score: SCORE.OPEN_FOUR, isMajorThreat: true };
    }
    if (openEnds === 1) {
      // Under Vietnamese Caro rule, a half-open 4 whose only open end leads directly
      // into an opponent piece (O X X X X _ O) cannot win on completion.
      if (blockTwoEnds) {
        if (beforeOpen && afterOpponent) {
          const beyondRow = beforeRow - dr;
          const beyondCol = beforeCol - dc;
          if (isInBounds(beyondRow, beyondCol, size) && board[beyondRow][beyondCol] === opponent) {
            return { score: SCORE.DEAD_FOUR, isMajorThreat: false };
          }
        }
        if (afterOpen && beforeOpponent) {
          const beyondRow = afterRow + dr;
          const beyondCol = afterCol + dc;
          if (isInBounds(beyondRow, beyondCol, size) && board[beyondRow][beyondCol] === opponent) {
            return { score: SCORE.DEAD_FOUR, isMajorThreat: false };
          }
        }
      }
      return { score: SCORE.HALF_FOUR, isMajorThreat: true };
    }
    return { score: 0, isMajorThreat: false };
  }

  // Broken 4: e.g. XXX_X or XX_XX
  if (total + negGapCount >= 4 || total + posGapCount >= 4) {
    return { score: SCORE.BROKEN_FOUR, isMajorThreat: true };
  }

  if (total === 3) {
    if (openEnds === 2) {
      return { score: SCORE.OPEN_THREE, isMajorThreat: true };
    }
    if (openEnds === 1) {
      return { score: SCORE.HALF_THREE, isMajorThreat: false };
    }
  }

  // Broken open 3: e.g. _XX_X_ or _X_XX_
  if (negGapCount > 0 && total + negGapCount === 3) {
    const outerBeforeRow = beforeRow - (negGapCount + 1) * dr;
    const outerBeforeCol = beforeCol - (negGapCount + 1) * dc;
    const outerBeforeOpen =
      isInBounds(outerBeforeRow, outerBeforeCol, size) &&
      board[outerBeforeRow][outerBeforeCol] === null;
    if (outerBeforeOpen && afterOpen) {
      return { score: SCORE.BROKEN_OPEN_THREE, isMajorThreat: true };
    }
  }

  if (posGapCount > 0 && total + posGapCount === 3) {
    const outerAfterRow = afterRow + (posGapCount + 1) * dr;
    const outerAfterCol = afterCol + (posGapCount + 1) * dc;
    const outerAfterOpen =
      isInBounds(outerAfterRow, outerAfterCol, size) &&
      board[outerAfterRow][outerAfterCol] === null;
    if (beforeOpen && outerAfterOpen) {
      return { score: SCORE.BROKEN_OPEN_THREE, isMajorThreat: true };
    }
  }

  if (total === 2) {
    if (openEnds === 2) {
      return { score: SCORE.OPEN_TWO, isMajorThreat: false };
    }
    if (openEnds === 1) {
      return { score: SCORE.HALF_TWO, isMajorThreat: false };
    }
  }

  if (total === 1) {
    if (openEnds === 2) {
      return { score: SCORE.OPEN_ONE, isMajorThreat: false };
    }
    if (openEnds === 1) {
      return { score: SCORE.HALF_ONE, isMajorThreat: false };
    }
  }

  return { score: 0, isMajorThreat: false };
}

function evaluatePlacement(
  board: Board,
  row: number,
  col: number,
  player: Player,
  blockTwoEnds: boolean,
): number {
  let totalScore = 0;
  let majorThreats = 0;

  for (const [dr, dc] of DIRECTIONS) {
    const { score, isMajorThreat } = evaluateDirection(
      board,
      row,
      col,
      dr,
      dc,
      player,
      blockTwoEnds,
    );
    totalScore += score;
    if (isMajorThreat) {
      majorThreats++;
    }
  }

  if (majorThreats >= 2) {
    totalScore += SCORE.FORK_BONUS;
  }

  return totalScore;
}

function scoreCandidate(
  board: Board,
  row: number,
  col: number,
  aiPlayer: Player,
  blockTwoEnds: boolean,
): number {
  const opponent = getOpponent(aiPlayer);
  const attackScore = evaluatePlacement(board, row, col, aiPlayer, blockTwoEnds);
  const defenseScore = evaluatePlacement(board, row, col, opponent, blockTwoEnds);

  const center = Math.floor((board.length || BOARD_SIZE) / 2);
  const distFromCenter = Math.abs(row - center) + Math.abs(col - center);
  const centerBonus = Math.max(0, center * 2 - distFromCenter);

  return attackScore * 1.05 + defenseScore + centerBonus;
}

export function chooseAiMove(
  board: Board,
  aiPlayer: Player,
  blockTwoEnds: boolean,
): Coord | null {
  const candidates = getCandidateMoves(board);
  if (candidates.length === 0) {
    return null;
  }

  if (candidates.length === 1) {
    return candidates[0];
  }

  const workBoard = cloneBoard(board);
  const opponent = getOpponent(aiPlayer);

  // 1. Take an immediate winning move if available
  for (const coord of candidates) {
    workBoard[coord.row][coord.col] = aiPlayer;
    const win = checkWinAt(workBoard, coord.row, coord.col, blockTwoEnds);
    workBoard[coord.row][coord.col] = null;
    if (win) {
      return coord;
    }
  }

  // 2. Block opponent's immediate winning move(s)
  const urgentBlocks: Coord[] = [];
  for (const coord of candidates) {
    workBoard[coord.row][coord.col] = opponent;
    const opponentWin = checkWinAt(workBoard, coord.row, coord.col, blockTwoEnds);
    workBoard[coord.row][coord.col] = null;
    if (opponentWin) {
      urgentBlocks.push(coord);
    }
  }

  const pool = urgentBlocks.length > 0 ? urgentBlocks : candidates;

  // 3. Pick the highest-scoring move from the pool
  let bestMove = pool[0];
  let bestScore = -Infinity;

  for (const coord of pool) {
    const score = scoreCandidate(workBoard, coord.row, coord.col, aiPlayer, blockTwoEnds);
    if (score > bestScore) {
      bestScore = score;
      bestMove = coord;
    }
  }

  return bestMove;
}
