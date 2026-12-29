'use strict';
// Điểm khởi động cố định. Chọn bản mã mới nhất đã tải về rồi chạy nó.
const { app } = require('electron');
const path = require('node:path');
const { choose, readState, writeState } = require('./update-core');

const root = path.join(app.getPath('userData'), 'updates');
let dir = null;
try { dir = choose(root, app.getVersion()); } catch (e) { console.error(e); }

global.hopthuUpdate = {
  root,
  shell: app.getVersion(),
  running: dir ? path.basename(dir) : app.getVersion(),
  /** Gọi khi giao diện đã lên: đánh dấu bản này chạy tốt. */
  healthy() {
    const s = readState(root);
    if (dir && s.version === path.basename(dir) && !s.healthy) writeState(root, { ...s, healthy: true, tries: 0 });
  },
};

if (!dir) require('./main');
else {
  try { require(path.join(dir, 'src', 'main.js')); } catch (e) {
    console.error('Bản cập nhật không mở được, dùng bản kèm sẵn:', e);
    const s = readState(root);
    writeState(root, { ...s, bad: [...s.bad, s.version], version: s.previous || null, previous: null, healthy: !!s.previous, tries: 0 });
    global.hopthuUpdate.running = app.getVersion();
    require('./main');
  }
}
