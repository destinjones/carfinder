"""Accessibility check: axe-core's WCAG 2.0/2.1 A and AA rules on every kind of page, on a phone, light and dark, plus
the app's detail sheet and compare table. Fails on any violation.

    npm install --no-save axe-core@4.14.1        (node_modules/ is ignored by git; the page itself loads nothing)
    python3 test/browser/a11y.py

AXE_JS points at another copy of axe.min.js. Needs: pip install playwright && playwright install chromium."""
import asyncio, os, pathlib, sys
from playwright.async_api import async_playwright
from _serve import serve, ROOT

AXE = pathlib.Path(os.environ.get('AXE_JS') or ROOT / 'node_modules/axe-core/axe.min.js')
PAGES = ['index.html', 'about.html', 'carfinder.html', 'methodology.html', 'tax/', 'tax/california/',
         'trade-in-credit/', 'trade-in-credit/california/', 'data/', '404.html']
RUN = "axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']})"


async def scan(page, label):
    result = await page.evaluate(RUN)
    return [f"{label}: {v['id']} ({v['impact']}) on {len(v['nodes'])} element(s), first {v['nodes'][0]['target']}: {v['help']}"
            for v in result['violations']]


async def main():
    if not AXE.exists(): sys.exit(f'axe-core not found at {AXE}: npm install --no-save axe-core@4.14.1')
    httpd, app = serve()
    base = app.rsplit('/', 1)[0] + '/'
    problems = []
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        for scheme in ('light', 'dark'):
            for path in PAGES:
                ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
                                                color_scheme=scheme, reduced_motion='reduce')
                page = await ctx.new_page()
                await page.route('**/*', lambda r: r.continue_() if '127.0.0.1' in r.request.url else r.abort())
                await page.goto(base + path)
                if path == 'carfinder.html': await page.wait_for_selector('.card')
                await page.add_script_tag(path=str(AXE))
                found = await scan(page, f'{scheme} {path}')
                if path == 'carfinder.html':
                    await page.click('.card [data-detail]'); await page.wait_for_timeout(400)
                    found += await scan(page, f'{scheme} {path} detail')
                    await page.keyboard.press('Escape'); await page.wait_for_timeout(200)
                    boxes = await page.query_selector_all('.card [data-cmp]')
                    await boxes[0].click(); await boxes[1].click()
                    await page.click('#btnCompare'); await page.wait_for_timeout(400)
                    found += await scan(page, f'{scheme} {path} compare')
                print(f'  {scheme} {path}:', 'ok' if not found else f'{len(found)} violation(s)')
                problems += found
                await ctx.close()
        await browser.close()
    httpd.shutdown()
    for p in problems: print('   -', p)
    print('\nRESULT:', 'FAIL' if problems else 'PASS')
    sys.exit(1 if problems else 0)

asyncio.run(main())
