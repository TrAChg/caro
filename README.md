# Caro

A responsive web-based 15×15 Caro (Gomoku) game built with Vite and TypeScript.

## Features

- **15×15 Board**: Clear X / O pieces, coordinate labels, star points, hover preview, last-move highlight, and winning-line highlight.
- **Game Modes & AI Difficulty**: Local 2-Player and vs. AI (play first as `X` or second as `O`) with selectable **Easy**, **Medium**, and **Hard** (alpha-beta minimax lookahead) AI difficulties.
- **Vietnamese Caro Rule Toggle**: Enable or disable the blocked-both-ends rule (an exact line of 5 whose two immediate ends are both blocked by opponent pieces does not win).
- **Scoreboard & Persistence**: Tracks X wins, O wins, and draws with a reset button; automatically saves settings and scores to `localStorage` with safe fallback.
- **Keyboard Navigation**: Navigate the 15×15 grid with Arrow keys and place stones with `Enter` or `Space`.
- **Controls**: Turn & status indicator, draw detection, undo move, and new game/restart.

## Development

```bash
npm install
npm run dev
```

## Testing & Build

```bash
npm test
npm run build
```
