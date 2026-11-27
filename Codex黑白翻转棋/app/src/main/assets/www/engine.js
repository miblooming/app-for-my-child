(function (root) {
  "use strict";

  const BLACK = 1;
  const WHITE = 2;
  const SIZE = 8;
  const CELLS = 64;
  const other = color => 3 - color;
  const directions = [-1, 0, 1].flatMap(y =>
    [-1, 0, 1].filter(x => x || y).map(x => [x, y]));
  const rays = Array.from({ length: CELLS }, (_, square) => {
    const x = square % SIZE;
    const y = Math.floor(square / SIZE);
    return directions.map(([dx, dy]) => {
      const line = [];
      for (let u = x + dx, v = y + dy; u >= 0 && u < SIZE && v >= 0 && v < SIZE; u += dx, v += dy) {
        line.push(v * SIZE + u);
      }
      return line;
    }).filter(line => line.length >= 2);
  });

  // With no output buffer, return as soon as the first capturable line is found.
  function captures(board, square, color, output) {
    if (!Number.isInteger(square) || square < 0 || square >= CELLS || board[square]) return 0;
    const opponent = other(color);
    let count = 0;
    for (const line of rays[square]) {
      let length = 0;
      while (board[line[length]] === opponent) length++;
      if (length && board[line[length]] === color) {
        if (!output) return 1;
        for (let i = 0; i < length; i++) output[count++] = line[i];
      }
    }
    return count;
  }

  function legalMoves(board, color, output) {
    let count = 0;
    for (let square = 0; square < CELLS; square++) {
      if (captures(board, square, color, null)) {
        if (output) output[count] = square;
        count++;
      }
    }
    return count;
  }

  function writeMove(board, square, color, flips, count) {
    board[square] = color;
    for (let i = 0; i < count; i++) board[flips[i]] = color;
  }

  function revertMove(board, square, color, flips, count) {
    board[square] = 0;
    for (let i = 0; i < count; i++) board[flips[i]] = other(color);
  }

  class Game {
    constructor() {
      this.board = new Uint8Array(CELLS);
      this.board[28] = this.board[35] = BLACK;
      this.board[27] = this.board[36] = WHITE;
      this.turn = BLACK;
      this.passed = 0;
      this.counts = [0, 2, 2];
      this.history = [];
      this.moves = [];
      this.updateMoves();
    }

    updateMoves() {
      this.moves.length = 0;
      if (this.turn) legalMoves(this.board, this.turn, this.moves);
    }

    play(square) {
      if (!this.turn) return null;
      const flips = [];
      const color = this.turn;
      const count = captures(this.board, square, color, flips);
      if (!count) return null;
      const move = { square, color, flips, passedBefore: this.passed };
      this.history.push(move);
      writeMove(this.board, square, color, flips, count);
      this.counts[color] += count + 1;
      this.counts[other(color)] -= count;
      this.passed = 0;
      this.turn = other(color);
      this.updateMoves();
      if (!this.moves.length) {
        this.turn = color;
        this.updateMoves();
        if (this.moves.length) this.passed = other(color);
        else this.turn = 0;
      }
      return move;
    }

    undo() {
      const move = this.history.pop();
      if (!move) return null;
      const { square, color, flips, passedBefore } = move;
      revertMove(this.board, square, color, flips, flips.length);
      this.counts[color] -= flips.length + 1;
      this.counts[other(color)] += flips.length;
      this.turn = color;
      this.passed = passedBefore;
      this.updateMoves();
      return move;
    }
  }

  root.Reversi = { BLACK, WHITE, CELLS, Game, other, captures, legalMoves, writeMove, revertMove };
})(typeof self === "undefined" ? globalThis : self);
