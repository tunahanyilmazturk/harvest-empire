/**
 * Browser smoke test (Playwright). Start a server first: `npm run build && npm run preview`,
 * then run `npm run test:e2e`. Screenshots are written to test-results/.
 */
const { chromium } = require('playwright');
// every log line carries the elapsed time, so a slow step is easy to spot
const T0 = Date.now();
const log0 = console.log;
console.log = (...a) => log0(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} sn]`, ...a);
const out = process.env.SHOTS_DIR || 'test-results/';
require('fs').mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // half the render resolution triples the software GPU's frame rate (clicks and evaluates wait for frames)
  await page.goto(process.env.GAME_URL || 'http://localhost:4173/?renderScale=' + (process.env.E2E_SCALE || '0.5'));
  await page.waitForTimeout(3500);
  // The software GPU renders High (ambient occlusion) at ~2 fps and Medium not much faster; every
  // evaluate and click waits for a frame. Low keeps the test quick; E2E_QUALITY=medium runs the
  // post-processing chain too.
  const quality = process.env.E2E_QUALITY || 'low';
  if (await page.evaluate((q) => window.__game.state.settings.quality !== q, quality)) {
    await page.evaluate(async (q) => { window.__game.state.settings.quality = q; await window.__saveNow(); }, quality);
    await page.reload();
    await page.waitForTimeout(3500);
  }
  const st = () => page.evaluate(() => { const s = window.__game.state; return { gold: +s.gold.toFixed(1), wheat: s.inventory.wheat, q: s.quests.mainIndex, taps: s.stats.taps || 0, trips: s.stats.trips || 0, lvl: s.buildings.wheat_field.level, worker: s.buildings.wheat_field.worker, mill: s.buildings.mill.built }; });
  // tap by coordinates: modals and panels re-render on a timer, which can detach a located element mid-click
  // lists re-render every tick, so the element can be replaced between finding it and measuring it: retry
  const tap = async (sel) => {
    for (let i = 0; ; i++) {
      const l = page.locator(sel).first();
      await l.waitFor({ state: 'visible', timeout: 30000 });
      // scroll and measure in one step inside the page: at slow frame rates a re-render always lands between two calls
      const bb = await l.evaluate((el) => {
        const r0 = el.getBoundingClientRect();
        if (r0.top < 0 || r0.bottom > innerHeight) el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }, null, { timeout: 5000 }).catch(() => null);
      if (bb && bb.width > 0) { await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); return; }
      if (i >= 20) throw new Error('not clickable: ' + sel);
      await page.waitForTimeout(150);
    }
  };
  const clickBubble = async (sel = '.bubble.collect') => { const b = page.locator(sel).first(); await b.waitFor({ state: 'visible', timeout: 15000 }); await b.click({ timeout: 5000, force: true }); };
  // 0) opening story and Bekir Amca's tutorial (v0.19)
  await page.locator('.intro.show').waitFor({ timeout: 30000 });
  if (await page.locator('.dock').isVisible()) errors.push('the bars are in the way of the story');
  await page.screenshot({ path: out + 'story-city.png' });
  await tap('[data-act="iopen"]');
  await page.fill('.intro .name-in', 'Turna Çiftliği');
  await tap('[data-act="istart"]');
  await page.waitForTimeout(400);
  const named = await page.evaluate(() => [window.__game.state.farmName, document.querySelector('.plate-body b').textContent, document.title]);
  if (named.join() !== 'Turna Çiftliği,Turna Çiftliği,Bereket Vadisi') errors.push('farm name ' + named);
  // the drive to the village: under way, then skipped
  await page.waitForFunction(() => window.__scene.storyShare > 0.03, null, { timeout: 20000 }).catch(() => errors.push('the pickup did not set off'));
  await page.screenshot({ path: out + 'story-road.png' });
  await tap('[data-act="iarrive"]');
  await page.locator('.coach.show').waitFor({ timeout: 5000 });
  console.log('tutorial:', await page.evaluate(() => ({ t: window.__game.state.tutorial, coach: document.querySelector('.coach-body p')?.textContent.slice(0, 30) })));
  await tap('.coach [data-act="next"]');
  await page.locator('.guide-spot.show.round').waitFor({ timeout: 6000 }).catch(() => {}); // slow machines need a moment
  const guided = await page.evaluate(() => ({ step: window.__game.state.tutorial.step, spot: !!document.querySelector('.guide-spot.show.round'), quiet: ['.dock', '.tracker', '.cam-ctl', '.pill.gem'].every((q) => !document.querySelector(q).offsetWidth) && !document.querySelector('.bubble.sign.show') }));
  console.log('guided harvest:', JSON.stringify(guided));
  if (guided.step !== 1 || !guided.spot || !guided.quiet) { errors.push('tutorial does not light up the field ' + JSON.stringify(guided)); }
  // 1) harvest 3 times via the in-world bubble
  for (let i = 0; i < 3; i++) { await clickBubble('.bubble.collect:not(.ship)'); await page.waitForTimeout(300); if (i < 2) await page.waitForTimeout(5200); }
  console.log('after harvest', await st());
  // 2) Bekir Amca pays the reward himself in the tutorial (v0.49)
  await page.waitForFunction(() => window.__game.state.quests.mainIndex === 1, null, { timeout: 15000 }).catch(() => errors.push('tutorial did not pay the first reward'));
  await page.waitForTimeout(1500);
  console.log('after claim', await st());
  // the tutorial moves on to the truck and shows the gold; skip the rest so it stays out of the way of later taps
  const wallet = await page.evaluate(() => ({ step: window.__game.state.tutorial.step, ring: !!document.querySelector('.pill.gold').offsetWidth && window.__ui.guide.target?.world === 'truck_depot' }));
  if (wallet.step !== 2 || !wallet.ring) { errors.push('tutorial truck step ' + JSON.stringify(wallet)); }
  await tap('.coach [data-act="skip"]');
  await page.waitForTimeout(300);
  if (!(await page.evaluate(() => window.__game.state.tutorial.done))) { errors.push('tutorial skip failed'); }
  await page.evaluate(() => window.__scene.controller.home());
  await page.waitForTimeout(1500);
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
  await tap('.sheet [data-act="upgrade"]');
  await page.waitForTimeout(300);
  await tap('.sheet [data-act="upgrade"]');
  await page.waitForTimeout(300);
  await tap('.sheet [data-act="worker"]');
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
  await tap('.sheet-nav [data-arg="1"]');
  await page.waitForTimeout(600);
  const nextId = await page.evaluate(() => window.__ui.panel.openId);
  console.log('next building', nextId);
  if (!nextId || nextId === 'wheat_field') errors.push('building navigation failed');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  if (await page.evaluate(() => window.__ui.panel.openId)) errors.push('Esc did not close the panel');
  // 4d) camera buttons: rotate snaps to 45°, overview returns home
  await tap('.cam-ctl [data-arg="rotL"]');
  await page.waitForTimeout(1500);
  const yaw1 = await page.evaluate(() => window.__scene.controller.yaw);
  await tap('.cam-ctl [data-arg="home"]');
  await page.waitForTimeout(1800);
  const cam = await page.evaluate(() => { const c = window.__scene.controller; return { yaw: c.yaw, d: c.distance }; });
  console.log('camera', yaw1.toFixed(2), JSON.stringify(cam));
  if (Math.abs(yaw1 - Math.PI / 2) > 0.05 || Math.abs(cam.yaw - Math.PI / 4) > 0.05 || Math.abs(cam.d - 74) > 2) errors.push('camera buttons failed');
  // 5) modals
  // the menu bar starts with four buttons; orders and the map join as the farm grows (v0.44)
  const dockShown = () => page.evaluate(() => [...document.querySelectorAll('.dock button')].filter((b) => b.offsetWidth).map((b) => b.dataset.act).join());
  const early = await dockShown();
  const stage = await page.evaluate(() => { const s = window.__game.state, k = s.stage; s.stage = Math.max(2, k); return k; });
  await page.waitForTimeout(1200);
  const grown = await dockShown();
  console.log('dock:', early, '->', grown);
  if ((stage < 2 && early.includes('regions')) || grown !== 'farm,inventory,logistics,orders,city,regions,quests') errors.push('dock buttons wrong');
  for (const m of ['farm', 'quests', 'orders', 'inventory', 'logistics', 'regions', 'shop', 'settings']) {
    await tap(m === 'settings' ? '.round-btn[data-act="settings"]' : m === 'shop' ? '.pill.gem' : `.dock [data-act="${m}"]`);
    await page.waitForTimeout(450);
    const title = await page.locator('.modal h2').textContent();
    await page.screenshot({ path: out + `modal-${m}.png` });
    await tap('.modal [data-act="close"]');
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
  await tap('.round-btn[data-act="settings"]');
  await page.waitForTimeout(450);
  await tap('[data-act="dayNight"]');
  const dn = await page.evaluate(() => window.__game.state.settings.dayNight);
  await tap('[data-act="dayNight"]');
  // audio: the first click unlocked the context; the music slider changes the saved volume
  const vol = page.locator('input[data-vol="musicVol"]');
  await vol.fill('30');
  const au = await page.evaluate(() => ({ state: window.__audio.context?.state, music: window.__game.state.settings.musicVol, live: window.__audio.volumes.music }));
  console.log('audio:', JSON.stringify(au));
  if (au.state !== 'running') errors.push('audio context is not running after a click: ' + au.state);
  if (Math.abs(au.music - 0.3) > 1e-6 || Math.abs(au.live - 0.3) > 1e-6) errors.push('music volume slider did not apply');
  await vol.fill('70');
  await tap('.modal [data-act="close"]');
  // render music, every effect and the ambience offline: not silent, never clipping
  const mix = await page.evaluate(() => window.__audio.selfTest(8));
  console.log('audio mix:', JSON.stringify({ peak: +mix.peak.toFixed(3), rms: +mix.rms.toFixed(4), clipped: mix.clipped }));
  const quiet = await page.evaluate(async () => { const bad = []; for (const v of ['millstone', 'oven', 'kitchen', 'loom', 'wheel', 'press', 'boiler', 'bubbles', 'bottles', 'chisel', 'harvest', 'leaves', 'splash', 'duck', 'crates', 'door', 'till', 'engine', 'rails']) { const m = await window.__audio.measureVoice(v); if (!(m.peak > 0.004 && m.peak < 0.2)) bad.push(v + ' ' + m.peak.toFixed(4)); } return bad; });
  if (quiet.length) errors.push('building voices out of range: ' + quiet);
  if (!(mix.rms > 0.005)) errors.push('audio mix is (nearly) silent');
  if (mix.clipped > 0 || mix.peak > 0.98) errors.push('audio mix clips');
  console.log('day/night toggle:', dn === false ? 'ok' : 'FAILED');
  if (dn !== false) errors.push('day/night toggle did not change the setting');
  // 7) Legacy shop: buy a perk through the HQ panel → Miras screen → shop tab
  await page.evaluate(() => { window.__game.state.prestige.tokens = 10; });
  const hq = await page.evaluate(() => { const s = window.__scene; return s.project(s.anchor('farmhouse').setY(1)); });
  await page.mouse.click(hq.x, hq.y);
  await page.waitForTimeout(800);
  await tap('.sheet [data-act="prestige"]');
  await page.waitForTimeout(500);
  await tap('.tabs [data-arg="perks"]');
  await page.waitForTimeout(300);
  await tap('[data-act="perk"][data-arg="lg_start_gold"]');
  await page.waitForTimeout(300);
  const perk = await page.evaluate(() => window.__game.state.prestige);
  console.log('legacy perk:', JSON.stringify(perk));
  if (perk.perks.lg_start_gold !== 1 || perk.spent !== 3) errors.push('legacy perk purchase failed');
  await page.screenshot({ path: out + 'legacy-shop.png' });
  await tap('.modal [data-act="close"]');
  await page.waitForTimeout(300);
  // 7b) Bazaar: buy a decoration, see it stand in the valley, put it away again (v0.58)
  await page.evaluate(() => { window.__game.state.tutorial.done = true; window.__game.state.heritage.beads = 500; window.__ui.modals.open('shop', 'decor'); });
  await page.waitForFunction(() => document.querySelector('.ware-pic img'), null, { timeout: 30000 });
  await tap('[data-act="ware"][data-arg="cats"]');
  await page.waitForFunction(() => window.__scene.world.cosmetics.group.children.some((o) => o.visible), null, { timeout: 15000 }).catch(() => errors.push('bazaar item not shown'));
  await page.screenshot({ path: out + 'bazaar.png' });
  await page.evaluate(() => window.__ui.modals.open('shop', 'decor'));
  await page.waitForTimeout(300);
  await tap('[data-act="wear"][data-arg="cats"]');
  const heritage = await page.evaluate(() => window.__game.state.heritage);
  console.log('bazaar:', JSON.stringify(heritage));
  if (heritage.owned.join() !== 'cats' || heritage.worn.cats) errors.push('bazaar purchase failed');
  await tap('.modal [data-act="close"]');
  await page.waitForTimeout(300);
  // 7c) Town centre: build the hall, collect the tax, send the fire brigade (v0.59)
  const levels = await page.evaluate(() => { const s = window.__game.state; s.gold += 1e6; return { ...s.city.levels }; });
  await tap('.dock [data-act="city"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: out + 'town.png' });
  await tap('[data-act="cbuild"][data-arg="city_hall"]');
  await page.waitForTimeout(500);
  if (await page.evaluate((n) => window.__game.state.city.levels.city_hall !== (n.city_hall ?? 0) + 1, levels)) errors.push('town hall was not built');
  await page.evaluate(() => {
    const g = window.__game, c = g.state.city;
    for (const id of ['city_homes', 'city_fire', 'city_bazaar']) c.levels[id] = 3;
    c.purse = 1000; c.event = { kind: 'fire', at: 'city_bazaar', until: g.now() + 150000, phase: 'wait', t: 0, gold: 500, gems: 1 };
    window.__ui.modals.open('city');
  });
  await page.waitForTimeout(300);
  await tap('[data-act="tax"]');
  await tap('[data-act="crew"]');
  await page.waitForFunction(() => window.__scene.crewWorldPos(), null, { timeout: 15000 }).catch(() => errors.push('no fire engine on the road'));
  await page.screenshot({ path: out + 'town-fire.png' });
  await page.waitForFunction(() => !window.__game.state.city.event, null, { timeout: 60000 }).catch(() => errors.push('the fire was not put out'));
  const town = await page.evaluate(() => [window.__game.state.city.purse, window.__game.state.stats.emergencies]);
  console.log('town:', town.join(' '));
  if (town[0] >= 1000 || !town[1]) errors.push('town tax or emergency failed');
  // 7c) town market (v0.61): open a stall, call the fair, read the price board and the ledger
  await page.evaluate(() => {
    const g = window.__game, s = g.state;
    s.gold = 1e12; s.stage = Math.max(3, s.stage); s.buildings.market.level = Math.max(30, s.buildings.market.level); s.market.stalls.dairy = 0; s.market.fairReadyAt = 0;
    s.market.book.bread = 500;
    window.__ui.modals.close(); window.__ui.panel.open('market');
  });
  await page.waitForTimeout(400);
  await tap('[data-act="stall"][data-arg="dairy"]');
  await tap('[data-act="fair"]');
  await page.waitForTimeout(600);
  await page.screenshot({ path: out + 'market.png' });
  const mk = await page.evaluate(() => [window.__game.state.market.stalls.dairy, window.__game.state.market.fairUntil > window.__game.now(), !!document.querySelector('.mk-fair.on')]);
  await tap('[data-act="mktab"][data-arg="prices"]');
  const lines = await page.evaluate(() => document.querySelectorAll('.mk-board tbody tr').length);
  await tap('[data-act="mktab"][data-arg="book"]');
  const ledger = await page.evaluate(() => document.querySelectorAll('.mk-book li').length);
  console.log('market:', mk.join(' '), lines, ledger);
  if (mk[0] !== 1 || !mk[1] || !mk[2] || !lines || !ledger) errors.push('town market failed');
  await tap('.sheet [data-act="close"]');
  // 8) Port & export: build the port, mark canned goods for export via the port panel → inventory, send the ship
  await page.evaluate(() => {
    const g = window.__game; const s = g.state;
    s.gold = 1e15; s.run.earned = 6e11; s.stage = 4;
    for (const id of Object.keys(s.buildings)) { if (!s.buildings[id].built) g.build(id); }
    s.inventory.canned = 500;
    g.bus.emit('reset', {});
    window.__scene.controller.flyTo(24, 37, 30);
  });
  // the flight takes a number of frames, not a fixed time: click only once the port stands still on screen
  const portAt = () => page.evaluate(() => { const s = window.__scene; return s.project(s.anchor('port').setY(1)); });
  let pp = await portAt();
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(700);
    const q = await portAt(), moved = Math.hypot(q.x - pp.x, q.y - pp.y);
    pp = q;
    if (i > 0 && moved < 1) break;
  }
  await page.mouse.click(pp.x, pp.y);
  await page.waitForTimeout(800);
  await page.screenshot({ path: out + 'port-panel.png' });
  console.log('port panel:', await page.locator('.sheet.open h2').textContent());
  // the sheet slides in: a tap during the animation can miss, so retry until the inventory modal is open
  for (let i = 0; i < 4; i++) {
    await tap('.sheet.open [data-act="inventory"]');
    if (await page.locator('.modal [data-act="sell"]').first().waitFor({ state: 'visible', timeout: 3000 }).then(() => true).catch(() => false)) break;
  }
  // the list re-renders every tick; a re-render between mousedown and mouseup swallows the click, so retry
  for (let i = 0; i < 4; i++) {
    await tap('[data-act="sell"][data-arg="canned:export"]');
    const ok = await page.waitForFunction(() => window.__game.state.sell.canned === 'export', null, { timeout: 2500 }).then(() => true).catch(() => false);
    if (ok) break;
  }
  const mode = await page.evaluate(() => window.__game.state.sell.canned);
  await tap('.modal [data-act="close"]');
  await page.waitForTimeout(300);
  // v0.28: the port's yard trucks first bring the canned goods to the quay
  const quay = await page.waitForFunction(() => Object.keys(window.__game.state.ship.platform).length > 0, null, { timeout: 45000 }).then(() => true).catch(() => false);
  if (!quay) errors.push('yard trucks did not fill the quay');
  // the camera framed the port beside the panel, so project it again
  const pp2 = await page.evaluate(() => { const s = window.__scene; return s.project(s.anchor('port').setY(1)); });
  await page.mouse.click(pp2.x, pp2.y);
  // retry while the sheet slides in, until the ship has left
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(500);
    await tap('.sheet.open [data-act="export"]');
    if (await page.waitForFunction(() => window.__game.state.ship.phase !== 'idle', null, { timeout: 2500 }).then(() => true).catch(() => false)) break;
  }
  // the crane loads for a few seconds, then the ship sails
  await page.waitForFunction(() => window.__game.state.ship.phase === 'out', null, { timeout: 20000 }).catch(() => {});
  const ship = await page.evaluate(() => { const s = window.__game.state.ship; return { phase: s.phase, cargo: s.cargo, value: s.cargoValue, country: s.country }; });
  console.log('export mode:', mode, 'ship:', JSON.stringify(ship));
  if (mode !== 'export' || ship.phase !== 'out' || !(ship.value > 0)) errors.push('port export flow failed');
  await page.screenshot({ path: out + 'port-panel.png' });
  await tap('.sheet [data-act="close"]');
  await page.waitForTimeout(300);
  // 9) Export contract: an offer appears on the board, accept it from the orders screen
  await page.evaluate(() => { const s = window.__game.state; s.contracts.offers = []; s.contracts.nextOfferAt = 0; });
  await page.waitForTimeout(600);
  await tap('.dock [data-act="orders"]');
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
  await tap('.modal [data-act="close"]');
  // river crate: a drifting crate shows a tap target that pays out once
  const crate = await page.evaluate(async () => {
    const g = window.__game, s = g.state;
    s.quests.mainIndex = Math.max(s.quests.mainIndex, 6) // q_flour;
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
  await tap('.dock [data-act="logistics"]');
  await page.waitForTimeout(450);
  await page.evaluate(() => document.querySelector('.modal [data-act="vbuy"]').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await page.locator('.modal [data-act="vbuy"]').click({ force: true });
  await page.waitForTimeout(400);
  const fleetN = await page.evaluate(() => window.__game.state.fleet.length);
  await page.evaluate(() => {
    const g = window.__game, s = g.state;
    s.quests.mainIndex = Math.max(s.quests.mainIndex, 9) // q_silo5;
    s.deliveries.list.push({ id: 'dE2E', customer: 'okul', product: 'bread', amount: 5, gold: 777, gems: 1, expiresAt: Date.now() + 120000 });
    s.inventory.bread = 50;
    for (const v of s.fleet) { v.phase = 'idle'; v.t = 0; }
  });
  await tap('.modal .tabs [data-arg="deliveries"]');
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
  await tap('.modal .tabs [data-arg="rail"]');
  await page.waitForTimeout(300);
  await tap('.modal [data-act="close"]');
  const rail = await page.evaluate(async () => {
    const g = window.__game, s = g.state;
    s.stage = Math.max(3, s.stage); s.gold = 1e12;
    g.build('rail_station');
    s.sell.cheese = 'rail';
    // v0.27: the yard trucks fill the platform; here the cheese is already on it
    s.train.platform.cheese = 300;
    const r = g.dispatchTrain();
    const loading = s.train.phase;
    const barrierWhileLoading = window.__scene.crossingClosed;
    // the forklifts load for a few seconds; slow (software-rendered) frames stretch the barrier animation
    for (let i = 0; i < 64 && !(s.train.phase === 'out' && window.__scene.crossingClosed > 0.5); i++) await new Promise((res) => setTimeout(res, 250));
    return { ok: r.ok, loading, barrierWhileLoading, phase: s.train.phase, closed: window.__scene.crossingClosed };
  });
  console.log('logistics:', JSON.stringify({ fleetN, job, rail }));
  if (fleetN < 2) errors.push('buying a truck from the Nakliye Merkezi failed');
  if (!job) errors.push('sending a delivery failed');
  if (!rail.ok || rail.loading !== 'loading' || rail.barrierWhileLoading > 0.5 || rail.phase !== 'out' || !(rail.closed > 0.5)) errors.push('train loading / departure / level crossing failed');
  // 8b) weather (v0.46): a shower wets the ground, its end brings the rainbow; shader errors would surface in the console check
  const weather = await page.evaluate(async () => {
    const a = window.__scene.atmosphere, frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
    a.setPhase(0.2); a.setRain(true); a.rain = 1; a.wet = 0.8;
    await frames(4);
    const wet = { streaks: a.streaks.mesh.visible, splashes: a.splashes.points.visible, wet: a.wet };
    a.setRain(false); a.rain = 0.25; await frames(3); a.bow.t = 12; await frames(3);
    const bow = a.bow.mesh.visible; a.bow.t = 1e9; a.rain = 0; a.wet = 0;
    return { ...wet, bow };
  });
  console.log('weather:', JSON.stringify(weather));
  if (!weather.streaks || !weather.splashes || !(weather.wet > 0.7) || !weather.bow) errors.push('rain or rainbow missing');
  // 8c) seasons (v0.47): each one compiles and shows; the badge and the toast follow
  const season = await page.evaluate(async () => {
    const g = window.__game, a = window.__scene.atmosphere, st = g.state.stats, was = st.playSeconds, out = [];
    const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
    for (const t of [5400, 2399.9, 3000, 3599.9]) {
      st.playSeconds = t; await frames(4);
      out.push(document.querySelector('[data-ref="season"]').title);
    }
    st.playSeconds = 4200; a.rain = 1; a.rainTarget = 1; await frames(4);
    const winter = { snow: a.season.snow, liquid: a.liquid, flakes: a.flakes.points.visible, streaks: a.streaks.mesh.visible };
    a.setRain(false); a.rain = 0; st.playSeconds = was; await frames(3);
    return { names: out.join(), ...winter };
  });
  console.log('seasons:', JSON.stringify(season));
  if (!season.names.includes('İlkbahar') || !season.names.includes('Sonbahar') || season.snow !== 1 || season.liquid !== 0 || !season.flakes || season.streaks) errors.push('seasons wrong');
  // 9) Map regions (v0.15): the "Harita" screen buys the plains, the veil lifts and the camera range widens
  await page.evaluate(() => { const s = window.__game.state; s.regions = []; s.gold = 1e6; s.stage = Math.max(2, s.stage); window.__game.bus.emit('reset', {}); window.__scene.controller.home(); });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  const tags = await page.evaluate(() => document.querySelectorAll('.bubble.region-tag.show').length);
  const before = await page.evaluate(() => ({ maxX: window.__scene.controller.bounds.maxX, veil: window.__scene.world.regions.views.find((v) => v.id === 'plains').veil.group.visible }));
  await page.keyboard.press('m');
  await page.waitForTimeout(500);
  await page.screenshot({ path: out + 'modal-regions.png' });
  const bb = await page.locator('.modal [data-act="rbuy"][data-arg="plains"]').boundingBox();
  if (bb) await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  // the veil dissolves over 3 s of scene time; slow frames stretch that, so poll for up to 20 s
  await page.waitForFunction(() => !window.__scene.world.regions.views.find((v) => v.id === 'plains').veil.group.visible, null, { timeout: 20000 }).catch(() => {});
  await page.screenshot({ path: out + 'region-plains.png' });
  const after = await page.evaluate(() => ({ owned: window.__game.state.regions.slice(), maxX: window.__scene.controller.bounds.maxX, veil: window.__scene.world.regions.views.find((v) => v.id === 'plains').veil.group.visible, modal: !!document.querySelector('.backdrop.open') }));
  console.log('regions:', JSON.stringify({ tags, before, after }));
  if (!before.veil) errors.push('locked region is not veiled');
  if (!after.owned.includes('plains')) errors.push('buying a region from the map screen failed');
  if (after.veil) errors.push('region veil did not lift after buying');
  if (!(after.maxX > before.maxX)) errors.push('camera bounds did not widen after buying a region');
  // 9b) Stage 6 lands (v0.16): a corner waits for both neighbours; with them it is bought from the map
  await page.evaluate(() => { const g = window.__game, s = g.state; s.stage = 6; s.gold = 1e21; s.regions = ['plains', 'lake']; g.bus.emit('reset', {}); });
  if (await page.locator('.backdrop.open').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(500); }
  await page.keyboard.press('m');
  await page.waitForTimeout(600);
  const pins = await page.locator('.map-pin').count();
  if (pins !== 26) errors.push(`the map shows ${pins} regions instead of 26`);
  // 9c) Visiting a far land (v0.60): seen without buying, left again with Escape
  await tap('.map-pin[data-arg="castle"]');
  await tap('.modal [data-act="rvisit"][data-arg="castle"]');
  await page.waitForFunction(() => !window.__scene.world.regions.views.find((v) => v.id === 'castle').veil.group.visible, null, { timeout: 30000 }).catch(() => {});
  await page.screenshot({ path: out + 'visit-castle.png' });
  const seen = await page.evaluate(() => ({ bar: document.querySelector('.visit-bar')?.textContent ?? '', veil: window.__scene.world.regions.views.find((v) => v.id === 'castle').veil.group.visible, owned: window.__game.state.regions.length }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const back = await page.evaluate(() => ({ on: !!document.querySelector('.visiting'), veil: window.__scene.world.regions.views.find((v) => v.id === 'castle').veil.group.visible }));
  console.log('visit:', JSON.stringify({ seen, back }));
  if (!seen.bar.includes('Kale Tepesi') || seen.veil || seen.owned !== 2) errors.push('visiting a far land failed');
  if (back.on || !back.veil) errors.push('the visit did not end with Escape');
  await page.keyboard.press('m');
  await page.waitForTimeout(600);
  await tap('.map-pin[data-arg="canyon"]');
  await page.waitForSelector('.land-card[data-region="canyon"]', { timeout: 5000 }).catch(() => {});
  const canyonLock = await page.evaluate(() => document.querySelector('.land-card[data-region="canyon"] .lock-tag')?.textContent ?? '');
  await tap('.map-pin[data-arg="vineyard"]');
  await tap('.modal [data-act="rbuy"][data-arg="vineyard"]');
  await page.waitForFunction(() => !window.__scene.world.regions.views.find((v) => v.id === 'vineyard').veil.group.visible, null, { timeout: 20000 }).catch(() => {});
  await page.screenshot({ path: out + 'region-vineyard.png' });
  const v16 = await page.evaluate(() => ({ owned: window.__game.state.regions.slice(), maxZ: window.__scene.controller.bounds.maxZ }));
  console.log('stage 6 lands:', JSON.stringify({ canyonLock, v16 }));
  if (!canyonLock.includes('Yayla')) errors.push('corner region does not ask for its missing neighbour');
  if (!v16.owned.includes('vineyard')) errors.push('buying a corner region from the map screen failed');
  await page.keyboard.press('Escape');
  // every model at its largest tier fits the footprint declared in the building data
  // (roads, terrain levelling and the map tests rely on it)
  const over = await page.evaluate(() => {
    const g = window.__game; const s = g.state;
    // every building, regions included, at its top visual tier
    s.gold = 1e30; s.run.earned = 1e24; s.stage = 6;
    for (const id of ['plains', 'forest', 'lake', 'highland', 'vineyard', 'canyon', 'falls', 'peak', 'coast', 'paddy', 'quarry', 'springs']) g.buyRegion(id);
    for (const id of Object.keys(s.buildings)) { if (!s.buildings[id].built) g.build(id); }
    for (const id of Object.keys(s.buildings)) { if (id !== 'farmhouse') g.upgrade(id, 200); }
    const unbuilt = Object.keys(s.buildings).filter((id) => !s.buildings[id].built);
    if (unbuilt.length) throw new Error('could not build: ' + unbuilt.join(','));
    for (const id of Object.keys(s.city.levels)) s.city.levels[id] = 12;
    g.bus.emit('reset', {});
    window.__scene.render(0.016);
    const bad = [];
    for (const [id, v] of [...window.__scene.views, ...window.__scene.city.views]) {
      if (!v.model) { bad.push(`${id} has no model`); continue; }
      const [x0, z0, x1, z1] = v.def.footprint;
      let worst = 0, at = '';
      // half a minute of work: yard vehicles turn, doors swing and cranes reach along the way
      const info = { status: 'working', progress: 0, level: 200, tier: 3, worker: true, manager: true, stage: 6, fill: 0.5 };
      for (let k = 0; k < 40; k++) {
      if (k) { for (let j = 0; j < 4; j++) v.model.update?.(500 + k * 0.75 + j * 0.1875, 0.1875, { ...info, progress: (k % 10) / 10 }); if (k % 10 === 5) v.model.onCollect?.(); }
      v.model.group.updateWorldMatrix(true, true);
      const inv = v.root.matrixWorld.clone().invert();
      v.model.group.traverse((o) => {
        if (!o.isMesh || !o.visible || o.renderOrder === -500) return; // contact shadows sit around the model
        let bb;
        if (o.isInstancedMesh) { if (o.count === 0) return; if (k && o.count > 60) return; o.computeBoundingBox(); bb = o.boundingBox; } else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb = o.geometry.boundingBox; }
        const e = o.matrixWorld.clone().premultiply(inv).elements;
        const past = (x, y, z) => {
          const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
          if (wy > 25 || wy < -0.5) return 0; // flying birds, balloons, piers below ground
          const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
          return Math.max(0, x0 - wx, wx - x1, z0 - wz, wz - z1);
        };
        let m = 0;
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) m = Math.max(m, past(x, y, z));
        // the corners of a turning part's box reach further than the part: look at its vertices
        if (m > 0.6 && !o.isInstancedMesh && !o.isSkinnedMesh) { const q = o.geometry.attributes.position; m = 0; for (let i = 0; i < q.count; i++) m = Math.max(m, past(q.getX(i), q.getY(i), q.getZ(i))); }
        if (m > worst) { worst = m; at = `t${k} ${o.type} y${e[13].toFixed(1)}`; }
      });
      }
      if (worst > 0.6) bad.push(`${id} +${worst.toFixed(2)} (${at})`);
    }
    return bad;
  });
  console.log('footprints:', over.length ? over.join(', ') : 'all models fit');
  if (over.length) errors.push('models outside their footprint: ' + over.join(', '));
  console.log(errors.length ? errors.join('\n') : 'no errors');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
