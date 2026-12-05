export type Player = 'X' | 'O';
export type CellValue = Player | null;
export type Board = CellValue[][];
export type GameMode = 'pvp' | 'ai';
export type AiDifficulty = 'easy' | 'medium' | 'hard';
export type GameStatus = 'playing' | 'won' | 'draw';

export interface Scoreboard {
  xWins: number;
  oWins: number;
  draws: number;
}

export interface Coord {
  row: number;
  col: number;
}

export interface Move extends Coord {
  player: Player;
}

export interface WinResult {
  winner: Player;
  line: Coord[];
}

export interface GameConfig {
  mode: GameMode;
  blockTwoEnds: boolean;
  humanPlayer: Player;
  aiDifficulty: AiDifficulty;
}

export interface GameState extends GameConfig {
  board: Board;
  currentPlayer: Player;
  status: GameStatus;
  winner: Player | null;
  winningLine: Coord[];
  history: Move[];
}
