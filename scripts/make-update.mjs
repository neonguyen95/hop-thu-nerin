// Tạo gói cập nhật OTA có chữ ký: dist/update/update.json và update.bin
// Khoá ký lấy từ biến môi trường UPDATE_SIGNING_KEY.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const { signedText, verify } = createRequire(import.meta.url)('../src/update-core.js');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const key = process.env.UPDATE_SIGNING_KEY;
if (!key) throw new Error('Thiếu UPDATE_SIGNING_KEY');

const files = {};
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = path.posix.join(d, e.name);
    if (e.isDirectory()) walk(p); else files[p] = fs.readFileSync(p).toString('base64');
  }
};
walk('src'); walk('assets');
files['package.json'] = fs.readFileSync('package.json').toString('base64');

const payload = zlib.gzipSync(JSON.stringify(files), { level: 9 });
const m = { version: pkg.version, minShell: pkg.minShell, sha256: crypto.createHash('sha256').update(payload).digest('hex') };
m.signature = crypto.sign(null, Buffer.from(signedText(m)), key).toString('base64');
verify(m, payload); // khoá ký phải khớp khoá công khai trong app
fs.mkdirSync('dist/update', { recursive: true });
fs.writeFileSync('dist/update/update.bin', payload);
fs.writeFileSync('dist/update/update.json', JSON.stringify(m, null, 2));
console.log(`Gói cập nhật ${m.version}: ${(payload.length / 1024).toFixed(0)} KB`);
