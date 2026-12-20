/**
 * One command for the browser test: builds the game, starts `vite preview` on a free port,
 * runs tests/e2e.cjs against it and stops the server again. `npm run test:browser`.
 * Set SKIP_BUILD=1 to reuse an existing dist/.
 */
const { spawn, execSync } = require('child_process');
const net = require('net');
const path = require('path');

const root = path.join(__dirname, '..');
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const waitFor = async (url, ms) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server did not start: ' + url);
};

(async () => {
  if (!process.env.SKIP_BUILD) execSync('npm run build', { cwd: root, stdio: 'inherit' });
  const port = await freePort();
  const server = spawn(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: root, stdio: 'ignore' });
  const stop = () => { if (!server.killed) server.kill(); };
  process.on('exit', stop);
  process.on('SIGINT', () => { stop(); process.exit(130); });
  try {
    await waitFor(`http://localhost:${port}/`, 20000);
    const code = await new Promise((res) => {
      const t = spawn(process.execPath, [path.join(__dirname, 'e2e.cjs')], { cwd: root, stdio: 'inherit', env: { ...process.env, GAME_URL: `http://localhost:${port}/?renderScale=${process.env.E2E_SCALE || '0.5'}` } });
      t.on('exit', res);
    });
    stop();
    process.exit(code ?? 1);
  } catch (e) {
    console.error(e.message); stop(); process.exit(1);
  }
})();
