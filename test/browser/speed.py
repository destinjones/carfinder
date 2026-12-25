"""Speed check: page weight (gzipped, as GitHub Pages serves it) and time to first useful paint on a slowed-down phone
(4x CPU). Fails when a page goes over its budget. Weight is exact; the time budgets are loose because CI runners vary.

    python3 test/browser/speed.py

Needs: pip install playwright && playwright install chromium. Raise a budget here only on purpose, in the same change
that needs the room."""
import asyncio, gzip, sys
from playwright.async_api import async_playwright
from _serve import serve, ROOT

# page: (max gzipped KB of the HTML, max ms until ready, selector that means ready)
BUDGETS = {
    'carfinder.html': (700, 4000, '.card'),
    'index.html': (60, 2500, 'h1'),
    'methodology.html': (300, 3500, 'h1'),
    'tax/california/': (30, 1500, 'h1'),
}


async def main():
    httpd, app = serve()
    base = app.rsplit('/', 1)[0] + '/'
    failed = False
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        for path, (max_kb, max_ms, ready) in BUDGETS.items():
            file = ROOT / (path + 'index.html' if path.endswith('/') else path)
            kb = len(gzip.compress(file.read_bytes())) / 1024
            times = []
            for _ in range(3):
                ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
                page = await ctx.new_page()
                await page.route('**/*', lambda r: r.continue_() if '127.0.0.1' in r.request.url else r.abort())
                cdp = await ctx.new_cdp_session(page)
                await cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
                await page.goto(base + path, wait_until='commit')
                await page.wait_for_selector(ready)
                times.append(await page.evaluate('performance.now()'))
                await ctx.close()
            ms = sorted(times)[1]
            bad = kb > max_kb or ms > max_ms
            failed = failed or bad
            print(f"  {path}: {kb:.0f} KB of {max_kb}, ready in {ms:.0f} ms of {max_ms}{'  OVER BUDGET' if bad else ''}")
        await browser.close()
    httpd.shutdown()
    print('\nRESULT:', 'FAIL' if failed else 'PASS')
    sys.exit(1 if failed else 0)

asyncio.run(main())
