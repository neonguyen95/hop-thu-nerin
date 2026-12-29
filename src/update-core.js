'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

// Chỉ nhận bản cập nhật ký bằng khoá riêng khớp với khoá công khai này.
const PUBLIC_KEY = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAEIfTmFCKk1q/MLSR0cVxF62pnxIONsGPnhN67aCdvXE=\n-----END PUBLIC KEY-----\n';
const FEED = 'https://github.com/neonguyen95/hop-thu-nerin/releases/latest/download/update.json';

const VERSION = /^\d+\.\d+\.\d+$/;
function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
const signedText = (m) => ['hopthu-update-v1', m.version, m.minShell, m.sha256].join('\n');

/** Kiểm tra chữ ký, mã băm và phiên bản. Ném lỗi nếu có gì không khớp. */
function verify(manifest, payload, key = PUBLIC_KEY) {
  if (!manifest || !VERSION.test(manifest.version) || !VERSION.test(manifest.minShell)) throw new Error('Thông tin bản cập nhật không hợp lệ');
  if (!crypto.verify(null, Buffer.from(signedText(manifest)), key, Buffer.from(String(manifest.signature), 'base64'))) throw new Error('Chữ ký bản cập nhật không đúng');
  if (payload && crypto.createHash('sha256').update(payload).digest('hex') !== manifest.sha256) throw new Error('File cập nhật bị hỏng');
}

/** Giải nén vào thư mục tạm rồi mới đổi tên, để không bao giờ có bản dở dang. */
function install(root, version, payload) {
  const files = JSON.parse(zlib.gunzipSync(payload, { maxOutputLength: 64 * 1024 * 1024 }));
  const dir = path.join(root, version), tmp = dir + '.tmp';
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const [name, b64] of Object.entries(files)) {
    const f = path.resolve(tmp, name);
    if (!f.startsWith(path.resolve(tmp) + path.sep)) throw new Error('Đường dẫn không hợp lệ');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, Buffer.from(b64, 'base64'));
  }
  if (!fs.existsSync(path.join(tmp, 'src', 'main.js'))) throw new Error('Bản cập nhật thiếu file');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(tmp, dir);
}

const statePath = (root) => path.join(root, 'state.json');
function readState(root) {
  try { return { bad: [], ...JSON.parse(fs.readFileSync(statePath(root), 'utf8')) }; } catch { return { bad: [] }; }
}
function writeState(root, s) {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(statePath(root) + '.tmp', JSON.stringify(s));
  fs.renameSync(statePath(root) + '.tmp', statePath(root));
}

/** Chọn bản mã để chạy: bản cập nhật mới nhất, hoặc bản kèm sẵn nếu bản mới từng không mở được. */
function choose(root, bundled) {
  const s = readState(root);
  const v = s.version;
  if (!v || !VERSION.test(v) || !newer(v, bundled) || !fs.existsSync(path.join(root, v, 'src', 'main.js'))) return null;
  if (!s.healthy) {
    s.tries = (s.tries || 0) + 1;
    if (s.tries > 2) {
      s.bad.push(v);
      s.version = s.previous || null; s.previous = null; s.tries = 0; s.healthy = !!s.version;
      writeState(root, s);
      return s.version ? choose(root, bundled) : null;
    }
    writeState(root, s);
  }
  return path.join(root, v);
}

module.exports = { FEED, newer, signedText, verify, install, readState, writeState, choose };
