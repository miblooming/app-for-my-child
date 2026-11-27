"use strict";
importScripts("engine.js", "ai.js");

let game;
self.onmessage = ({ data }) => {
  switch (data.type) {
    case "start":
      game = new Reversi.Game();
      for (const square of data.moves) game.play(square);
      break;
    case "play":
      game.play(data.square);
      break;
    case "undo":
      for (let i = 0; i < data.steps; i++) game.undo();
      break;
    case "think":
      self.postMessage({ token: data.token, square: ReversiAI.chooseMove(game, data.level) });
      break;
  }
};
