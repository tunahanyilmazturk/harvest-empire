/**
 * Browser smoke test (Playwright). Start a server first: `npm run build && npm run preview`,
 * then run `npm run test:e2e`. Screenshots are written to test-results/.
 */
const { chromium } = require('playwright');
const out = process.env.SHOTS_DIR || 'test-results/';
require('fs').mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(process.env.GAME_URL || 'http://localhost:4173/');
  await page.waitForTimeout(3500);
  const st = () => page.evaluate(() => { const s = window.__game.state; return { gold: +s.gold.toFixed(1), wheat: s.inventory.wheat, q: s.quests.mainIndex, taps: s.stats.taps || 0, trips: s.stats.trips || 0, lvl: s.buildings.wheat_field.level, worker: s.buildings.wheat_field.worker, mill: s.buildings.mill.built }; });
  const clickBubble = async (sel = '.bubble.collect') => { const b = page.locator(sel).first(); await b.waitFor({ state: 'visible', timeout: 15000 }); await b.click({ timeout: 5000, force: true }); };
  // 1) harvest 3 times via the in-world bubble
  for (let i = 0; i < 3; i++) { await clickBubble('.bubble.collect:not(.ship)'); await page.waitForTimeout(300); if (i < 2) await page.waitForTimeout(5200); }
  console.log('after harvest', await st());
  // 2) claim quest via tracker
  await page.locator('.tracker.done').click({ force: true });
  await page.waitForTimeout(400);
  console.log('after claim', await st());
  // 3) ship truck
  await clickBubble('.bubble.ship');
  await page.waitForTimeout(11500);
  console.log('after trip', await st());
  await page.screenshot({ path: out + 'e2e-1.png' });
  // 4) open field panel by tapping the 3D field
  const pt = await page.evaluate(() => { const s = window.__scene; const p = s.project(s.anchor('wheat_field').setY(0.5)); return p; });
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(800);
  console.log('panel open', await page.locator('.sheet.open h2').textContent());
  await page.evaluate(() => { window.__game.state.gold += 500; });
  await page.locator('.sheet [data-act="upgrade"]').click();
  await page.waitForTimeout(300);
  await page.locator('.sheet [data-act="upgrade"]').click();
  await page.waitForTimeout(300);
  await page.locator('.sheet [data-act="worker"]').click();
  await page.waitForTimeout(600);
  console.log('after upgrade+hire', await st());
  await page.screenshot({ path: out + 'e2e-panel.png' });
  await page.locator('.sheet [data-act="close"]').click();
  // 5) modals
  for (const m of ['quests', 'orders', 'inventory', 'shop', 'stats', 'settings']) {
    await page.locator(m === 'settings' ? '.round-btn[data-act="settings"]' : `.dock [data-act="${m}"]`).click();
    await page.waitForTimeout(450);
    const title = await page.locator('.modal h2').textContent();
    await page.screenshot({ path: out + `modal-${m}.png` });
    await page.locator('.modal [data-act="close"]').click();
    await page.waitForTimeout(300);
    console.log('modal ok:', m, title);
  }
  // 6) day/night switch in settings
  await page.locator('.round-btn[data-act="settings"]').click();
  await page.waitForTimeout(450);
  await page.locator('[data-act="dayNight"]').click();
  const dn = await page.evaluate(() => window.__game.state.settings.dayNight);
  await page.locator('[data-act="dayNight"]').click();
  await page.locator('.modal [data-act="close"]').click();
  console.log('day/night toggle:', dn === false ? 'ok' : 'FAILED');
  if (dn !== false) errors.push('day/night toggle did not change the setting');
  // 7) Legacy shop: buy a perk through the HQ panel → Miras screen → shop tab
  await page.evaluate(() => { window.__game.state.prestige.tokens = 10; });
  const hq = await page.evaluate(() => { const s = window.__scene; return s.project(s.anchor('farmhouse').setY(1)); });
  await page.mouse.click(hq.x, hq.y);
  await page.waitForTimeout(800);
  await page.locator('.sheet [data-act="prestige"]').click();
  await page.waitForTimeout(500);
  await page.locator('.tabs [data-arg="perks"]').click();
  await page.waitForTimeout(300);
  await page.locator('[data-act="perk"][data-arg="lg_start_gold"]').click();
  await page.waitForTimeout(300);
  const perk = await page.evaluate(() => window.__game.state.prestige);
  console.log('legacy perk:', JSON.stringify(perk));
  if (perk.perks.lg_start_gold !== 1 || perk.spent !== 3) errors.push('legacy perk purchase failed');
  await page.screenshot({ path: out + 'legacy-shop.png' });
  console.log(errors.length ? errors.join('\n') : 'no errors');
  await browser.close();
})();
