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
  // The software GPU in CI renders the High preset (ambient occlusion) at ~2 fps, too slow for
  // timed clicks. Run on Medium, which still exercises the post-processing chain.
  const quality = process.env.E2E_QUALITY || 'medium';
  if (await page.evaluate((q) => window.__game.state.settings.quality !== q, quality)) {
    await page.evaluate(async (q) => { window.__game.state.settings.quality = q; await window.__saveNow(); }, quality);
    await page.reload();
    await page.waitForTimeout(3500);
  }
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
  // 4b) press-and-hold upgrades repeatedly; the release does not add an extra step
  await page.evaluate(() => { window.__game.state.gold += 1e6; });
  const lvBefore = await page.evaluate(() => window.__game.state.buildings.wheat_field.level);
  const ub = await page.locator('.sheet [data-act="upgrade"]').boundingBox();
  await page.mouse.move(ub.x + ub.width / 2, ub.y + ub.height / 2);
  await page.mouse.down(); await page.waitForTimeout(3500); await page.mouse.up(); // timers run late at the ~3 fps of a software GPU
  const lvHeld = await page.evaluate(() => window.__game.state.buildings.wheat_field.level);
  console.log('hold upgrade', lvBefore, '->', lvHeld);
  if (lvHeld < lvBefore + 3) errors.push('hold-to-upgrade did not repeat');
  // 4c) next-building arrow opens another building and frames it
  await page.locator('.sheet-nav [data-arg="1"]').click();
  await page.waitForTimeout(600);
  const nextId = await page.evaluate(() => window.__ui.panel.openId);
  console.log('next building', nextId);
  if (!nextId || nextId === 'wheat_field') errors.push('building navigation failed');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  if (await page.evaluate(() => window.__ui.panel.openId)) errors.push('Esc did not close the panel');
  // 4d) camera buttons: rotate snaps to 45°, overview returns home
  await page.locator('.cam-ctl [data-arg="rotL"]').click();
  await page.waitForTimeout(1500);
  const yaw1 = await page.evaluate(() => window.__scene.controller.yaw);
  await page.locator('.cam-ctl [data-arg="home"]').click();
  await page.waitForTimeout(1800);
  const cam = await page.evaluate(() => { const c = window.__scene.controller; return { yaw: c.yaw, d: c.distance }; });
  console.log('camera', yaw1.toFixed(2), JSON.stringify(cam));
  if (Math.abs(yaw1 - Math.PI / 2) > 0.05 || Math.abs(cam.yaw - Math.PI / 4) > 0.05 || Math.abs(cam.d - 74) > 2) errors.push('camera buttons failed');
  // 5) modals
  for (const m of ['quests', 'orders', 'inventory', 'logistics', 'shop', 'stats', 'settings']) {
    await page.locator(m === 'settings' ? '.round-btn[data-act="settings"]' : `.dock [data-act="${m}"]`).click();
    await page.waitForTimeout(450);
    const title = await page.locator('.modal h2').textContent();
    await page.screenshot({ path: out + `modal-${m}.png` });
    await page.locator('.modal [data-act="close"]').click();
    await page.waitForTimeout(300);
    console.log('modal ok:', m, title);
  }
  // world labels are drawn on the label canvas (their DOM boxes are invisible hit targets)
  const lc = await page.evaluate(() => {
    const cv = document.querySelector('.label-canvas'); const el = document.querySelector('.bubble.show');
    if (!cv || !el) return { ok: false, why: 'no canvas or visible label' };
    const r = el.getBoundingClientRect(), k = cv.width / cv.clientWidth;
    const d = cv.getContext('2d').getImageData(Math.round(r.left * k), Math.round(r.top * k), Math.max(1, Math.round(r.width * k)), Math.max(1, Math.round(r.height * k))).data;
    let opaque = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) opaque++;
    return { ok: opaque > d.length / 4 * 0.5, opaque, ghost: getComputedStyle(el).opacity };
  });
  console.log('label canvas:', JSON.stringify(lc));
  if (!lc.ok || lc.ghost !== '0') errors.push('world labels are not drawn on the label canvas');
  // 6) day/night switch in settings
  await page.locator('.round-btn[data-act="settings"]').click();
  await page.waitForTimeout(450);
  await page.locator('[data-act="dayNight"]').click();
  const dn = await page.evaluate(() => window.__game.state.settings.dayNight);
  await page.locator('[data-act="dayNight"]').click();
  // audio: the first click unlocked the context; the music slider changes the saved volume
  const vol = page.locator('input[data-vol="musicVol"]');
  await vol.fill('30');
  const au = await page.evaluate(() => ({ state: window.__audio.context?.state, music: window.__game.state.settings.musicVol, live: window.__audio.volumes.music }));
  console.log('audio:', JSON.stringify(au));
  if (au.state !== 'running') errors.push('audio context is not running after a click: ' + au.state);
  if (Math.abs(au.music - 0.3) > 1e-6 || Math.abs(au.live - 0.3) > 1e-6) errors.push('music volume slider did not apply');
  await vol.fill('70');
  await page.locator('.modal [data-act="close"]').click();
  // render music, every effect and the ambience offline: not silent, never clipping
  const mix = await page.evaluate(() => window.__audio.selfTest(8));
  console.log('audio mix:', JSON.stringify({ peak: +mix.peak.toFixed(3), rms: +mix.rms.toFixed(4), clipped: mix.clipped }));
  if (!(mix.rms > 0.005)) errors.push('audio mix is (nearly) silent');
  if (mix.clipped > 0 || mix.peak > 0.98) errors.push('audio mix clips');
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
  await page.locator('.modal [data-act="close"]').click();
  await page.waitForTimeout(300);
  // 8) Port & export: build the port, mark canned goods for export via the port panel → inventory, send the ship
  await page.evaluate(() => {
    const g = window.__game; const s = g.state;
    s.gold = 1e15; s.run.earned = 6e11; s.stage = 4;
    for (const id of Object.keys(s.buildings)) { if (!s.buildings[id].built) g.build(id); }
    s.inventory.canned = 500;
    g.bus.emit('reset', {});
    window.__scene.controller.flyTo(24, 37, 30);
  });
  await page.waitForTimeout(1500);
  const pp = await page.evaluate(() => { const s = window.__scene; return s.project(s.anchor('port').setY(1)); });
  await page.mouse.click(pp.x, pp.y);
  await page.waitForTimeout(800);
  console.log('port panel:', await page.locator('.sheet.open h2').textContent());
  await page.locator('.sheet [data-act="inventory"]').click();
  await page.waitForTimeout(500);
  await page.locator('[data-act="sell"][data-arg="canned:export"]').click();
  await page.waitForTimeout(300);
  const mode = await page.evaluate(() => window.__game.state.sell.canned);
  await page.locator('.modal [data-act="close"]').click();
  await page.waitForTimeout(300);
  // the camera framed the port beside the panel, so project it again
  const pp2 = await page.evaluate(() => { const s = window.__scene; return s.project(s.anchor('port').setY(1)); });
  await page.mouse.click(pp2.x, pp2.y);
  await page.waitForTimeout(800);
  await page.locator('.sheet [data-act="export"]').click();
  await page.waitForTimeout(500);
  const ship = await page.evaluate(() => { const s = window.__game.state.ship; return { phase: s.phase, cargo: s.cargo, value: s.cargoValue, country: s.country }; });
  console.log('export mode:', mode, 'ship:', JSON.stringify(ship));
  if (mode !== 'export' || ship.phase !== 'out' || !(ship.value > 0)) errors.push('port export flow failed');
  await page.screenshot({ path: out + 'port-panel.png' });
  await page.locator('.sheet [data-act="close"]').click();
  await page.waitForTimeout(300);
  // 9) Export contract: an offer appears on the board, accept it from the orders screen
  await page.evaluate(() => { const s = window.__game.state; s.contracts.offers = []; s.contracts.nextOfferAt = 0; });
  await page.waitForTimeout(600);
  await page.locator('.dock [data-act="orders"]').click();
  await page.waitForTimeout(500);
  // the list re-renders every second (countdowns): tap by position like a finger would
  await page.evaluate(() => document.querySelector('.modal [data-act="contract"]').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  const cb = await page.evaluate(() => { const r = document.querySelector('.modal [data-act="contract"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(cb.x, cb.y);
  await page.waitForTimeout(400);
  const con = await page.evaluate(() => { const c = window.__game.state.contracts; return { active: c.active && { product: c.active.product, amount: c.active.amount }, offers: c.offers.length }; });
  const conMode = await page.evaluate(() => { const c = window.__game.state.contracts.active; return c ? window.__game.state.sell[c.product] : null; });
  console.log('contract:', JSON.stringify(con), 'mode', conMode);
  if (!con.active || conMode !== 'export') errors.push('contract accept flow failed');
  await page.screenshot({ path: out + 'contracts.png' });
  await page.locator('.modal [data-act="close"]').click();
  // river crate: a drifting crate shows a tap target that pays out once
  const crate = await page.evaluate(async () => {
    const g = window.__game, s = g.state;
    s.quests.mainIndex = Math.max(s.quests.mainIndex, 5);
    s.river.crate = { id: 99, spawnedAt: Date.now() - 5000, gems: 2 };
    window.__scene.controller.flyTo(31, -8, 34);
    await new Promise((r) => setTimeout(r, 2500));
    const tag = document.querySelector('.crate-tag');
    const shown = !!tag && tag.classList.contains('show');
    const gems = s.gems;
    if (shown) tag.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return { shown, claimed: !s.river.crate && s.gems === gems + 2, stat: s.stats.crates ?? 0 };
  });
  console.log('river crate:', JSON.stringify(crate));
  if (!crate.shown || !crate.claimed) errors.push('river crate tap failed');
  // logistics: buy a second truck from the Nakliye Merkezi, send a delivery, run the train over the crossing
  await page.evaluate(() => { const s = window.__game.state; s.gold = 1e12; s.buildings.truck_depot.level = Math.max(10, s.buildings.truck_depot.level); s.buildings.truck_depot.worker = false; });
  await page.locator('.dock [data-act="logistics"]').click();
  await page.waitForTimeout(450);
  await page.evaluate(() => document.querySelector('.modal [data-act="vbuy"]').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await page.locator('.modal [data-act="vbuy"]').click({ force: true });
  await page.waitForTimeout(400);
  const fleetN = await page.evaluate(() => window.__game.state.fleet.length);
  await page.evaluate(() => {
    const g = window.__game, s = g.state;
    s.quests.mainIndex = Math.max(s.quests.mainIndex, 7);
    s.deliveries.list.push({ id: 'dE2E', customer: 'okul', product: 'bread', amount: 5, gold: 777, gems: 1, expiresAt: Date.now() + 120000 });
    s.inventory.bread = 50;
    for (const v of s.fleet) { v.phase = 'idle'; v.t = 0; }
  });
  await page.locator('.modal .tabs [data-arg="deliveries"]').click();
  await page.waitForTimeout(400);
  // the list re-renders every second (countdowns): tap by position like a finger would
  const tapAt = async (sel) => {
    await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), sel);
    await page.waitForTimeout(300);
    const r = await page.evaluate((sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel);
    await page.mouse.click(r.x, r.y);
  };
  await tapAt('.modal [data-act="dsend"]');
  await page.waitForTimeout(300);
  const job = await page.evaluate(() => window.__game.state.fleet.some((v) => v.job && v.job.customer === 'okul'));
  await page.screenshot({ path: out + 'modal-logistics-deliveries.png' });
  await page.locator('.modal .tabs [data-arg="rail"]').click();
  await page.waitForTimeout(300);
  await page.locator('.modal [data-act="close"]').click();
  const rail = await page.evaluate(async () => {
    const g = window.__game, s = g.state;
    s.stage = Math.max(3, s.stage); s.gold = 1e12;
    g.build('rail_station');
    s.inventory.cheese = 500; s.sell.cheese = 'rail';
    const r = g.dispatchTrain();
    await new Promise((res) => setTimeout(res, 2500));
    return { ok: r.ok, phase: s.train.phase, closed: window.__scene.crossingClosed };
  });
  console.log('logistics:', JSON.stringify({ fleetN, job, rail }));
  if (fleetN < 2) errors.push('buying a truck from the Nakliye Merkezi failed');
  if (!job) errors.push('sending a delivery failed');
  if (!rail.ok || rail.phase !== 'out' || !(rail.closed > 0.5)) errors.push('train departure / level crossing failed');
  // every model at its largest tier fits the footprint declared in the building data
  // (roads, terrain levelling and the map tests rely on it)
  const over = await page.evaluate(() => {
    const g = window.__game; const s = g.state;
    s.gold = 1e24; s.run.earned = 2e15; s.stage = 5;
    for (const id of Object.keys(s.buildings)) { if (!s.buildings[id].built) g.build(id); }
    for (const id of Object.keys(s.buildings)) { if (id !== 'farmhouse') g.upgrade(id, 200); }
    g.bus.emit('reset', {});
    window.__scene.render(0.016);
    const bad = [];
    for (const [id, v] of window.__scene.views) {
      const [x0, z0, x1, z1] = v.def.footprint;
      let worst = 0;
      v.model.group.updateWorldMatrix(true, true);
      const inv = v.root.matrixWorld.clone().invert();
      v.model.group.traverse((o) => {
        if (!o.isMesh || !o.visible || o.renderOrder === -500) return; // contact shadows sit around the model
        let bb;
        if (o.isInstancedMesh) { if (o.count === 0) return; o.computeBoundingBox(); bb = o.boundingBox; } else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb = o.geometry.boundingBox; }
        const e = o.matrixWorld.clone().premultiply(inv).elements;
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
          const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
          if (wy > 25 || wy < -0.5) continue; // flying birds, balloons, piers below ground
          const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
          worst = Math.max(worst, x0 - wx, wx - x1, z0 - wz, wz - z1);
        }
      });
      if (worst > 0.6) bad.push(`${id} +${worst.toFixed(2)}`);
    }
    return bad;
  });
  console.log('footprints:', over.length ? over.join(', ') : 'all models fit');
  if (over.length) errors.push('models outside their footprint: ' + over.join(', '));
  console.log(errors.length ? errors.join('\n') : 'no errors');
  await browser.close();
})();
