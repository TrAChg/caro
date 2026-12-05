import { BOARD_SIZE, DIRECTIONS, checkWinAt, cloneBoard, getOpponent, isInBounds } from './engine';
import type { AiDifficulty, Board, Coord, Player } from './types';

export interface AiSearchOptions {
  rng?: () => number;
  timeBudgetMs?: number;
  maxNodes?: number;
}

const SCORE = {
  WIN: 1_000_000,
  OPEN_FOUR: 100_000,
  FORK_BONUS: 45_000,
  OPEN_THREE_BROKEN_FOUR: 20_000,
  OPEN_THREE: 15_000,
  HALF_FOUR: 12_000,
  BROKEN_FOUR: 10_000,
  BROKEN_OPEN_THREE: 8_000,
  HALF_THREE: 1_500,
  OPEN_TWO: 800,
  HALF_TWO: 120,
  OPEN_ONE: 40,
  HALF_ONE: 10,
} as const;

const TERMINAL_WIN = 10_000_000;
const EASY_POOL_SIZE = 5;
const HARD_MAX_DEPTH = 4;
const HARD_ROOT_BRANCHING = 14;
const HARD_INNER_BRANCHING = 10;
const HARD_DEFAULT_TIME_BUDGET_MS = 250;
const HARD_DEFAULT_MAX_NODES = 25_000;

interface ScoredCandidate {
  coord: Coord;
  score: number;
}

interface SearchContext {
  nodes: number;
  maxNodes: number;
  deadline: number;
  aborted: boolean;
}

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

