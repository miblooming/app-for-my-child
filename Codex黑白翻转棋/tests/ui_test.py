"""Exercise the signed APK's actual web assets in Chromium at phone sizes."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import monotonic
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

BUILD = Path(__file__).resolve().parents[1] / 'build'


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def verify(page, url):
    errors = []
    workers = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('worker', lambda worker: workers.append(worker))
    page.add_init_script('''window.audioEvents = [];
      window.ReversiAudio = {
        configure: (music, effects) => audioEvents.push(["configure", music, effects]),
        playMove: () => audioEvents.push(["move"]),
        announce: (clip, token) => {
          audioEvents.push(["announce", clip]);
          window.lastAudioToken = token;
        },
        stopAnnouncement: () => audioEvents.push(["stop"])
      };''')
    page.goto(url)
    cell = lambda index: page.locator(f'[data-square="{index}"]')

    def scores(black, white):
        expect(page.locator('#black-count')).to_have_text(str(black))
        expect(page.locator('#white-count')).to_have_text(str(white))

    def turn(text):
        expect(page.locator('#turn-label')).to_have_text(text)

    def hint(color, rgb):
        expect(page.locator('.board-area')).to_have_attribute('data-turn', color)
        expect(page.locator('#board .legal .piece').first).to_have_css('background-color', rgb)

    def setup(mode, level=None, color=None):
        page.locator('#new-game').tap()
        page.locator(f'input[name="mode"][value="{mode}"] + span').tap()
        if level:
            page.locator(f'input[name="level"][value="{level}"] + span').tap()
        if color:
            page.locator(f'input[name="color"][value="{color}"] + span').tap()
        page.get_by_role('button', name='开始对局').tap()

    def load_moves(moves, mode='local', color=1):
        page.evaluate('''({ moves, mode, color }) => {
          const key = "reversi:match:1";
          moves.forEach((square, index) => localStorage.setItem(key + ":" + index, square));
          localStorage.setItem(key, JSON.stringify({ mode, color, level: "easy", length: moves.length }));
        }''', {'moves': moves, 'mode': mode, 'color': color})
        page.reload()

    scores(2, 2)
    turn('轮到黑棋')
    hint('black', 'rgb(24, 31, 28)')
    expect(page.locator('#board .legal')).to_have_count(4)
    expect(page.locator('#undo')).to_be_disabled()
    assert page.evaluate('audioEvents') == [['configure', True, True], ['announce', 'start']]
    page.screenshot(path=BUILD / 'portrait.png', animations='disabled')
    page.locator('#help').tap()
    expect(page.locator('#rules')).to_be_visible()
    assert page.evaluate('window.handleAndroidBack()')
    expect(page.locator('#rules')).to_be_hidden()

    setup('local')
    expect(page.locator('#match-mode')).to_have_text('同屏双人')
    page.evaluate('''window.changes = new Set();
      new MutationObserver(records => records.forEach(({ target }) =>
        window.changes.add(Number(target.dataset.square))))
      .observe(document.getElementById("board"), { attributes: true, subtree: true });''')
    cell(19).tap()
    scores(4, 1)
    turn('轮到白棋')
    hint('white', 'rgb(255, 253, 245)')
    assert page.evaluate('audioEvents.slice(-2)') == [['announce', 'start'], ['move']]
    page.screenshot(path=BUILD / 'white-hints.png', animations='disabled')
    expect(cell(19)).to_have_class('cell shaded black last')
    affected = page.evaluate('[...window.changes]')
    assert 19 in affected and 27 in affected and len(affected) <= 10, affected
    cell(18).tap()
    scores(3, 3)
    turn('轮到黑棋')
    page.reload()
    scores(3, 3)
    assert page.evaluate('audioEvents') == [['configure', True, True]]
    page.locator('#undo').tap()
    scores(4, 1)
    turn('轮到白棋')
    page.locator('#undo').tap()
    scores(2, 2)
    turn('轮到黑棋')
    page.reload()
    expect(page.locator('#undo')).to_be_disabled()

    for level, name in [('easy', '简单'), ('hard', '困难'), ('extreme', '极难')]:
        setup('computer', level, 1)
        expect(page.locator('#match-mode')).to_have_text('人机对战 · ' + name)
        cell(19).tap()
        expect(page.locator('#turn-detail')).to_have_text('电脑思考中…')
        turn('轮到黑棋')
        assert page.locator('#board .black, #board .white').count() == 6
        assert workers[-1].url.endswith('/ai-worker.js')
        assert workers[-1].evaluate('game.history.length') == 2
        page.locator('#undo').tap()
        scores(2, 2)
        turn('轮到黑棋')

    worker = workers[-1]
    worker.evaluate('''() => {
      const send = self.postMessage.bind(self);
      self.postMessage = data => {
        self.resultQueued = true;
        setTimeout(() => send(data), 1000);
      };
    }''')
    cell(19).tap()
    deadline = monotonic() + 3
    while not worker.evaluate('Boolean(self.resultQueued)'):
        assert monotonic() < deadline, 'worker did not produce a move'
        page.wait_for_timeout(35)
    page.locator('#undo').tap()
    page.wait_for_timeout(1100)
    scores(2, 2)
    turn('轮到黑棋')
    expect(page.locator('#undo')).to_be_disabled()

    setup('computer', 'hard', 2)
    turn('轮到白棋')
    scores(4, 1)
    expect(page.locator('#undo')).to_be_disabled()
    page.locator('#board .legal').first.tap()
    turn('轮到白棋')
    page.locator('#undo').tap()
    turn('轮到白棋')
    scores(4, 1)
    expect(page.locator('#undo')).to_be_disabled()

    setup('local')
    passes = 0
    for _ in range(60):
        if page.locator('#turn-detail').inner_text() == '对局结束':
            break
        page.locator('#board .legal').first.evaluate('(cell) => cell.click()')
        if page.locator('.turn.passing').count():
            passes += 1
            page.evaluate('reversiAnnouncementFinished(lastAudioToken)')
            expect(page.locator('.turn.passing')).to_have_count(0)
    expect(page.locator('#turn-detail')).to_have_text('对局结束')
    assert passes > 0
    assert page.locator('#turn-label').inner_text() in ('黑棋获胜', '白棋获胜', '平局')
    assert page.evaluate('audioEvents.at(-1)') == ['announce', 'white-wins']
    page.locator('#undo').tap()
    expect(page.locator('#board .legal').first).to_be_visible()

    # White's move at H6 leaves black with no move, even though much of the board is empty.
    pass_moves = [37, 45, 19, 38, 39, 31, 53, 47]
    load_moves(pass_moves[:-1])
    cell(47).tap()
    turn('黑棋无棋可下')
    expect(page.locator('#turn-disc')).to_have_class('disc black')
    expect(page.locator('#turn-detail')).to_have_text('跳过回合 · 白棋随后继续')
    assert page.evaluate('audioEvents.slice(-2)') == [['move'], ['announce', 'black-pass']]
    page.wait_for_timeout(1150)
    expect(cell(34)).to_be_disabled()
    cell(34).evaluate('(cell) => cell.click()')
    scores(8, 4)
    page.screenshot(path=BUILD / 'pass-notice.png', animations='disabled')
    page.evaluate('reversiAnnouncementFinished(lastAudioToken)')
    expect(cell(34)).to_be_enabled()
    turn('轮到白棋')

    load_moves(pass_moves, mode='computer')
    turn('黑棋无棋可下')
    assert page.evaluate('audioEvents.at(-1)') == ['announce', 'black-pass']
    page.wait_for_timeout(1400)
    scores(8, 4)
    assert page.evaluate('audioEvents.filter(event => event[0] === "move").length') == 0
    page.evaluate('reversiAnnouncementFinished(lastAudioToken)')
    page.wait_for_function('() => audioEvents.some(event => event[0] === "move")')
    assert page.locator('#board .black, #board .white').count() == 13

    load_moves([37, 43, 50, 51, 34, 29, 59, 33, 25, 45, 41, 57, 49, 17, 48])
    turn('白棋无棋可下')
    expect(page.locator('#turn-disc')).to_have_class('disc white')
    expect(page.locator('#turn-detail')).to_have_text('跳过回合 · 黑棋随后继续')
    assert page.evaluate('audioEvents.at(-1)') == ['announce', 'white-pass']
    page.evaluate('reversiAnnouncementFinished(lastAudioToken)')
    expect(page.locator('.cell.legal').first).to_be_enabled()
    turn('轮到黑棋')

    # This legal opening sequence lets black take the last white discs on its next move.
    load_moves([26, 34, 45, 19, 10, 17, 33, 25])
    cell(24).tap()
    scores(13, 0)
    turn('黑棋获胜')
    expect(page.locator('#turn-detail')).to_have_text('对局结束 · 大胜全胜')
    assert page.evaluate('audioEvents.slice(-2)') == [['move'], ['announce', 'black-sweep']]

    page.locator('#sound').tap()
    page.locator('#music-enabled').uncheck()
    page.locator('#effects-enabled').uncheck()
    assert page.evaluate('audioEvents.at(-1)') == ['configure', False, False]
    page.reload()
    assert page.evaluate('audioEvents') == [['configure', False, False]]
    setup('local')
    cell(19).tap()
    assert page.evaluate('audioEvents') == [['configure', False, False]]

    page.emulate_media(reduced_motion='no-preference')
    setup('local')
    assert page.evaluate('''() => {
      document.querySelector('[data-square="19"]').click();
      const placed = document.querySelector('[data-square="19"] .piece');
      const flipped = document.querySelector('[data-square="27"] .piece');
      const reply = document.querySelector('[data-square="18"]');
      const locked = reply.getAttribute("aria-disabled") === "true" &&
        placed.getAnimations().length === 1 && flipped.getAnimations().length === 1;
      reply.click();
      return locked && !reply.classList.contains("white");
    }''')
    expect(cell(18)).to_be_enabled()
    cell(18).tap()
    scores(3, 3)
    page.locator('#undo').tap()
    expect(cell(18)).to_be_enabled()
    scores(4, 1)

    setup('computer', 'easy', 2)
    page.wait_for_function('''() => {
      const piece = document.querySelector(".cell.last .piece");
      return piece && piece.getAnimations().length && document.querySelector(".cell.legal");
    }''')
    assert page.evaluate('''() => {
      const reply = document.querySelector(".cell.legal");
      const locked = reply.getAttribute("aria-disabled") === "true";
      reply.click();
      return locked && document.querySelector("#white-count").textContent === "1";
    }''')
    expect(page.locator('.cell.legal').first).to_be_enabled()
    hint('white', 'rgb(255, 253, 245)')

    for width, height in [(360, 600), (320, 568), (740, 360), (820, 1024)]:
        page.set_viewport_size({'width': width, 'height': height})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width, height)
        size = page.locator('#board').bounding_box()
        assert abs(size['width'] - size['height']) < 1
        buttons = page.locator('.actions').bounding_box()
        assert buttons['y'] + buttons['height'] <= height, (width, height, buttons)
        if width == 740:
            page.screenshot(path=BUILD / 'landscape.png', animations='disabled')
    assert not errors, errors


if __name__ == '__main__':
    asset_root = BUILD / 'verify-assets'
    with ZipFile(BUILD / 'Reversi.apk') as apk:
        for entry in apk.namelist():
            if entry.startswith('assets/www/'):
                apk.extract(entry, asset_root)
    handler = partial(QuietHandler, directory=asset_root / 'assets' / 'www')
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(channel='msedge', headless=True)
                page = browser.new_page(viewport={'width': 390, 'height': 800}, is_mobile=True,
                                        has_touch=True, reduced_motion='reduce')
                verify(page, f'http://127.0.0.1:{server.server_port}/index.html')
                browser.close()
        finally:
            server.shutdown()
    print('PASS: packaged UI, AI, turn-colored hints, animation and pass locks, audio events, undo, restore and layouts.')
