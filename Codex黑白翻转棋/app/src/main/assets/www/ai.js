(function (root) {
  "use strict";
  const { other, captures, legalMoves, writeMove, revertMove } = root.Reversi;
  const placement = [
     90, -18,  12,  6,  6,  12, -18,  90,
    -18, -32,  -5, -3, -3,  -5, -32, -18,
     12,  -5,   7,  2,  2,   7,  -5,  12,
      6,  -3,   2,  1,  1,   2,  -3,   6,
      6,  -3,   2,  1,  1,   2,  -3,   6,
     12,  -5,   7,  2,  2,   7,  -5,  12,
    -18, -32,  -5, -3, -3,  -5, -32, -18,
     90, -18,  12,  6,  6,  12, -18,  90
  ];
  const cornerAreas = [
    [0, 1, 8, 9], [7, 6, 15, 14], [56, 48, 57, 49], [63, 55, 62, 54]
  ];
  const EXPIRED = Symbol("search deadline");

  function orderMoves(moves, count, first) {
    for (let i = 0; i < count; i++) {
      let best = i;
      for (let j = i + 1; j < count; j++) {
        if (moves[j] === first || (moves[best] !== first && placement[moves[j]] > placement[moves[best]])) {
          best = j;
        }
      }
      const swap = moves[i];
      moves[i] = moves[best];
      moves[best] = swap;
    }
  }

  function evaluate(board, color, empties, moveCount, opponentMoveCount) {
    let position = 0;
    let discs = 0;
    for (let i = 0; i < 64; i++) {
      if (board[i]) {
        const sign = board[i] === color ? 1 : -1;
        discs += sign;
        position += sign * placement[i];
      }
    }
    // Squares next to an occupied corner no longer offer that corner to the opponent.
    for (const [corner, a, b, c] of cornerAreas) {
      if (!board[corner]) continue;
      for (const square of [a, b, c]) {
        if (board[square]) position -= (board[square] === color ? 1 : -1) * placement[square];
      }
    }
    if (!moveCount && !opponentMoveCount) return Math.sign(discs) * 10000 + discs;
    const discWeight = empties > 18 ? -1 : empties > 10 ? 2 : 6;
    return position + (moveCount - opponentMoveCount) * 12 + discs * discWeight;
  }

  function chooseMove(game, level, { random = Math.random, now = () => performance.now() } = {}) {
    if (!game.moves.length) return -1;
    if (game.moves.length === 1 || level === "easy") {
      return game.moves[Math.floor(random() * game.moves.length)];
    }

    const extreme = level === "extreme";
    // AI runs on the worker's own game. Search restores all changes before returning.
    const board = game.board;
    const empties = 64 - game.counts[1] - game.counts[2];
    const maxDepth = extreme ? (empties <= 13 ? empties : 8) : Math.min(empties, 4);
    const deadline = now() + (extreme ? 750 : 200);
    const levels = Array.from({ length: maxDepth + 1 }, () => ({
      moves: new Uint8Array(64), flips: new Uint8Array(64)
    }));
    let visited = 0;

    function search(color, depth, left, alpha, beta) {
      if ((++visited & 127) === 0 && now() >= deadline) throw EXPIRED;
      const opponent = other(color);
      const { moves, flips } = levels[depth];
      const count = legalMoves(board, color, moves);
      if (!count || !depth) {
        const opponentCount = legalMoves(board, opponent);
        if (depth && opponentCount) return -search(opponent, depth, left, -beta, -alpha);
        return evaluate(board, color, left, count, opponentCount);
      }
      orderMoves(moves, count, -1);
      let best = -Infinity;
      for (let i = 0; i < count; i++) {
        const square = moves[i];
        const flipped = captures(board, square, color, flips);
        writeMove(board, square, color, flips, flipped);
        let value;
        try {
          value = -search(opponent, depth - 1, left - 1, -beta, -alpha);
        } finally {
          revertMove(board, square, color, flips, flipped);
        }
        best = Math.max(best, value);
        alpha = Math.max(alpha, best);
        if (alpha >= beta) break;
      }
      return best;
    }

    const color = game.turn;
    const rootMoves = Uint8Array.from(game.moves);
    const flips = levels[maxDepth].flips;
    orderMoves(rootMoves, rootMoves.length, -1);
    let best = rootMoves[0];
    for (let depth = 1; depth <= maxDepth; depth++) {
      orderMoves(rootMoves, rootMoves.length, best);
      let score = -Infinity;
      let candidate = best;
      try {
        for (const square of rootMoves) {
          const flipped = captures(board, square, color, flips);
          writeMove(board, square, color, flips, flipped);
          let value;
          try {
            value = -search(other(color), depth - 1, empties - 1, -Infinity, -score);
          } finally {
            revertMove(board, square, color, flips, flipped);
          }
          if (value > score) {
            score = value;
            candidate = square;
          }
        }
      } catch (error) {
        if (error !== EXPIRED) throw error;
        break;
      }
      best = candidate;
      if (now() >= deadline) break;
    }
    return best;
  }

  root.ReversiAI = { chooseMove };
})(typeof self === "undefined" ? globalThis : self);
