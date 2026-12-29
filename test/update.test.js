'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const c = require('../src/update-core');
const { countFromTitle, hostAllowed, unwrapLink } = require('../src/util');
const themes = require('../src/themes');

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
function make(version, files = { 'src/main.js': 'x' }) {
  const payload = zlib.gzipSync(JSON.stringify(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString('base64')]))));
  const m = { version, minShell: '1.1.0', sha256: crypto.createHash('sha256').update(payload).digest('hex') };
  m.signature = crypto.sign(null, Buffer.from(c.signedText(m)), privateKey).toString('base64');
  return { m, payload };
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hopthu-'));

test('nhận bản ký đúng, từ chối bản bị sửa hoặc ký khoá khác', () => {
  const { m, payload } = make('1.2.0');
  c.verify(m, payload, publicKey);
  assert.throws(() => c.verify(m, Buffer.concat([payload, Buffer.from('x')]), publicKey));
  assert.throws(() => c.verify({ ...m, version: '9.0.0' }, payload, publicKey));
  assert.throws(() => c.verify(m, payload)); // khoá công khai thật của app
});
test('không cho ghi ra ngoài thư mục cập nhật', () => {
  const root = tmp();
  assert.throws(() => c.install(root, '1.2.0', make('1.2.0', { '../../evil.js': 'x', 'src/main.js': 'x' }).payload));
});
test('so sánh phiên bản', () => {
  assert.ok(c.newer('1.10.0', '1.9.9')); assert.ok(!c.newer('1.1.0', '1.1.0')); assert.ok(!c.newer('1.0.9', '1.1.0'));
});
test('bản không mở được hai lần thì quay về bản trước', () => {
  const root = tmp();
  for (const v of ['1.2.0', '1.3.0']) c.install(root, v, make(v).payload);
  c.writeState(root, { bad: [], version: '1.3.0', previous: '1.2.0', tries: 0, healthy: false });
  assert.match(c.choose(root, '1.1.0'), /1\.3\.0$/);
  assert.match(c.choose(root, '1.1.0'), /1\.3\.0$/);
  assert.match(c.choose(root, '1.1.0'), /1\.2\.0$/);
  assert.deepStrictEqual(c.readState(root).bad, ['1.3.0']);
});
test('app cài mới hơn thì bỏ qua bản OTA cũ', () => {
  const root = tmp();
  c.install(root, '1.2.0', make('1.2.0').payload);
  c.writeState(root, { bad: [], version: '1.2.0', healthy: true });
  assert.strictEqual(c.choose(root, '1.3.0'), null);
});
test('đọc số tin và lọc liên kết', () => {
  assert.strictEqual(countFromTitle('(3) Messenger'), 3); assert.strictEqual(countFromTitle('Zalo (12)'), 12); assert.strictEqual(countFromTitle('Zalo'), 0);
  assert.ok(hostAllowed('https://chat.zalo.me/', ['zalo.me'])); assert.ok(!hostAllowed('https://evilzalo.me/', ['zalo.me']));
  assert.strictEqual(unwrapLink('https://l.facebook.com/l.php?u=https%3A%2F%2Fa.vn%2F'), 'https://a.vn/');
});
test('mỗi giao diện có đủ màu', () => {
  const keys = Object.keys(themes[0].ui).join();
  for (const t of themes) assert.strictEqual(Object.keys(t.ui).join(), keys);
});
