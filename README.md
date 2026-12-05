# Caro

A responsive web-based 15×15 Caro (Gomoku) game built with Vite and TypeScript.

## Features

- **15×15 Board**: Clear X / O pieces, coordinate labels, star points, hover preview, last-move highlight, and winning-line highlight.
- **Game Modes**: Local 2-Player and vs. AI (with option to play first as `X` or second as `O`).
- **Vietnamese Caro Rule Toggle**: Enable or disable the blocked-both-ends rule (an exact line of 5 whose two immediate open ends are both blocked by opponent pieces does not win).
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
