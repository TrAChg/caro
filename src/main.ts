import './styles.css';
import { chooseAiMove } from './game/ai';
import {
  BOARD_SIZE,
  applyMove,
  canUndo,
  createGameState,
  getLastMove,
  getOpponent,
  isAiTurn,
  resetGame,
  undoMove,
} from './game/engine';
import {
  DEFAULT_SCOREBOARD,
  loadScoreboard,
  loadSettings,
  recordGameOutcome,
  saveScoreboard,
  saveSettings,
} from './game/storage';
import type { AiDifficulty, Coord, GameMode, GameState, Player, Scoreboard } from './game/types';

const COL_LABELS = Array.from({ length: BOARD_SIZE }, (_, i) => String.fromCharCode(65 + i));
const STAR_POINTS = new Set(['3,3', '3,11', '7,7', '11,3', '11,11']);
const INITIAL_FOCUS: Coord = { row: Math.floor(BOARD_SIZE / 2), col: Math.floor(BOARD_SIZE / 2) };

const X_SVG = `
  <svg class="piece piece-x" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 5L19 19M19 5L5 19" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" />
  </svg>
`;

const O_SVG = `
  <svg class="piece piece-o" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="3.2" />
  </svg>
`;

class CaroApp {
  private root: HTMLElement;
  private state: GameState;
  private scoreboard: Scoreboard;
  private gameScored = false;
  private focusedCell: Coord = { ...INITIAL_FOCUS };
  private aiTimer: number | null = null;
  private aiThinking = false;

  private cells: HTMLButtonElement[][] = [];
  private boardGrid!: HTMLDivElement;
  private statusBanner!: HTMLDivElement;
  private statusBadge!: HTMLSpanElement;
  private statusText!: HTMLSpanElement;
  private moveCounter!: HTMLSpanElement;
  private scoreXValue!: HTMLSpanElement;
  private scoreDrawsValue!: HTMLSpanElement;
  private scoreOValue!: HTMLSpanElement;
  private resetScoresBtn!: HTMLButtonElement;
  private modePvpBtn!: HTMLButtonElement;
  private modeAiBtn!: HTMLButtonElement;
  private sideGroup!: HTMLDivElement;
  private sideXBtn!: HTMLButtonElement;
  private sideOBtn!: HTMLButtonElement;
  private difficultyGroup!: HTMLDivElement;
  private difficultyBtns: Record<AiDifficulty, HTMLButtonElement> = {} as Record<
    AiDifficulty,
    HTMLButtonElement
  >;
  private ruleToggle!: HTMLInputElement;
  private undoBtn!: HTMLButtonElement;
  private newGameBtn!: HTMLButtonElement;

