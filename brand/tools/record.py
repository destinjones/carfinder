"""The clips on the landing page, filmed from the built app in headless Chromium.

    python3 brand/tools/record.py [scene ...]     (needs: pip install playwright && playwright install chromium; ffmpeg on PATH)

Writes brand/video/<scene>.webm, .mp4 and -poster.webp for four scenes: hero (the whole tour), state (pick a state, every
price moves), verticals (cars → bikes → boats → aircraft) and phone (a card, the trim slider, a sheet pulled closed, a
budget). verticals.gif is for the README, where GitHub plays no video. Photos come from Wikimedia Commons, so the machine
needs internet access; .github/workflows/record.yml runs this on a GitHub runner.

Nothing is recorded in real time. The page's clock and its animations are stepped a thirtieth of a second per frame, so
a card's slide and a rolling figure come out whole however slow the machine is. The pointer is drawn into the page. A
click that would miss its target stops the recording, so a changed layout cannot pass for a finished clip."""
import asyncio, functools, http.server, pathlib, shutil, socketserver, subprocess, sys, threading, time
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'brand/video'
RAW = OUT / '_raw'      # the frames, before encoding; ignored by git and removed at the end
FPS = 30
DT = 1000 / FPS

# an animation that starts between two frames is held at its first moment until the next step
HOLD = """(() => {
  const hold = () => { for (const a of document.getAnimations()) if (a.__t === undefined) { a.pause(); a.currentTime = 0; a.__t = -%f; } };
  for (const e of ['animationstart', 'transitionrun', 'DOMContentLoaded']) document.addEventListener(e, hold, true);
})()""" % DT

# one frame on: every animation by dt, then the pointer. It is a popover, re-shown whenever a dialog opens or closes, so that it stays on top
STEP = """([dt, x, y, press, shown]) => {
  for (const a of document.getAnimations()) {
    if (a.__t === undefined) { a.pause(); a.__t = -dt; }
    a.__t += dt;
    if (a.__t < a.effect.getComputedTiming().endTime) a.currentTime = a.__t; else a.finish();
  }
  const p = window.__pointer, n = document.querySelectorAll('dialog[open]').length;
  if (p.__n !== n) { if (p.__n !== undefined) p.hidePopover(); p.showPopover(); p.__n = n; }
  p.style.transform = `translate(${x}px, ${y}px)`; p.style.opacity = shown ? 1 : 0;
  const ring = p.lastElementChild; ring.style.opacity = press; ring.style.transform = `translate(-50%, -50%) scale(${1.5 - press})`;
}"""

