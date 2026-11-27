const assert = require("node:assert/strict");
require("../app/src/main/assets/www/engine.js");
require("../app/src/main/assets/www/ai.js");
const { Game, BLACK, WHITE, other } = Reversi;
const { chooseMove } = ReversiAI;

function randomSequence(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function referenceFlips(board, square, color) {
  if (board[square]) return [];
  const captured = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const line = [];
      let x = square % 8 + dx;
      let y = Math.floor(square / 8) + dy;
      while (x >= 0 && x < 8 && y >= 0 && y < 8) {
        const index = y * 8 + x;
        if (board[index] === color && line.length) captured.push(...line);
        if (board[index] !== other(color)) break;
        line.push(index);
        x += dx;
        y += dy;
      }
    }
  }
  return captured;
}

function referenceMoves(board, color) {
  return Array.from(board.keys()).filter(square => referenceFlips(board, square, color).length);
}

function snapshot(game) {
  return [Array.from(game.board), game.turn, game.passed, [...game.moves], [...game.counts]];
}

const opening = new Game();
assert.deepEqual(opening.moves, [19, 26, 37, 44], "black opens from the four central pieces");
assert.equal(opening.play(27), null, "occupied cell");
assert.equal(opening.play(0), null, "square that captures nothing");
assert.equal(opening.play(64), null, "out of bounds");
assert.equal(opening.play(19).color, BLACK);
assert.deepEqual(opening.counts, [0, 4, 1]);
assert.equal(opening.turn, WHITE);
assert.deepEqual(snapshotAfterUndo(opening), snapshot(new Game()));

function snapshotAfterUndo(game) {
  game.undo();
  return snapshot(game);
}

let totalMoves = 0;
let passCount = 0;
let unfilledEndings = 0;
let drawCount = 0;
let multiDirection = 0;
let endgame;
for (let seed = 1; seed <= 96; seed++) {
  const random = randomSequence(seed);
  const game = new Game();
  const positions = [];
  while (game.turn) {
    positions.push(snapshot(game));
    assert.deepEqual(game.moves, referenceMoves(game.board, game.turn));
    const color = game.turn;
    const square = game.moves[Math.floor(random() * game.moves.length)];
    const expected = referenceFlips(game.board, square, color);
    const move = game.play(square);
    assert.deepEqual(move.flips, expected);
    const boardCounts = [0, 0, 0];
    for (const value of game.board) if (value) boardCounts[value]++;
    assert.deepEqual(game.counts, boardCounts);
    const nextMoves = referenceMoves(game.board, other(color));
    const currentMoves = referenceMoves(game.board, color);
    assert.deepEqual(game.moves, nextMoves.length ? nextMoves : currentMoves);
    assert.equal(game.turn, nextMoves.length ? other(color) : currentMoves.length ? color : 0);
    assert.equal(game.passed, !nextMoves.length && currentMoves.length ? other(color) : 0);
    if (game.passed) passCount++;
    if (!game.turn && boardCounts[1] + boardCounts[2] < 64) unfilledEndings++;
    if (!game.turn && boardCounts[1] === boardCounts[2]) drawCount++;
    if (new Set(move.flips.map(spot => [Math.sign(spot % 8 - square % 8),
      Math.sign(Math.floor(spot / 8) - Math.floor(square / 8))].join(","))).size > 1) multiDirection++;
    if (!endgame && boardCounts[1] + boardCounts[2] === 58 && game.moves.length >= 2) {
      endgame = game.history.map(entry => entry.square);
    }
    totalMoves++;
  }
  assert.equal(game.play(0), null, "finished board rejects moves");
  for (const position of positions.reverse()) assert.deepEqual(snapshotAfterUndo(game), position);
  assert.equal(game.undo(), null);
}
assert.ok(passCount > 0 && unfilledEndings > 0 && drawCount > 0 && multiDirection > 0);

function terminalScore(game, color) {
  if (!game.turn) return game.counts[color] - game.counts[other(color)];
  const maximize = game.turn === color;
  let score = maximize ? -Infinity : Infinity;
  for (const square of [...game.moves]) {
    game.play(square);
    const result = terminalScore(game, color);
    game.undo();
    score = maximize ? Math.max(score, result) : Math.min(score, result);
  }
  return score;
}

const puzzle = new Game();
for (const square of endgame) puzzle.play(square);
const untouched = snapshot(puzzle);
const side = puzzle.turn;
const best = terminalScore(puzzle, side);
const chosen = chooseMove(puzzle, "extreme", { now: () => 0 });
assert.deepEqual(snapshot(puzzle), untouched, "search must not mutate the position");
puzzle.play(chosen);
assert.equal(terminalScore(puzzle, side), best, "extreme finds the best six-empty-square endgame");
puzzle.undo();
for (const level of ["easy", "hard", "extreme"]) {
  assert.ok(puzzle.moves.includes(chooseMove(puzzle, level)));
  assert.deepEqual(snapshot(puzzle), untouched);
}
let ticks = 0;
assert.ok(puzzle.moves.includes(chooseMove(puzzle, "extreme", { now: () => ticks++ * 1000 })));
assert.deepEqual(snapshot(puzzle), untouched, "deadline must unwind the search");

console.log(`PASS: ${totalMoves} moves, ${passCount} passes, ${unfilledEndings} early endings, ${drawCount} draws, ${multiDirection} multi-direction captures, full undo, and all AI levels.`);
