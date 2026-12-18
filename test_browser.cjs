const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const [fileUrl, httpUrl, output, websiteUrl] = process.argv.slice(2);
const urls = [['file', fileUrl], ['http', httpUrl]];
if (websiteUrl) urls.push(['website', websiteUrl]);

const dimensions = {
  mini: ['25.4 × 25.4 × 25.4', '25.4 × 25.4 × 25.4'],
  pocket: ['42.6 × 32.5 × 32.5', '32.5 × 42.6 × 42.6'],
  box: ['50.8 × 38.6 × 38.6', '38.6 × 50.8 × 50.8'],
};

async function download(page, selector, file) {
  const [result] = await Promise.all([
    page.waitForEvent('download'),
    page.locator(selector).click(),
  ]);
  await result.saveAs(file);
  return fs.readFile(file, 'utf8');
}

async function exercise(browser, name, url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 950 }, acceptDownloads: true });
  await context.addInitScript(() => {
    window.print = () => { document.documentElement.dataset.printCalled = 'true'; };
  });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  let faviconMisses = 0;
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const location = message.location().url;
    if (location === new URL('/favicon.ico', url).href && /status of 404/.test(message.text())) {
      faviconMisses++;
      return;
    }
    errors.push(location + ' ' + message.text());
  });
  page.on('request', request => requests.push(request.url()));
  await page.goto(url);
  await page.locator('#overall').waitFor();
  if (name === 'file') await context.setOffline(true);
  const click = selector => page.locator(selector).click();
  const tab = kind => click('[data-tab="' + kind + '"]');
  const overall = page.locator('#overall');
  for (const [preset, sizes] of Object.entries(dimensions)) {
    await click('[data-preset="' + preset + '"]');
    for (const [index, direction] of ['landscape', 'portrait'].entries()) {
      await click('[data-orientation="' + direction + '"]');
      assert.match(await overall.innerText(), new RegExp(sizes[index].replaceAll('.', '\\.')));
      await tab('list');
      const counts = await page.locator('tbody td:last-child').allTextContents();
      assert.equal(counts.reduce((sum, count) => sum + Number(count), 0), 7);
      for (const kind of ['a4', 'net']) {
        await tab(kind);
        assert.equal(await page.locator('#content .paper svg').count(), 1);
        assert.equal(await page.locator('#printPage').isEnabled(), true);
      }
    }
  }
  await click('[data-orientation="landscape"]');
  await page.locator('#mode').selectOption('outer');
  await page.locator('#w').fill('62');
  await page.locator('#d').fill('40');
  assert.match(await overall.innerText(), /62\.0 × 40\.0 × 40\.0/);
  await page.locator('summary').click();
  await page.locator('#t').fill('0.7');
  assert.match(await page.locator('#content').innerText(), /其他板厚仅展示/);
  await page.locator('#w').fill('0');
  assert.ok(await page.locator('#err').innerText());

  await click('[data-preset="box"]');
  const view = page.locator('#preview3d');
  const stage = page.locator('#foldRange');
  const views = new Set();
  for (const mode of ['iso', 'front', 'side', 'top']) {
    await click('[data-view="' + mode + '"]');
    views.add(await view.innerHTML());
  }
  assert.equal(views.size, 4);
  await click('[data-view="iso"]');
  const startView = await view.innerHTML();
  await view.scrollIntoViewIfNeeded();
  const box = await view.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20, { steps: 6 });
  await page.mouse.up();
  assert.notEqual(await view.innerHTML(), startView);
  await page.locator('#rays').uncheck();
  assert.equal(await view.locator('[marker-end]').count(), 0);
  await page.locator('#rays').check();
  assert.ok(await view.locator('[marker-end]').count());
  await click('[data-preview="fold"]');
  for (let step = 0; step < 7; step++) {
    await click('[data-step="' + step + '"]');
    assert.equal(Number(await stage.inputValue()), step);
  }
  await click('#foldReset');
  assert.equal(Number(await stage.inputValue()), 0);
  await click('#foldPlay');
  await page.waitForFunction(() => Number(document.getElementById('foldRange').value) > 0.1);
  await click('#foldPlay');
  const paused = await stage.inputValue();
  await page.waitForTimeout(250);
  assert.equal(await stage.inputValue(), paused);
  const slider = await stage.boundingBox();
  const sy = slider.y + slider.height / 2;
  await page.mouse.move(slider.x + slider.width * 0.08, sy);
  await page.mouse.down();
  await page.mouse.move(slider.x + slider.width * 0.6, sy, { steps: 8 });
  await page.mouse.up();
  const sought = Number(await stage.inputValue());
  assert.ok(sought > 2 && sought < 5);
  await click('#foldNext');
  assert.equal(Number(await stage.inputValue()), Math.floor(sought) + 1);
  await click('#foldPrev');
  assert.equal(Number(await stage.inputValue()), Math.floor(sought));
  await click('#foldFocus');
  assert.match(await view.textContent(), /左耳 ↔ 左斜槽/);
  assert.equal(await page.locator('#foldFocus').getAttribute('aria-pressed'), 'true');
  await page.locator('.preview-panel').screenshot({ path: path.join(output, name + '-focus.png') });
  await click('#foldPlay');
  await page.waitForFunction(() => document.getElementById('foldPlay').textContent.includes('重播'), { }, { timeout: 20000 });
  assert.equal(Number(await stage.inputValue()), 6);
  await click('#foldReset');
  assert.equal(Number(await stage.inputValue()), 0);
  await click('[data-preview="product"]');
  assert.equal(await page.locator('#foldControls').isHidden(), true);

  await tab('list');
  const csv = await download(page, '#csv', path.join(output, name + '-cuts.csv'));
  assert.match(csv, /编号,部件,宽mm,长mm,数量/);
  assert.match(csv, /分光片/);
  for (const kind of ['a4', 'net']) {
    await tab(kind);
    const svg = await download(page, '#svgDownload', path.join(output, name + '-' + kind + '.svg'));
    assert.match(svg, /width="210mm" height="297mm"/);
    assert.match(svg, /100 mm 校准线/);
    const pdf = async suffix => {
      await page.evaluate(() => { delete document.documentElement.dataset.printCalled; });
      await click('#printPage');
      assert.equal(await page.locator('html').getAttribute('data-print-called'), 'true');
      const sheets = await page.locator('#printer .print-sheet svg').count();
      await page.pdf({ path: path.join(output, name + '-' + suffix + '.pdf'), preferCSSPageSize: true, printBackground: true });
      return sheets;
    };
    assert.equal(await pdf(kind), 1);
    if (kind === 'a4') {
      await page.locator('#mode').selectOption('outer');
      await page.locator('#w').fill('140');
      await page.locator('#d').fill('100');
      assert.ok(await pdf('a4-multipage') > 1);
      await page.locator('#w').fill('500');
      assert.match(await page.locator('#content').innerText(), /超过 A4/);
      assert.equal(await page.locator('#printPage').isDisabled(), true);
      await click('[data-preset="box"]');
    }
  }
  if (name === 'http' || name === 'website') await page.reload();
  assert.deepEqual(errors, []);
  assert.deepEqual([...new Set(requests.filter(request => request !== new URL('/favicon.ico', url).href))], [url]);
  console.log('PASS ' + name + ' dimensions, views, fold, CSV/SVG, print paths. Tool console errors=0, extra tool requests=0. Browser favicon 404=' + faviconMisses);
  await context.close();
}

async function mobile(browser, name, url) {
  for (const width of [320, 375]) {
    const context = await browser.newContext({ viewport: { width, height: 760 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.goto(url);
    await page.locator('[data-preset="box"]').tap();
    await page.locator('[data-orientation="portrait"]').tap();
    await page.locator('[data-preview="fold"]').tap();
    await page.locator('#foldFocus').tap();
    await page.locator('[data-tab="net"]').tap();
    const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
    assert.deepEqual(sizes, { width, scrollWidth: width });
    assert.match(await page.locator('#overall').innerText(), /38\.6 × 50\.8 × 50\.8/);
    await page.screenshot({ path: path.join(output, name + '-mobile-' + width + '.png'), fullPage: true });
    await context.close();
    console.log('PASS ' + name + ' touch interactions and page overflow at ' + width + ' px');
  }
}

(async () => {
  assert.ok(fileUrl && httpUrl && output, 'Usage: browser-smoke.cjs FILE_URL HTTP_URL OUTPUT_DIR [WEBSITE_TOOL_URL]');
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    console.log('Chrome ' + browser.version());
    await Promise.all(urls.map(([name, url]) => exercise(browser, name, url)));
    await mobile(browser, websiteUrl ? 'website' : 'http', websiteUrl || httpUrl);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