POINTER = """touch => {
  const p = window.__pointer = document.createElement('div'); p.popover = 'manual';
  p.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none';
  p.innerHTML = (touch ? '<div style="position:absolute;left:-19px;top:-19px;width:38px;height:38px;border-radius:50%;background:rgba(60,54,46,.42)"></div>'
      : '<svg viewBox="-1 -1 16 23" width="19" height="27" style="position:absolute;left:-1px;top:-1px"><path d="M0 0V17L4.2 13.2 7 19.4 9.9 18.1 7.2 12H12.6z" fill="#14120e" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/></svg>')
    + '<div style="position:absolute;width:44px;height:44px;border-radius:50%;border:3px solid #b03a0b;box-sizing:border-box;opacity:0"></div>';
  document.body.append(p);
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def serve():
    """the repository on a free local port, so the fonts load exactly as they do on the website"""
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f'http://127.0.0.1:{httpd.server_address[1]}/'


def ease(t): return 4 * t ** 3 if t < .5 else 1 - (2 - 2 * t) ** 3 / 2


class Film:
    """moves the pointer, steps the page and takes a frame for each step; every duration is in seconds of film"""
    def __init__(self, page, name, touch):
        self.page, self.name, self.touch, self.n = page, name, touch, 0
        self.x, self.y, self.press, self.shown = (195, 600, 0, False) if touch else (820, 430, 0, True)
        self.pipe = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-', '-c', 'copy', str(RAW / f'{name}.mkv')], stdin=subprocess.PIPE)

    async def frame(self):
        await self.page.clock.run_for(round((self.n + 1) * DT) - round(self.n * DT))
        await self.page.evaluate(STEP, [DT, self.x, self.y, self.press, self.shown])
        self.pipe.stdin.write(await self.page.screenshot(type='jpeg', quality=92))
        self.n += 1; self.press = max(0, self.press - 1 / (.3 * FPS))

    async def hold(self, s):
        for _ in range(round(s * FPS)): await self.frame()

    async def poster(self):
        """this moment, without the pointer, is the still that stands in for the clip until it plays"""
        await self.page.evaluate('() => { window.__pointer.style.opacity = 0; }')
        await self.page.screenshot(path=RAW / f'{self.name}.png')

    async def photos(self, timeout=9):
        """let the photos on screen arrive; no film runs meanwhile, and they fade in over their drawings when it does"""
        ready = "() => [...document.images].every(i => { const r = i.getBoundingClientRect(); return i.complete || !r.width || r.bottom < 0 || r.top > innerHeight; })"
        end = time.monotonic() + timeout
        while not await self.page.evaluate(ready) and time.monotonic() < end: await asyncio.sleep(.15)

    async def move(self, x, y, s):
        x0, y0, n = self.x, self.y, max(1, round(s * FPS))
        for i in range(1, n + 1):
            k = ease(i / n); self.x, self.y = x0 + (x - x0) * k, y0 + (y - y0) * k
            if not self.touch: await self.page.mouse.move(self.x, self.y)
            await self.frame()

    async def at(self, sel, dx=.5, dy=.5):
        r = await self.page.locator(sel).first.bounding_box()
        return r['x'] + r['width'] * dx, r['y'] + r['height'] * dy

    async def to(self, sel, s=.55, dx=.5, dy=.5):
        r = await self.page.locator(sel).first.bounding_box(); below = r['y'] + r['height'] + 24 - self.page.viewport_size['height']
        if r['y'] < 0: await self.scroll(0, .5)                     # what is above the window is the page's header
        elif below > 0: await self.scroll(await self.page.evaluate('scrollY') + below, .4)
        x, y = await self.at(sel, dx, dy)
        if self.touch: self.x, self.y, self.shown = x, y, True; await self.hold(.2)      # a finger lands, it does not travel
        else: await self.move(x, y, s)

    async def click(self, sel, after=.9, s=.55, dx=.5, dy=.5):
        await self.to(sel, s, dx, dy); self.press = 1
        if not await self.page.evaluate('([s, x, y]) => document.querySelector(s).contains(document.elementFromPoint(x, y))', [sel, self.x, self.y]):
            raise RuntimeError(f'{self.name}: a click on {sel} would miss it')
        if self.touch: await self.page.touchscreen.tap(self.x, self.y); await self.hold(.2); self.shown = False
        else: await self.page.mouse.click(self.x, self.y)
        await self.photos(); await self.hold(after)

    async def state(self, code, after=1.4):
        """the browser's own list of states is not part of the page, so the choice is made without opening it"""
        await self.to('#state', .5, .6); self.press = 1
        await self.page.select_option('#state', code); await self.hold(after)

    async def scroll(self, y, s=.7, sel=None):
        """to y on the page, or inside sel"""
        el = f"document.querySelector('{sel}')" if sel else 'document.scrollingElement'
        a = await self.page.evaluate(f'() => {el}.scrollTop'); n = max(1, round(s * FPS))
        for i in range(1, n + 1):
            await self.page.evaluate(f"y => {el}.scrollTo({{top: y, behavior: 'instant'}})", a + (y - a) * ease(i / n)); await self.frame()
        await self.photos()

    async def results(self, s=.7):
        """scroll until the toolbar sticks: the filters and whole cards, prices included, are on screen"""
        await self.scroll(await self.page.evaluate("() => Math.ceil(document.querySelector('.toolbar').getBoundingClientRect().top + scrollY)"), s)

    async def drag(self, x0, y0, x1, y1, s):
        """press, move and let go: a finger on a phone, the mouse elsewhere"""
        if self.touch:
            cdp = await self.page.context.new_cdp_session(self.page)
            send = lambda kind, *p: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': a, 'y': b} for a, b in p]})
            self.x, self.y, self.shown = x0, y0, True; await send('touchStart', (x0, y0)); await self.hold(.15)
        else: await self.move(x0, y0, .4); await self.page.mouse.down()
        n = max(1, round(s * FPS))
        for i in range(1, n + 1):
            k = ease(i / n); self.x, self.y = x0 + (x1 - x0) * k, y0 + (y1 - y0) * k
            if self.touch: await send('touchMove', (self.x, self.y))
            else: await self.page.mouse.move(self.x, self.y)
            await self.frame()
        if self.touch: await send('touchEnd'); self.shown = False
        else: await self.page.mouse.up()

    async def trim(self, a, b, s=1.1):
        """the detail sheet's trim slider, from a to b along its track"""
        r = await self.page.locator('#trimRange').bounding_box(); pad = 12; w = r['width'] - 2 * pad; y = r['y'] + r['height'] / 2
        await self.drag(r['x'] + pad + w * a, y, r['x'] + pad + w * b, y, s)


# ---------- scenes ----------
async def hero(f):
    await f.hold(.8); await f.results()
    await f.state('TX')
    await f.click('.card:nth-child(1) [data-detail]', after=.7); await f.trim(0, .7); await f.hold(.6)
    await f.scroll(330, .7, '#dBody'); await f.hold(1.1)
    await f.click('#dlgDetail [data-close]', after=.3)
    for i in (1, 2): await f.click(f'.card:nth-child({i}) [data-cmp]', after=.3, s=.45)
    await f.poster()
    await f.click('#btnCompare', after=1.8)
    await f.click('#dlgCompare [data-close]', after=.1); await f.click('#btnClearCmp', after=.2)
    await f.click('.vtab[data-vt="moto"]', after=1.3)
    await f.click('.vtab[data-vt="boat"]', after=1.3)
    await f.click('.vtab[data-vt="air"]', after=.9)
    await f.click('#bodyChips [data-body="Helicopter"]', after=1.3)
    await f.click('.vtab[data-vt="car"]', after=1)


