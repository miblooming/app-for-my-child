(() => {
  "use strict";
  const { BLACK, WHITE, CELLS, Game } = Reversi;
  const $ = id => document.getElementById(id);
  const board = $("board");
  const boardArea = board.closest(".board-area");
  const setup = $("setup");
  const form = setup.querySelector("form");
  const rules = $("rules");
  const soundSettings = $("sound-settings");
  const musicEnabled = $("music-enabled");
  const effectsEnabled = $("effects-enabled");
  const audio = window.ReversiAudio;
  const undoButton = $("undo");
  const levels = { easy: "简单", hard: "困难", extreme: "极难" };
  const names = ["", "黑棋", "白棋"];
  const styles = ["", "black", "white"];
  const marker = { legal: 4, last: 8, playable: 16 };
  const saveKey = "reversi:match:1";
  const soundKey = "reversi:audio";
  const moveKey = index => saveKey + ":" + index;
  const defaultOptions = { mode: "computer", level: "easy", color: BLACK };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  let game;
  let options;
  let worker;
  let workerUnavailable = false;
  let timer;
  let generation = 0;
  let focusSquare = 19;
  let lastSquare = -1;
  let hinted = new Set();
  let moveAnimations = [];
  let passNotice = null;
  let voiceSequence = 0;
  const cells = [];
  const pieces = [];
  const shown = new Uint8Array(CELLS).fill(255);
  const coordinates = Array.from({ length: CELLS }, (_, square) =>
    "ABCDEFGH"[square % 8] + (Math.floor(square / 8) + 1));

  function text(element, next) {
    if (element.textContent !== String(next)) element.textContent = next;
  }

  function createBoard() {
    const fragment = document.createDocumentFragment();
    for (let square = 0; square < CELLS; square++) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = (square % 8 + Math.floor(square / 8)) % 2 ? "cell shaded" : "cell";
      cell.dataset.square = square;
      cell.tabIndex = square === focusSquare ? 0 : -1;
      const piece = document.createElement("span");
      piece.className = "piece";
      piece.setAttribute("aria-hidden", "true");
      cell.append(piece);
      fragment.append(cell);
      cells.push(cell);
      pieces.push(piece);
    }
    board.append(fragment);
  }

  function isComputerTurn() {
    return game.turn && options.mode === "computer" && game.turn !== options.color;
  }

  function canUndo() {
    return options.mode === "local" ? game.history.length > 0 :
      game.history.some(move => move.color === options.color);
  }

  function endResult() {
    const [ , black, white ] = game.counts;
    if (black === white) return { title: "平局", clip: "draw", sweep: false };
    const winner = black > white ? BLACK : WHITE;
    const sweep = Math.min(black, white) === 0;
    return { title: names[winner] + "获胜", clip: styles[winner] + (sweep ? "-sweep" : "-wins"), sweep };
  }

  function renderStatus() {
    text($("black-count"), game.counts[BLACK]);
    text($("white-count"), game.counts[WHITE]);
    const activeBlack = game.turn === BLACK;
    const activeWhite = game.turn === WHITE;
    $("black-card").classList.toggle("active", activeBlack);
    $("white-card").classList.toggle("active", activeWhite);
    const showingPass = game.passed && (passNotice || moveAnimations.length);
    const disc = $("turn-disc");
    disc.hidden = !game.turn;
    disc.className = "disc " + styles[showingPass ? game.passed : game.turn];
    const label = $("turn-label");
    const detail = $("turn-detail");
    label.closest(".turn").classList.toggle("passing", Boolean(showingPass));
    if (!game.turn) {
      const result = endResult();
      text(label, result.title);
      text(detail, result.sweep ? "对局结束 · 大胜全胜" : "对局结束");
    } else if (showingPass) {
      text(label, names[game.passed] + "无棋可下");
      text(detail, "跳过回合 · " + names[game.turn] + "随后继续");
    } else {
      text(label, "轮到" + names[game.turn]);
      const action = isComputerTurn() ? "电脑思考中…" : "点圆点落子";
      text(detail, game.passed ? names[game.passed] + "已跳过 · " + action : action);
    }
    undoButton.disabled = !canUndo();
  }

  function render(changed) {
    const nextHints = new Set(game.moves);
    const hintColor = styles[game.turn];
    if (boardArea.dataset.turn !== hintColor) boardArea.dataset.turn = hintColor;
    const canPlay = !moveAnimations.length && !passNotice && !isComputerTurn();
    for (const square of hinted) changed.add(square);
    for (const square of nextHints) changed.add(square);
    const last = game.history[game.history.length - 1];
    const nextLast = last ? last.square : -1;
    if (lastSquare >= 0) changed.add(lastSquare);
    if (nextLast >= 0) changed.add(nextLast);
    for (const square of changed) {
      const color = game.board[square];
      const legal = nextHints.has(square);
      const playable = legal && canPlay;
      const isLast = nextLast === square;
      const state = color | (legal ? marker.legal : 0) | (isLast ? marker.last : 0) |
        (playable ? marker.playable : 0);
      if (shown[square] === state) continue;
      shown[square] = state;
      const cell = cells[square];
      cell.classList.toggle("black", color === BLACK);
      cell.classList.toggle("white", color === WHITE);
      cell.classList.toggle("legal", legal);
      cell.classList.toggle("last", isLast);
      cell.setAttribute("aria-label", coordinates[square] + " " +
        (color ? names[color] : legal ? "可落子" : "空格") + (isLast ? "，上一手" : ""));
      cell.setAttribute("aria-disabled", String(!playable));
    }
    hinted = nextHints;
    lastSquare = nextLast;
    renderStatus();
  }

  function readMatch() {
    try {
      const saved = JSON.parse(localStorage.getItem(saveKey));
      if (!saved || !["local", "computer"].includes(saved.mode) ||
          !owns(levels, saved.level) || ![BLACK, WHITE].includes(saved.color) ||
          !Number.isInteger(saved.length) || saved.length < 0 || saved.length > 60) return null;
      const restored = new Game();
      for (let i = 0; i < saved.length; i++) {
        const square = localStorage.getItem(moveKey(i));
        if (square === null || !restored.play(Number(square))) return null;
      }
      return { game: restored, options: { mode: saved.mode, level: saved.level, color: saved.color } };
    } catch {
      return null;
    }
  }

  function saveMatch(move) {
    try {
      const length = game.history.length;
      // Commit the head after its new entry. Undo just moves the head back.
      if (move) localStorage.setItem(moveKey(length - 1), String(move.square));
      localStorage.setItem(saveKey, JSON.stringify({ ...options, length }));
    } catch {
      // The current session remains playable if private storage is unavailable.
    }
  }

  function syncAudioSettings() {
    if (audio) audio.configure(musicEnabled.checked, effectsEnabled.checked);
  }

  function restoreAudioSettings() {
    try {
      const stored = JSON.parse(localStorage.getItem(soundKey));
      if (stored) {
        musicEnabled.checked = stored.music !== false;
        effectsEnabled.checked = stored.effects !== false;
      }
    } catch {
      // Sound keeps its default settings when local storage is unavailable.
    }
    syncAudioSettings();
  }

  function changeAudioSettings() {
    syncAudioSettings();
    if (passNotice && !effectsEnabled.checked) passSpoken(passNotice.id);
    try {
      localStorage.setItem(soundKey, JSON.stringify({ music: musicEnabled.checked, effects: effectsEnabled.checked }));
    } catch {
      // The new settings still apply for this session.
    }
  }

  function cancelThinking() {
    generation++;
    clearTimeout(timer);
  }

  function receiveMove(token, square) {
    if (token !== generation || moveAnimations.length || passNotice || !isComputerTurn()) return;
    applyMove(game.moves.includes(square) ? square : game.moves[0]);
  }

  function think() {
    if (passNotice || moveAnimations.length || !isComputerTurn()) return;
    const token = ++generation;
    timer = setTimeout(() => {
      if (worker) worker.postMessage({ type: "think", token, level: options.level });
      else receiveMove(token, ReversiAI.chooseMove(game, options.level));
    }, 210);
  }

  function startWorker() {
    if (worker) worker.terminate();
    worker = null;
    if (options.mode !== "computer" || workerUnavailable) return;
    try {
      worker = new Worker("ai-worker.js");
      const current = worker;
      worker.onmessage = ({ data }) => receiveMove(data.token, data.square);
      worker.onerror = event => {
        if (worker !== current) return;
        event.preventDefault();
        current.terminate();
        worker = null;
        workerUnavailable = true;
        cancelThinking();
        think();
      };
      worker.postMessage({ type: "start", moves: game.history.map(move => move.square) });
    } catch {
      workerUnavailable = true;
      worker = null;
    }
  }

  function showMatch() {
    const local = options.mode === "local";
    text($("match-mode"), local ? "同屏双人" : "人机对战 · " + levels[options.level]);
    text($("black-player"), local ? "玩家 1" : options.color === BLACK ? "你" : "电脑");
    text($("white-player"), local ? "玩家 2" : options.color === WHITE ? "你" : "电脑");
    if (game.passed) beginPass();
    render(new Set(cells.keys()));
    startWorker();
    think();
  }

  function cancelMoveAnimations() {
    for (const animation of moveAnimations) animation.cancel();
    moveAnimations = [];
  }

  function cancelPass() {
    if (!passNotice) return;
    clearTimeout(passNotice.minimum);
    clearTimeout(passNotice.deadline);
    passNotice = null;
  }

  function completePass(notice) {
    if (notice !== passNotice || !notice.waited || !notice.spoken) return;
    cancelPass();
    render(new Set());
    think();
  }

  function passSpoken(id) {
    if (!passNotice || passNotice.id !== id) return;
    passNotice.spoken = true;
    completePass(passNotice);
  }

  function beginPass() {
    const speaks = audio && effectsEnabled.checked;
    const notice = { id: ++voiceSequence, waited: false, spoken: !speaks };
    passNotice = notice;
    notice.minimum = setTimeout(() => {
      notice.waited = true;
      completePass(notice);
    }, 1050);
    if (speaks) {
      // Fail open only if Android cannot report playback completion.
      notice.deadline = setTimeout(() => passSpoken(notice.id), 6500);
      audio.announce(styles[game.passed] + "-pass", notice.id);
    }
  }

  function finishMove(changed) {
    if (game.passed) beginPass();
    render(changed);
    if (!game.turn && audio && effectsEnabled.checked) audio.announce(endResult().clip, 0);
    think();
  }

  function applyMove(square) {
    if (moveAnimations.length || passNotice) return;
    const move = game.play(square);
    if (!move) return;
    if (worker) worker.postMessage({ type: "play", square });
    saveMatch(move);
    const changed = new Set([square, ...move.flips]);
    if (audio && effectsEnabled.checked) audio.playMove();
    if (motion.matches || typeof pieces[square].animate !== "function") {
      finishMove(changed);
      return;
    }

    moveAnimations = [pieces[square].animate([
      { transform: "translateY(-33%) scale(1.24)", opacity: .14 },
      { transform: "translateY(0) scale(.93)", opacity: 1, offset: .72 },
      { transform: "translateY(0) scale(1)", opacity: 1 }
    ], { duration: 280, easing: "ease-out" })];
    for (const flipped of move.flips) {
      moveAnimations.push(pieces[flipped].animate([
        { transform: "scaleX(.12)" }, { transform: "scaleX(1)" }
      ], { delay: 68, duration: 190, easing: "ease-out", fill: "backwards" }));
    }
    const activeMove = moveAnimations;
    render(changed);
    Promise.all(activeMove.map(animation => animation.finished.catch(() => {}))).then(() => {
      if (moveAnimations !== activeMove) return;
      moveAnimations = [];
      finishMove(new Set());
    });
  }

  function undo() {
    if (!canUndo()) return;
    cancelThinking();
    cancelMoveAnimations();
    cancelPass();
    if (audio) audio.stopAnnouncement();
    const changed = new Set();
    let steps = 0;
    let move;
    do {
      move = game.undo();
      changed.add(move.square);
      for (const square of move.flips) changed.add(square);
      steps++;
    } while (options.mode === "computer" && move.color !== options.color);
    if (worker) worker.postMessage({ type: "undo", steps });
    saveMatch();
    render(changed);
  }

  function setFocusSquare(square) {
    cells[focusSquare].tabIndex = -1;
    focusSquare = square;
    cells[square].tabIndex = 0;
  }

  function updateSetup() {
    $("computer-options").hidden = form.elements.mode.value === "local";
  }

  createBoard();
  board.addEventListener("click", event => {
    const cell = event.target.closest(".cell");
    if (!cell || !game.turn || moveAnimations.length || passNotice || isComputerTurn()) return;
    const square = Number(cell.dataset.square);
    if (game.moves.includes(square)) applyMove(square);
    else text($("turn-detail"), "请在有圆点的空格落子");
  });
  board.addEventListener("focusin", event => {
    if (event.target.classList.contains("cell")) setFocusSquare(Number(event.target.dataset.square));
  });
  board.addEventListener("keydown", event => {
    const square = focusSquare;
    const offsets = { ArrowLeft: square % 8 ? -1 : 0, ArrowRight: square % 8 < 7 ? 1 : 0,
      ArrowUp: square >= 8 ? -8 : 0, ArrowDown: square < 56 ? 8 : 0 };
    if (!owns(offsets, event.key)) return;
    event.preventDefault();
    cells[square + offsets[event.key]].focus();
  });
  undoButton.addEventListener("click", undo);
  $("help").addEventListener("click", () => rules.showModal());
  $("sound").addEventListener("click", () => soundSettings.showModal());
  musicEnabled.addEventListener("change", changeAudioSettings);
  effectsEnabled.addEventListener("change", changeAudioSettings);
  $("new-game").addEventListener("click", () => {
    form.elements.mode.value = options.mode;
    form.elements.level.value = options.level;
    form.elements.color.value = String(options.color);
    $("reset-note").hidden = !game.turn || !game.history.length;
    updateSetup();
    setup.showModal();
  });
  form.addEventListener("change", updateSetup);
  form.addEventListener("submit", event => {
    if (!event.submitter || event.submitter.value !== "start") return;
    event.preventDefault();
    setup.close();
    cancelThinking();
    cancelMoveAnimations();
    cancelPass();
    options = { mode: form.elements.mode.value, level: form.elements.level.value,
      color: Number(form.elements.color.value) };
    game = new Game();
    saveMatch();
    showMatch();
    if (audio && effectsEnabled.checked) audio.announce("start", 0);
  });
  window.handleAndroidBack = () => {
    const dialog = document.querySelector("dialog[open]");
    if (!dialog) return false;
    dialog.close();
    return true;
  };
  window.reversiAnnouncementFinished = passSpoken;
  const saved = readMatch();
  game = saved ? saved.game : new Game();
  options = saved ? saved.options : defaultOptions;
  restoreAudioSettings();
  showMatch();
  if (!saved) {
    saveMatch();
    if (audio && effectsEnabled.checked) audio.announce("start", 0);
  }
})();
