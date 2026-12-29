'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app, net } = require('electron');
const core = require('./update-core');

const env = global.hopthuUpdate;
let status = { state: 'idle', running: env.running }; // idle | checking | ready | shell | error
let busy = false;

const FEED = (process.defaultApp && process.env.HOPTHU_TEST_FEED) || core.FEED;

async function check(onChange, feed = FEED) {
  if (busy || status.state === 'ready') return status;
  busy = true;
  const set = (s) => { status = { running: env.running, at: Date.now(), ...s }; onChange(status); };
  set({ state: 'checking' });
  try {
    const r = await net.fetch(feed, { cache: 'no-store' });
    if (r.status === 404) { set({ state: 'idle' }); return status; } // chưa phát hành bản nào
    if (!r.ok) throw new Error('Máy chủ trả lỗi ' + r.status);
    const m = await r.json();
    core.verify(m);
    const s = core.readState(env.root);
    if (!core.newer(m.version, env.running) || s.bad.includes(m.version)) { set({ state: 'idle' }); return status; }
    if (core.newer(m.minShell, env.shell)) { set({ state: 'shell', version: m.version }); return status; }
    const p = await net.fetch(new URL(`../../download/v${m.version}/update.bin`, feed).href);
    if (!p.ok) throw new Error('Không tải được bản cập nhật');
    const payload = Buffer.from(await p.arrayBuffer());
    core.verify(m, payload);
    core.install(env.root, m.version, payload);
    const previous = env.running !== env.shell ? env.running : null;
    core.writeState(env.root, { ...s, version: m.version, previous, tries: 0, healthy: false });
    for (const d of fs.readdirSync(env.root)) { // chỉ giữ bản mới và bản đang chạy
      if (/^\d/.test(d) && d !== m.version && d !== previous) fs.rmSync(path.join(env.root, d), { recursive: true, force: true });
    }
    set({ state: 'ready', version: m.version });
  } catch (e) {
    set({ state: 'error', error: e.message });
  } finally { busy = false; }
  return status;
}

module.exports = { check, get: () => status, restart: () => { app.relaunch(); app.quit(); } };
