// The game on Lite's loading screen (components/BlocksGame.tsx): pieces of four squares fall, and a
// full row goes. A small field, so that a wait of some seconds is enough for a row or two.

export const COLS = 8;
export const ROWS = 12;

/** The pieces, each in a square box: rows from the top. */
const SHAPES = [
  ['....', '####', '....', '....'],
  ['##', '##'],
  ['.#.', '###', '...'],
  ['.##', '##.', '...'],
  ['##.', '.##', '...'],
  ['#..', '###', '...'],
  ['..#', '###', '...'],
];

type Spot = readonly [x: number, y: number];

/** The squares of each piece in its box, turned 0 to 3 times to the right. */
const SPOTS: Spot[][][] = SHAPES.map((rows) => {
  const n = rows.length;
  let spots: Spot[] = rows.flatMap((row, y) =>
    [...row].flatMap((c, x): Spot[] => (c === '#' ? [[x, y]] : []))
  );
  return Array.from({ length: 4 }, () => {
    const now = spots;
    spots = spots.map(([x, y]): Spot => [n - 1 - y, x]);
    return now;
  });
});

export interface Piece {
  kind: number;
  turns: number;
  x: number;
  y: number;
}

/** A piece that can't turn where it is tries these places. */
const KICKS: Spot[] = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [-2, 0],
  [2, 0],
];

const FIRST_FALL_MS = 480;
const FASTEST_FALL_MS = 130;
/** It gets faster with every so many rows. */
const ROWS_PER_LEVEL = 5;

export class Blocks {
  /** Row by row from the top: 0 is empty, else the kind of its piece + 1. */
  cells: number[] = new Array<number>(COLS * ROWS).fill(0);
  piece: Piece;
  /** Rows that are full: they go with the next fall(). */
  full: number[] = [];
  rows = 0;
  /** No room for the next piece. */
  over = false;
  private bag: number[] = [];
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.piece = this.next();
  }

  /** How long the piece stays in a row. */
  get fallMs(): number {
    const level = Math.floor(this.rows / ROWS_PER_LEVEL);
    return Math.max(FASTEST_FALL_MS, Math.round(FIRST_FALL_MS * 0.84 ** level));
  }

  /** Where the piece's squares are in `cells`; those above the field are left out. */
  get pieceCells(): number[] {
    return spotsOf(this.piece).flatMap(([x, y]) => (y < 0 ? [] : [y * COLS + x]));
  }

  move(dx: number): boolean {
    return this.put({ ...this.piece, x: this.piece.x + dx });
  }

  turn(): boolean {
    const { x, y, turns } = this.piece;
    return KICKS.some(([dx, dy]) =>
      this.put({ ...this.piece, turns: (turns + 1) % 4, x: x + dx, y: y + dy })
    );
  }

  /** One row down; a piece that can't becomes part of the field, and full rows go. */
  fall(): void {
    if (this.over) return;
    if (this.full.length) {
      this.clear();
    } else if (!this.put({ ...this.piece, y: this.piece.y + 1 })) {
      this.land();
    }
  }

  /** All the way down. */
  drop(): void {
    if (this.over || this.full.length) return;
    while (this.put({ ...this.piece, y: this.piece.y + 1 }));
    this.land();
  }

  private put(piece: Piece): boolean {
    if (this.over || this.full.length || !fits(this.cells, piece)) return false;
    this.piece = piece;
    return true;
  }

  private land(): void {
    this.cells = withPiece(this.cells, this.piece);
    this.full = fullRows(this.cells);
    if (!this.full.length) this.take();
  }

  private clear(): void {
    this.rows += this.full.length;
    this.cells = withoutRows(this.cells, this.full);
    this.full = [];
    this.take();
  }

  private take(): void {
    this.piece = this.next();
    this.over = !fits(this.cells, this.piece);
  }

  /** All seven come before one comes again. */
  private next(): Piece {
    if (!this.bag.length) {
      this.bag = SHAPES.map((_, kind) => kind);
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
    }
    const kind = this.bag.pop()!;
    const n = SHAPES[kind].length;
    return { kind, turns: 0, x: Math.floor((COLS - n) / 2), y: kind === 0 ? -1 : 0 };
  }
}

function spotsOf({ kind, turns, x, y }: Piece): Spot[] {
  return SPOTS[kind][turns].map(([dx, dy]): Spot => [x + dx, y + dy]);
}

function fits(cells: number[], piece: Piece): boolean {
  return spotsOf(piece).every(
    ([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !cells[y * COLS + x])
  );
}

function withPiece(cells: number[], piece: Piece): number[] {
  const after = cells.slice();
  for (const [x, y] of spotsOf(piece)) if (y >= 0) after[y * COLS + x] = piece.kind + 1;
  return after;
}

function fullRows(cells: number[]): number[] {
  return Array.from({ length: ROWS }, (_, y) => y).filter((y) =>
    cells.slice(y * COLS, (y + 1) * COLS).every(Boolean)
  );
}

function withoutRows(cells: number[], rows: number[]): number[] {
  const left = cells.filter((_, i) => !rows.includes(Math.floor(i / COLS)));
  return [...new Array<number>(COLS * rows.length).fill(0), ...left];
}

/** How bad a field is to go on with: high, with holes and uneven. */
function badness(cells: number[]): number {
  let height = 0;
  let holes = 0;
  let steps = 0;
  let before: number | null = null;
  for (let x = 0; x < COLS; x++) {
    let top = 0;
    while (top < ROWS && !cells[top * COLS + x]) top++;
    for (let y = top; y < ROWS; y++) if (!cells[y * COLS + x]) holes++;
    height += ROWS - top;
    if (before != null) steps += Math.abs(before - top);
    before = top;
  }
  return 0.51 * height + 0.36 * holes + 0.18 * steps;
}

/** A good place for the piece, for the game that plays itself until somebody takes over. */
export function goodPlace(cells: number[], piece: Piece): { turns: number; x: number } {
  let best = { turns: 0, x: piece.x };
  let least = Infinity;
  for (let turns = 0; turns < 4; turns++) {
    for (let x = -2; x < COLS; x++) {
      let at: Piece = { ...piece, turns, x };
      if (!fits(cells, at)) continue;
      while (fits(cells, { ...at, y: at.y + 1 })) at = { ...at, y: at.y + 1 };
      const after = withPiece(cells, at);
      const rows = fullRows(after);
      const bad = badness(withoutRows(after, rows)) - 0.76 * rows.length;
      if (bad < least) {
        least = bad;
        best = { turns, x };
      }
    }
  }
  return best;
}

/** One step of the game that plays itself: a turn, a move to the side, or a fall. */
export function playOn(game: Blocks): void {
  if (!game.full.length) {
    const to = goodPlace(game.cells, game.piece);
    if (game.piece.turns !== to.turns && game.turn()) return;
    if (game.piece.x !== to.x && game.move(Math.sign(to.x - game.piece.x))) return;
  }
  game.fall();
}