async def state(f):
    await f.results(0); await f.poster(); await f.hold(.6)
    for code in ('FL', 'TX', 'OR'): await f.state(code)
    await f.click('#bodyChips [data-body="SUV"]', after=1)
    await f.click('#fuelChips [data-fuel="Hybrid"]', after=1.5)


async def verticals(f):
    await f.hold(.7)
    for vt, body in (('moto', 'Scooter'), ('boat', 'PWC'), ('air', 'Helicopter')):
        await f.click(f'.vtab[data-vt="{vt}"]', after=.9)
        if vt == 'moto': await f.poster()
        await f.click(f'#bodyChips [data-body="{body}"]', after=1.3)
    await f.click('.vtab[data-vt="car"]', after=1)


async def phone(f):
    await f.hold(.8); await f.scroll(150, .5); await f.poster(); await f.hold(.3)
    await f.click('.card:nth-child(2) [data-detail]', after=.9, dy=.6)
    await f.trim(0, 1, 1.3); await f.hold(.7)
    await f.scroll(330, .8, '#dBody'); await f.hold(1.2); await f.scroll(0, .5, '#dBody')
    x, y = await f.at('#dlgDetail .dlg-head', .5, .3); await f.drag(x, y, x, y + 430, .55); await f.hold(.7)
    await f.click('#btnFilters', after=.8)
    await f.click('#pricePresets .opt:nth-child(2)', after=.6)
    await f.click('#applyFilters', after=1.6)


# what happens, then the window: width, height, pixels per CSS pixel, theme
SCENES = {'hero': (hero, 1280, 720, 1.5, 'light'), 'state': (state, 1280, 720, 1, 'light'),
          'verticals': (verticals, 1280, 720, 1, 'dark'), 'phone': (phone, 390, 844, 2, 'light')}


async def film(pw, url, name):
    steps, w, h, scale, theme = SCENES[name]; touch = w < 700; t = time.monotonic()
    browser = await pw.chromium.launch()
    page = await (await browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale, is_mobile=touch, has_touch=touch, color_scheme=theme)).new_page()
    page.on('pageerror', lambda e: print(name, 'page error:', e))
    await page.add_init_script(HOLD); await page.clock.install()
    await page.goto(url + 'carfinder.html'); await page.wait_for_selector('.card'); await page.evaluate('() => document.fonts.ready.then(() => 1)')
    f = Film(page, name, touch); await page.evaluate(POINTER, touch); await f.photos()
    await page.clock.pause_at((await page.evaluate('Date.now()') + 1500) / 1000)      # from here on time passes only in run_for
    await page.evaluate('() => document.getAnimations().forEach(a => a.finish())')      # the arrival itself is not part of the clip
    await steps(f)
    f.pipe.stdin.close(); f.pipe.wait(); await browser.close()
    print(f'filmed {name}: {f.n / FPS:.1f} s in {time.monotonic() - t:.0f} s', flush=True)


def ffmpeg(*args): subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *map(str, args)], check=True)


def encode(name):
    src = RAW / f'{name}.mkv'
    # Chromium's JPEG frames are full-range BT.601; web video is BT.709. One key frame (-g) is enough: a clip only ever starts at 0
    exact = 'flags=accurate_rnd+full_chroma_int+full_chroma_inp'      # without it the paper comes out a shade darker than the page's
    rgb = f'scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709:{exact},format=yuv420p'
    tags = ('-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-an')
    ffmpeg('-i', src, '-vf', rgb, '-c:v', 'libx264', '-preset', 'slow', '-crf', 25, '-g', 9999, '-movflags', '+faststart', *tags, OUT / f'{name}.mp4')
    ffmpeg('-i', src, '-vf', rgb, '-c:v', 'libvpx-vp9', '-b:v', 0, '-crf', 40, '-g', 9999, '-row-mt', 1, '-deadline', 'good', '-cpu-used', 2, *tags, OUT / f'{name}.webm')
    ffmpeg('-i', RAW / f'{name}.png', '-vf', f'scale={exact},format=yuv420p', '-c:v', 'libwebp', '-quality', 82, OUT / f'{name}-poster.webp')
    if name == 'verticals':
        ffmpeg('-i', src, '-vf', 'fps=10,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', '-loop', 0, OUT / f'{name}.gif')
    print(f'wrote {name}:', ', '.join(f'{p.name} {p.stat().st_size // 1024} KB' for p in sorted(OUT.glob(f'{name}*.*'))), flush=True)


async def main():
    names = sys.argv[1:] or list(SCENES); RAW.mkdir(parents=True, exist_ok=True)
    httpd, url = serve()
    async with async_playwright() as pw:
        for two in (names[:2], names[2:]): await asyncio.gather(*[film(pw, url, n) for n in two])      # two at a time: a runner has few cores
    httpd.shutdown()
    for n in names: encode(n)
    shutil.rmtree(RAW, ignore_errors=True)


if __name__ == '__main__':
    asyncio.run(main())