function hasWinnableSpan(
  board: Board,
  row: number,
  col: number,
  dr: number,
  dc: number,
  opponent: Player,
  blockTwoEnds: boolean,
): boolean {
  const size = board.length;
  let span = 1;

  let r = row - dr;
  let c = col - dc;
  while (isInBounds(r, c, size) && board[r][c] !== opponent && span < 6) {
    span++;
    r -= dr;
    c -= dc;
  }
  const negEndOpponent = isInBounds(r, c, size) && board[r][c] === opponent;

  r = row + dr;
  c = col + dc;
  while (isInBounds(r, c, size) && board[r][c] !== opponent && span < 6) {
    span++;
    r += dr;
    c += dc;
  }
  const posEndOpponent = isInBounds(r, c, size) && board[r][c] === opponent;

  if (span < 5) {
    return false;
  }

  if (blockTwoEnds && span === 5 && negEndOpponent && posEndOpponent) {
    return false;
  }

  return true;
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

  if (!hasWinnableSpan(board, row, col, dr, dc, opponent, blockTwoEnds)) {
    return { score: 0, isMajorThreat: false };
  }

  const negCount = countContiguous(board, row - dr, col - dc, -dr, -dc, player);
  const posCount = countContiguous(board, row + dr, col + dc, dr, dc, player);
  const total = 1 + negCount + posCount;

  const beforeRow = row - (negCount + 1) * dr;
  const beforeCol = col - (negCount + 1) * dc;
  const afterRow = row + (posCount + 1) * dr;
  const afterCol = col + (posCount + 1) * dc;

  const beforeOpen = isInBounds(beforeRow, beforeCol, size) && board[beforeRow][beforeCol] === null;
  const afterOpen = isInBounds(afterRow, afterCol, size) && board[afterRow][afterCol] === null;

  const openEnds = (beforeOpen ? 1 : 0) + (afterOpen ? 1 : 0);

  if (total >= 5) {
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
    return openEnds === 2
      ? { score: SCORE.OPEN_FOUR, isMajorThreat: true }
      : { score: SCORE.HALF_FOUR, isMajorThreat: true };
  }

  const hasNegBrokenFour = total + negGapCount >= 4;
  const hasPosBrokenFour = total + posGapCount >= 4;

  if (hasNegBrokenFour && hasPosBrokenFour) {
    return { score: SCORE.OPEN_FOUR, isMajorThreat: true };
  }

  // Broken 4: e.g. XXX_X or XX_XX
  if (hasNegBrokenFour || hasPosBrokenFour) {
    if (total === 3 && openEnds === 2) {
      return { score: SCORE.OPEN_THREE_BROKEN_FOUR, isMajorThreat: true };
    }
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

function scoreAndSortCandidates(
  board: Board,
  candidates: Coord[],
  player: Player,
  blockTwoEnds: boolean,
): ScoredCandidate[] {
  return candidates
    .map((coord) => ({
      coord,
      score: scoreCandidate(board, coord.row, coord.col, player, blockTwoEnds),
    }))
    .sort((a, b) => b.score - a.score);
}

function findImmediateWinningMove(
  board: Board,
  candidates: Coord[],
  player: Player,
  blockTwoEnds: boolean,
): Coord | null {
  for (const coord of candidates) {
    board[coord.row][coord.col] = player;
    const win = checkWinAt(board, coord.row, coord.col, blockTwoEnds);
    board[coord.row][coord.col] = null;
    if (win) {
      return coord;
    }
  }
  return null;
}

function findUrgentBlocks(
  board: Board,
  candidates: Coord[],
  opponent: Player,
  blockTwoEnds: boolean,
): Coord[] {
  const urgent: Coord[] = [];
  for (const coord of candidates) {
    board[coord.row][coord.col] = opponent;
    const opponentWin = checkWinAt(board, coord.row, coord.col, blockTwoEnds);
    board[coord.row][coord.col] = null;
    if (opponentWin) {
      urgent.push(coord);
    }
  }
  return urgent;
}

function chooseEasyMove(
  workBoard: Board,
  pool: Coord[],
  aiPlayer: Player,
  blockTwoEnds: boolean,
  rng: () => number,
): Coord {
  const scored = scoreAndSortCandidates(workBoard, pool, aiPlayer, blockTwoEnds);
  const top = scored.slice(0, Math.min(EASY_POOL_SIZE, scored.length));
  if (top.length === 1) {
    return top[0].coord;
  }

  // Weighted selection across top-ranked candidates so beginners see natural variety
  const weights = top.map((_, index) => top.length - index);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const clamped = Math.min(Math.max(rng(), 0), 0.9999999999);
  let threshold = clamped * totalWeight;

  for (let i = 0; i < top.length; i++) {
    threshold -= weights[i];
    if (threshold < 0) {
      return top[i].coord;
    }
  }

  return top[top.length - 1].coord;
}

function chooseMediumMove(
  workBoard: Board,
  pool: Coord[],
  aiPlayer: Player,
  blockTwoEnds: boolean,
): Coord {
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

function evaluateBoard(board: Board, sideToMove: Player, blockTwoEnds: boolean): number {
  const size = board.length;
  let myScore = 0;
  let oppScore = 0;
  let myHasFourThreat = false;
  let oppHasOpenFour = false;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const player = board[r][c];
      if (player === null) {
        continue;
      }

      const opponent = getOpponent(player);

      for (const [dr, dc] of DIRECTIONS) {
        // Only evaluate each contiguous run once from its starting cell
        const prevR = r - dr;
        const prevC = c - dc;
        if (isInBounds(prevR, prevC, size) && board[prevR][prevC] === player) {
          continue;
        }

        const len = countContiguous(board, r, c, dr, dc, player);
        const endR = r + (len - 1) * dr;
        const endC = c + (len - 1) * dc;

        if (!hasWinnableSpan(board, r, c, dr, dc, opponent, blockTwoEnds)) {
          continue;
        }

        const beforeOpen = isInBounds(prevR, prevC, size) && board[prevR][prevC] === null;
        const afterR = endR + dr;
        const afterC = endC + dc;
        const afterOpen = isInBounds(afterR, afterC, size) && board[afterR][afterC] === null;
        const openEnds = (beforeOpen ? 1 : 0) + (afterOpen ? 1 : 0);

        const gapLen = afterOpen
          ? countContiguous(board, afterR + dr, afterC + dc, dr, dc, player)
          : 0;

        let lineScore = 0;
        let isFourThreat = false;
        let isOpenFour = false;

        if (len >= 5) {
          lineScore = SCORE.WIN;
        } else if (len === 4) {
          if (openEnds === 2) {
            lineScore = SCORE.OPEN_FOUR;
            isFourThreat = true;
            isOpenFour = true;
          } else if (openEnds === 1) {
            lineScore = SCORE.HALF_FOUR;
            isFourThreat = true;
          }
        } else if (gapLen > 0 && len + gapLen >= 4) {
          lineScore = SCORE.BROKEN_FOUR;
          isFourThreat = true;
        } else if (len === 3) {
          if (openEnds === 2) {
            lineScore = SCORE.OPEN_THREE;
          } else if (openEnds === 1) {
            lineScore = SCORE.HALF_THREE;
          }
        } else if (gapLen > 0 && len + gapLen === 3 && beforeOpen) {
          const outerR = afterR + (gapLen + 1) * dr;
          const outerC = afterC + (gapLen + 1) * dc;
          if (isInBounds(outerR, outerC, size) && board[outerR][outerC] === null) {
            lineScore = SCORE.BROKEN_OPEN_THREE;
          }
        } else if (len === 2) {
          if (openEnds === 2) {
            lineScore = SCORE.OPEN_TWO;
          } else if (openEnds === 1) {
            lineScore = SCORE.HALF_TWO;
          }
        } else if (len === 1) {
          if (openEnds === 2) {
            lineScore = SCORE.OPEN_ONE;
          } else if (openEnds === 1) {
            lineScore = SCORE.HALF_ONE;
          }
        }

        if (player === sideToMove) {
          myScore += lineScore;
          if (isFourThreat) {
            myHasFourThreat = true;
          }
        } else {
          oppScore += lineScore;
          if (isOpenFour) {
            oppHasOpenFour = true;
          }
        }
      }
    }
  }

  if (myHasFourThreat) {
    myScore += SCORE.OPEN_FOUR * 3;
  } else if (oppHasOpenFour) {
    oppScore += SCORE.OPEN_FOUR * 2;
  }

  return myScore * 1.15 - oppScore;
}

function negamax(
  board: Board,
  depth: number,
  alpha: number,
  beta: number,
  currentPlayer: Player,
  blockTwoEnds: boolean,
  ply: number,
  ctx: SearchContext,
): number {
  ctx.nodes++;
  if (ctx.nodes >= ctx.maxNodes || ((ctx.nodes & 63) === 0 && Date.now() >= ctx.deadline)) {
    ctx.aborted = true;
    return 0;
  }

  const candidates = getCandidateMoves(board);
  if (candidates.length === 0) {
    return 0;
  }

  // Immediate win for side to move
  if (findImmediateWinningMove(board, candidates, currentPlayer, blockTwoEnds) !== null) {
    return TERMINAL_WIN - ply;
  }

  if (depth === 0) {
    return evaluateBoard(board, currentPlayer, blockTwoEnds);
  }

  const opponent = getOpponent(currentPlayer);
  const urgentBlocks = findUrgentBlocks(board, candidates, opponent, blockTwoEnds);

  // If opponent already has 2+ immediate winning squares and we have no immediate win, we lose next ply
  if (urgentBlocks.length >= 2) {
    return -(TERMINAL_WIN - (ply + 1));
  }

  const pool = urgentBlocks.length > 0 ? urgentBlocks : candidates;
  const ordered = scoreAndSortCandidates(board, pool, currentPlayer, blockTwoEnds).slice(
    0,
    HARD_INNER_BRANCHING,
  );

  let bestScore = -Infinity;

  for (const { coord } of ordered) {
    board[coord.row][coord.col] = currentPlayer;
    const score = -negamax(
      board,
      depth - 1,
      -beta,
      -alpha,
      opponent,
      blockTwoEnds,
      ply + 1,
      ctx,
    );
    board[coord.row][coord.col] = null;

    if (ctx.aborted) {
      return 0;
    }

    if (score > bestScore) {
      bestScore = score;
    }
    if (score > alpha) {
      alpha = score;
    }
    if (alpha >= beta) {
      break;
    }
  }

  return bestScore;
}

function chooseHardMove(
  workBoard: Board,
  pool: Coord[],
  aiPlayer: Player,
  blockTwoEnds: boolean,
  options?: AiSearchOptions,
): Coord {
  const orderedRoot = scoreAndSortCandidates(workBoard, pool, aiPlayer, blockTwoEnds).slice(
    0,
    HARD_ROOT_BRANCHING,
  );

  if (orderedRoot.length === 1) {
    return orderedRoot[0].coord;
  }

  const opponent = getOpponent(aiPlayer);
  const timeBudgetMs = options?.timeBudgetMs ?? HARD_DEFAULT_TIME_BUDGET_MS;
  const maxNodes = options?.maxNodes ?? HARD_DEFAULT_MAX_NODES;
  const ctx: SearchContext = {
    nodes: 0,
    maxNodes,
    deadline: Date.now() + timeBudgetMs,
    aborted: false,
  };

  let bestMove = orderedRoot[0].coord;
  const rootMoves = orderedRoot.map((item) => item.coord);

  // Iterative deepening so we always keep the best completed depth within budget
  for (let depth = 2; depth <= HARD_MAX_DEPTH; depth++) {
    let iterBestMove = rootMoves[0];
    let iterBestScore = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;

    for (const move of rootMoves) {
      workBoard[move.row][move.col] = aiPlayer;
      const score = -negamax(
        workBoard,
        depth - 1,
        -beta,
        -alpha,
        opponent,
        blockTwoEnds,
        1,
        ctx,
      );
      workBoard[move.row][move.col] = null;

      if (ctx.aborted) {
        break;
      }

      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestMove = move;
      }
      if (score > alpha) {
        alpha = score;
      }
    }

    if (ctx.aborted) {
      break;
    }

    bestMove = iterBestMove;

    // Move principal variation to front for the next iteration
    const pvIndex = rootMoves.findIndex(
      (m) => m.row === bestMove.row && m.col === bestMove.col,
    );
    if (pvIndex > 0) {
      rootMoves.splice(pvIndex, 1);
      rootMoves.unshift(bestMove);
    }

    if (iterBestScore >= TERMINAL_WIN - 100) {
      break;
    }
  }

  return bestMove;
}

export function chooseAiMove(
  board: Board,
  aiPlayer: Player,
  blockTwoEnds: boolean,
  difficulty: AiDifficulty = 'medium',
  options?: AiSearchOptions,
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

  // 1. Take an immediate winning move if available (all difficulties)
  const immediateWin = findImmediateWinningMove(workBoard, candidates, aiPlayer, blockTwoEnds);
  if (immediateWin) {
    return immediateWin;
  }

  // 2. Block opponent's immediate winning move(s) (all difficulties)
  const urgentBlocks = findUrgentBlocks(workBoard, candidates, opponent, blockTwoEnds);
  if (urgentBlocks.length === 1) {
    return urgentBlocks[0];
  }

  const pool = urgentBlocks.length > 0 ? urgentBlocks : candidates;

  if (difficulty === 'easy') {
    return chooseEasyMove(workBoard, pool, aiPlayer, blockTwoEnds, options?.rng ?? Math.random);
  }

  if (difficulty === 'hard') {
    return chooseHardMove(workBoard, pool, aiPlayer, blockTwoEnds, options);
  }

  return chooseMediumMove(workBoard, pool, aiPlayer, blockTwoEnds);
}
