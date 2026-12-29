// Mở app đã đóng gói trên Mac thật (GitHub Actions) và kiểm tra những thứ cơ bản.
import { _electron } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert';
import fs from 'node:fs';
fs.mkdirSync('dist/shots', { recursive: true });
const app = await _electron.launch({ executablePath: 'dist/HopThu-darwin-arm64/HopThu.app/Contents/MacOS/HopThu', args: ['--user-data-dir=/tmp/hopthu-smoke'] });
let ui;
for (let i = 0; i < 40 && !ui; i++) { ui = app.windows().find((p) => /index\.html/.test(p.url())); await new Promise((r) => setTimeout(r, 500)); }
assert.ok(ui, 'giao diện không mở');
await ui.waitForSelector('#channels .orb');
assert.strictEqual(await ui.locator('#channels .orb').count(), 2);
const snap = (n) => { try { execFileSync('screencapture', ['-x', `dist/shots/${n}.png`]); } catch (e) { console.log(e.message); } };
await new Promise((r) => setTimeout(r, 15000));
snap('1-zalo');
await ui.locator('#channels .orb').nth(1).click(); await new Promise((r) => setTimeout(r, 8000)); snap('2-messenger');
await ui.click('#split'); await new Promise((r) => setTimeout(r, 2000)); snap('3-chia-doi');
await ui.click('#themes'); await new Promise((r) => setTimeout(r, 1000)); snap('4-kho-giao-dien');
console.log(await app.evaluate(({ webContents, Notification }) => ({ notif: Notification.isSupported(), pages: webContents.getAllWebContents().map((w) => [w.getURL().slice(0, 80), w.getTitle()]) })));
await app.close();