  constructor(root: HTMLElement) {
    this.root = root;
    const savedSettings = loadSettings();
    this.scoreboard = loadScoreboard();
    this.state = createGameState(savedSettings);

    this.buildDom();
    this.bindEvents();
    this.render();
    this.scheduleAiIfNeeded();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="app-shell">
        <header class="header">
          <div class="header-title-group">
            <h1 class="title">Caro</h1>
            <p class="subtitle">15×15 Gomoku · Local 2-Player &amp; vs. AI</p>
          </div>
        </header>

        <main class="workspace">
          <section class="board-card" aria-label="Caro game board">
            <div class="board-frame">
              <div class="coord-corner" aria-hidden="true"></div>
              <div class="coord-top" aria-hidden="true">
                ${COL_LABELS.map((label) => `<span>${label}</span>`).join('')}
              </div>
              <div class="coord-left" aria-hidden="true">
                ${Array.from({ length: BOARD_SIZE }, (_, i) => `<span>${i + 1}</span>`).join('')}
              </div>
              <div class="board-grid" role="grid" aria-label="15 by 15 Caro board"></div>
            </div>
            <p class="keyboard-hint">Tip: Use arrow keys to move across the board and Enter or Space to place a stone.</p>
          </section>

          <aside class="panel" aria-label="Game controls">
            <div class="status-banner" data-state="turn-X" role="status" aria-live="polite">
              <div class="status-main">
                <span class="status-badge is-x">X</span>
                <span class="status-text">X's Turn</span>
              </div>
              <span class="move-counter">Move 0</span>
            </div>

            <div class="control-group scoreboard-group">
              <div class="scoreboard-header">
                <span class="control-label">Scoreboard</span>
                <button type="button" class="text-btn" data-action="reset-scores">Reset Scores</button>
              </div>
              <div class="scoreboard-grid" aria-label="Session scoreboard">
                <div class="score-tile is-x">
                  <span class="score-label">X Wins</span>
                  <span class="score-value" data-score="x">0</span>
                </div>
                <div class="score-tile is-draw">
                  <span class="score-label">Draws</span>
                  <span class="score-value" data-score="draws">0</span>
                </div>
                <div class="score-tile is-o">
                  <span class="score-label">O Wins</span>
                  <span class="score-value" data-score="o">0</span>
                </div>
              </div>
            </div>

            <div class="control-group">
              <span class="control-label">Game Mode</span>
              <div class="segmented" role="group" aria-label="Game mode">
                <button type="button" class="segmented-btn" data-mode="pvp">Local 2-Player</button>
                <button type="button" class="segmented-btn is-active" data-mode="ai">vs. AI</button>
              </div>
            </div>

            <div class="control-group" data-role="side-group">
              <span class="control-label">Your Piece</span>
              <div class="segmented" role="group" aria-label="Player piece">
                <button type="button" class="segmented-btn is-active" data-side="X">Play X (1st)</button>
                <button type="button" class="segmented-btn" data-side="O">Play O (2nd)</button>
              </div>
            </div>

            <div class="control-group" data-role="difficulty-group">
              <span class="control-label">AI Difficulty</span>
              <div class="segmented segmented-3" role="group" aria-label="AI difficulty">
                <button type="button" class="segmented-btn" data-difficulty="easy">Easy</button>
                <button type="button" class="segmented-btn is-active" data-difficulty="medium">Medium</button>
                <button type="button" class="segmented-btn" data-difficulty="hard">Hard</button>
              </div>
            </div>

            <div class="control-group">
              <span class="control-label">Rules</span>
              <label class="toggle-card">
                <span class="toggle-text">
                  <span class="toggle-title">Blocked-both-ends rule</span>
                  <span class="toggle-desc">
                    Vietnamese Caro: an exact line of 5 blocked on both ends by opponent pieces does not win.
                  </span>
                </span>
                <input type="checkbox" class="toggle-input" data-role="rule-toggle" checked />
              </label>
            </div>

            <div class="actions">
              <button type="button" class="btn" data-action="undo">Undo</button>
              <button type="button" class="btn btn-primary" data-action="new-game">New Game</button>
            </div>
          </aside>
        </main>
      </div>
    `;

    this.boardGrid = this.root.querySelector('.board-grid') as HTMLDivElement;
    this.statusBanner = this.root.querySelector('.status-banner') as HTMLDivElement;
    this.statusBadge = this.root.querySelector('.status-badge') as HTMLSpanElement;
    this.statusText = this.root.querySelector('.status-text') as HTMLSpanElement;
    this.moveCounter = this.root.querySelector('.move-counter') as HTMLSpanElement;
    this.scoreXValue = this.root.querySelector('[data-score="x"]') as HTMLSpanElement;
    this.scoreDrawsValue = this.root.querySelector('[data-score="draws"]') as HTMLSpanElement;
    this.scoreOValue = this.root.querySelector('[data-score="o"]') as HTMLSpanElement;
    this.resetScoresBtn = this.root.querySelector('[data-action="reset-scores"]') as HTMLButtonElement;
    this.modePvpBtn = this.root.querySelector('[data-mode="pvp"]') as HTMLButtonElement;
    this.modeAiBtn = this.root.querySelector('[data-mode="ai"]') as HTMLButtonElement;
    this.sideGroup = this.root.querySelector('[data-role="side-group"]') as HTMLDivElement;
    this.sideXBtn = this.root.querySelector('[data-side="X"]') as HTMLButtonElement;
    this.sideOBtn = this.root.querySelector('[data-side="O"]') as HTMLButtonElement;
    this.difficultyGroup = this.root.querySelector('[data-role="difficulty-group"]') as HTMLDivElement;
    this.difficultyBtns = {
      easy: this.root.querySelector('[data-difficulty="easy"]') as HTMLButtonElement,
      medium: this.root.querySelector('[data-difficulty="medium"]') as HTMLButtonElement,
      hard: this.root.querySelector('[data-difficulty="hard"]') as HTMLButtonElement,
    };
    this.ruleToggle = this.root.querySelector('[data-role="rule-toggle"]') as HTMLInputElement;
    this.undoBtn = this.root.querySelector('[data-action="undo"]') as HTMLButtonElement;
    this.newGameBtn = this.root.querySelector('[data-action="new-game"]') as HTMLButtonElement;

    const fragment = document.createDocumentFragment();
    this.cells = [];

    for (let r = 0; r < BOARD_SIZE; r++) {
      const rowButtons: HTMLButtonElement[] = [];
      for (let c = 0; c < BOARD_SIZE; c++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cell';
        if (STAR_POINTS.has(`${r},${c}`)) {
          btn.classList.add('is-star');
        }
        btn.dataset.row = String(r);
        btn.dataset.col = String(c);
        btn.setAttribute('role', 'gridcell');
        btn.tabIndex = r === this.focusedCell.row && c === this.focusedCell.col ? 0 : -1;
        fragment.appendChild(btn);
        rowButtons.push(btn);
      }
      this.cells.push(rowButtons);
    }

    this.boardGrid.appendChild(fragment);
  }

  private bindEvents(): void {
    this.boardGrid.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest('.cell') as HTMLButtonElement | null;
      if (!target) {
        return;
      }
      const row = Number(target.dataset.row);
      const col = Number(target.dataset.col);
      this.setFocusedCell(row, col, false);
      this.handleCellClick(row, col);
    });

    this.boardGrid.addEventListener('keydown', (event) => {
      const target = (event.target as HTMLElement).closest('.cell') as HTMLButtonElement | null;
      const row = target ? Number(target.dataset.row) : this.focusedCell.row;
      const col = target ? Number(target.dataset.col) : this.focusedCell.col;

      switch (event.key) {
        case 'ArrowUp':
          event.preventDefault();
          this.setFocusedCell(Math.max(0, row - 1), col, true);
          break;
        case 'ArrowDown':
          event.preventDefault();
          this.setFocusedCell(Math.min(BOARD_SIZE - 1, row + 1), col, true);
          break;
        case 'ArrowLeft':
          event.preventDefault();
          this.setFocusedCell(row, Math.max(0, col - 1), true);
          break;
        case 'ArrowRight':
          event.preventDefault();
          this.setFocusedCell(row, Math.min(BOARD_SIZE - 1, col + 1), true);
          break;
        case 'Enter':
        case ' ':
          event.preventDefault();
          this.setFocusedCell(row, col, false);
          this.handleCellClick(row, col);
          break;
        default:
          break;
      }
    });

    this.modePvpBtn.addEventListener('click', () => this.handleModeChange('pvp'));
    this.modeAiBtn.addEventListener('click', () => this.handleModeChange('ai'));
    this.sideXBtn.addEventListener('click', () => this.handleSideChange('X'));
    this.sideOBtn.addEventListener('click', () => this.handleSideChange('O'));
    this.difficultyBtns.easy.addEventListener('click', () => this.handleDifficultyChange('easy'));
    this.difficultyBtns.medium.addEventListener('click', () => this.handleDifficultyChange('medium'));
    this.difficultyBtns.hard.addEventListener('click', () => this.handleDifficultyChange('hard'));

    this.ruleToggle.addEventListener('change', () => {
      this.state = {
        ...this.state,
        blockTwoEnds: this.ruleToggle.checked,
      };
      this.persistSettings();
      this.render();
    });

    this.resetScoresBtn.addEventListener('click', () => this.handleResetScores());
    this.undoBtn.addEventListener('click', () => this.handleUndo());
    this.newGameBtn.addEventListener('click', () => this.handleNewGame());
  }

  private setFocusedCell(row: number, col: number, moveFocus: boolean): void {
    const prev = this.cells[this.focusedCell.row]?.[this.focusedCell.col];
    if (prev) {
      prev.tabIndex = -1;
    }

    this.focusedCell = { row, col };
    const next = this.cells[row]?.[col];
    if (next) {
      next.tabIndex = 0;
      if (moveFocus) {
        next.focus();
      }
    }
  }

  private persistSettings(): void {
    saveSettings({
      mode: this.state.mode,
      humanPlayer: this.state.humanPlayer,
      aiDifficulty: this.state.aiDifficulty,
      blockTwoEnds: this.state.blockTwoEnds,
    });
  }

  private commitMoveTransition(prevState: GameState, nextState: GameState): void {
    this.state = nextState;
    const outcome = recordGameOutcome(this.scoreboard, prevState, nextState, this.gameScored);
    if (outcome.scoreboard !== this.scoreboard) {
      this.scoreboard = outcome.scoreboard;
      saveScoreboard(this.scoreboard);
    }
    this.gameScored = outcome.scored;
  }

  private cancelPendingAi(): void {
    if (this.aiTimer !== null) {
      window.clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    this.aiThinking = false;
  }

  private handleCellClick(row: number, col: number): void {
    if (this.aiThinking || this.state.status !== 'playing' || isAiTurn(this.state)) {
      return;
    }

    const prevState = this.state;
    const next = applyMove(prevState, row, col);
    if (next === prevState) {
      return;
    }

    this.commitMoveTransition(prevState, next);
    this.render();
    this.scheduleAiIfNeeded();
  }

  private handleModeChange(mode: GameMode): void {
    if (this.state.mode === mode) {
      return;
    }
    this.cancelPendingAi();
    this.gameScored = false;
    this.state = resetGame(this.state, { mode });
    this.persistSettings();
    this.render();
    this.scheduleAiIfNeeded();
  }

  private handleSideChange(humanPlayer: Player): void {
    if (this.state.humanPlayer === humanPlayer) {
      return;
    }
    this.cancelPendingAi();
    this.gameScored = false;
    this.state = resetGame(this.state, { humanPlayer });
    this.persistSettings();
    this.render();
    this.scheduleAiIfNeeded();
  }

  private handleDifficultyChange(aiDifficulty: AiDifficulty): void {
    if (this.state.aiDifficulty === aiDifficulty) {
      return;
    }
    this.state = {
      ...this.state,
      aiDifficulty,
    };
    this.persistSettings();
    this.render();
  }

  private handleResetScores(): void {
    this.scoreboard = { ...DEFAULT_SCOREBOARD };
    saveScoreboard(this.scoreboard);
    this.render();
  }

  private handleUndo(): void {
    const wasThinking = this.aiThinking;
    this.cancelPendingAi();

    if (wasThinking && this.state.history.length > 0) {
      // AI was about to respond to the human's last move; undo that human move
      this.state = undoMove(this.state, 1);
    } else {
      this.state = undoMove(this.state);
    }

    this.render();
    this.scheduleAiIfNeeded();
  }

  private handleNewGame(): void {
    this.cancelPendingAi();
    this.gameScored = false;
    this.state = resetGame(this.state);
    this.render();
    this.scheduleAiIfNeeded();
  }

  private scheduleAiIfNeeded(): void {
    if (!isAiTurn(this.state)) {
      return;
    }

    this.cancelPendingAi();
    this.aiThinking = true;
    this.render();

    const aiPlayer = getOpponent(this.state.humanPlayer);

    this.aiTimer = window.setTimeout(() => {
      this.aiTimer = null;
      const move = chooseAiMove(
        this.state.board,
        aiPlayer,
        this.state.blockTwoEnds,
        this.state.aiDifficulty,
      );
      this.aiThinking = false;

      if (move && isAiTurn(this.state)) {
        const prevState = this.state;
        const nextState = applyMove(prevState, move.row, move.col);
        this.commitMoveTransition(prevState, nextState);
      }

      this.render();
    }, 180);
  }

  private render(): void {
    const lastMove = getLastMove(this.state);
    const winningSet = new Set(this.state.winningLine.map((c) => `${c.row},${c.col}`));
    const canInteract =
      this.state.status === 'playing' && !this.aiThinking && !isAiTurn(this.state);

    this.boardGrid.dataset.turn = this.state.currentPlayer;

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = this.cells[r][c];
        const value = this.state.board[r][c];
        const isLast = lastMove !== null && lastMove.row === r && lastMove.col === c;
        const isWinning = winningSet.has(`${r},${c}`);
        const isPlayable = canInteract && value === null;

        cell.classList.toggle('has-piece', value !== null);
        cell.classList.toggle('is-last-move', isLast && !isWinning);
        cell.classList.toggle('is-winning', isWinning);
        cell.classList.toggle('is-playable', isPlayable);
        cell.setAttribute('aria-disabled', String(!isPlayable));

        const prevPiece = cell.dataset.piece ?? '';
        const nextPiece = value ?? '';
        if (prevPiece !== nextPiece) {
          cell.dataset.piece = nextPiece;
          cell.innerHTML = value === 'X' ? X_SVG : value === 'O' ? O_SVG : '';
        }

        const labelPiece = value ? value : 'empty';
        cell.setAttribute('aria-label', `Row ${r + 1}, Column ${COL_LABELS[c]}, ${labelPiece}`);
      }
    }

    // Status banner
    if (this.state.status === 'won' && this.state.winner) {
      const winner = this.state.winner;
      this.statusBanner.dataset.state = 'won';
      this.statusBadge.textContent = winner;
      this.statusBadge.className = `status-badge ${winner === 'X' ? 'is-x' : 'is-o'}`;

      if (this.state.mode === 'ai') {
        this.statusText.textContent =
          winner === this.state.humanPlayer ? `You Win! (${winner})` : `AI Wins! (${winner})`;
      } else {
        this.statusText.textContent = `Player ${winner} Wins!`;
      }
    } else if (this.state.status === 'draw') {
      this.statusBanner.dataset.state = 'draw';
      this.statusBadge.textContent = '=';
      this.statusBadge.className = 'status-badge';
      this.statusText.textContent = "It's a Draw!";
    } else {
      const turn = this.state.currentPlayer;
      this.statusBanner.dataset.state = `turn-${turn}`;
      this.statusBadge.textContent = turn;
      this.statusBadge.className = `status-badge ${turn === 'X' ? 'is-x' : 'is-o'}`;

      if (this.aiThinking) {
        this.statusText.textContent = `AI (${turn}) is thinking…`;
      } else if (this.state.mode === 'ai') {
        this.statusText.textContent = `Your Turn (${turn})`;
      } else {
        this.statusText.textContent = `Player ${turn}'s Turn`;
      }
    }

    this.moveCounter.textContent = `Moves: ${this.state.history.length}`;

    // Scoreboard
    this.scoreXValue.textContent = String(this.scoreboard.xWins);
    this.scoreDrawsValue.textContent = String(this.scoreboard.draws);
    this.scoreOValue.textContent = String(this.scoreboard.oWins);
    const hasScores =
      this.scoreboard.xWins > 0 || this.scoreboard.oWins > 0 || this.scoreboard.draws > 0;
    this.resetScoresBtn.disabled = !hasScores;

    // Controls
    this.modePvpBtn.classList.toggle('is-active', this.state.mode === 'pvp');
    this.modeAiBtn.classList.toggle('is-active', this.state.mode === 'ai');
    this.sideGroup.classList.toggle('hidden', this.state.mode !== 'ai');
    this.difficultyGroup.classList.toggle('hidden', this.state.mode !== 'ai');
    this.sideXBtn.classList.toggle('is-active', this.state.humanPlayer === 'X');
    this.sideOBtn.classList.toggle('is-active', this.state.humanPlayer === 'O');
    this.difficultyBtns.easy.classList.toggle('is-active', this.state.aiDifficulty === 'easy');
    this.difficultyBtns.medium.classList.toggle('is-active', this.state.aiDifficulty === 'medium');
    this.difficultyBtns.hard.classList.toggle('is-active', this.state.aiDifficulty === 'hard');
    this.ruleToggle.checked = this.state.blockTwoEnds;

    const undoAvailable = this.aiThinking
      ? this.state.history.length > 0
      : canUndo(this.state);
    this.undoBtn.disabled = !undoAvailable;
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new CaroApp(appRoot);
}
