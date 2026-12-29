'use strict';
const $ = (id) => document.getElementById(id);
const call = hopthu.call;
let state = null;
let panel = null; // { name: 'themes' | 'settings' | 'rename', ... }

/** Tạo phần tử; nội dung luôn là văn bản thuần nên tên kênh không thể chèn mã. */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n) n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.filter((x) => x != null && x !== false));
  return n;
}
const ICON = {
  reload: 'M18.5 12a6.5 6.5 0 1 1-2-4.700M18.500 4v4h-4', bell: 'M6.500 16.500V11a5.500 5.500 0 0 1 11 0v5.500l1.500 1.500H5ZM10.300 20.500h3.400',
  bellOff: 'M6.500 16.500V11c0-1 .300-2 .800-2.800M9.500 6.100A5.500 5.500 0 0 1 17.500 11v3M16 18H5l1.500-1.500M10.300 20.500h3.400M4 4l16 16', video: 'M4 8.500a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM15 11l5-3v8l-5-3',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', ICON[name]); s.append(p);
  return s;
}
const orb = (name, label, onclick, pressed) => el('button', { class: 'orb', title: label, 'aria-label': label, onclick, ...(pressed == null ? {} : { 'aria-pressed': pressed }) }, icon(name));

const VARS = { base: '--base', panel: '--panel', raised: '--raised', glow: '--glow', line: '--line', ink: '--ink', soft: '--soft', accent: '--accent', onAccent: '--on-accent', logoA: '--logo-a', logoB: '--logo-b' };
const paint = (node, ui) => { for (const k in VARS) node.style.setProperty(VARS[k], ui[k]); return node; };

/** Chỉ vẽ lại một vùng khi dữ liệu của vùng đó đổi, để không mất tiêu điểm hay chữ đang gõ. */
const seen = {};
function redraw(zone, key, nodes) {
  key = JSON.stringify(key);
  if (seen[zone] === key) return false;
  seen[zone] = key;
  const act = document.activeElement?.getAttribute('aria-label');
  const had = $(zone).contains(document.activeElement);
  $(zone).replaceChildren(...nodes());
  if (had && act) $(zone).querySelector(`[aria-label="${CSS.escape(act)}"]`)?.focus();
  return true;
}
const count = (n) => (n ? el('span', { class: 'count', 'aria-hidden': 'true' }, n > 99 ? '99+' : String(n)) : null);

/* ---------- Cột trái và đầu trang ---------- */
function railButtons() {
  return state.channels.map((c, i) => el('button', {
    class: 'orb' + (c.muted ? ' muted' : ''), title: `${c.name} (⌘${i + 1})`,
    'aria-label': c.unread ? `${c.name}, ${c.unread} tin chưa đọc` : c.name,
    ...(!panel && state.shown.includes(c.id) ? { 'aria-current': 'true' } : {}),
    onclick: () => call('activate', c.id),
    oncontextmenu: (e) => { e.preventDefault(); call('menu', c.id); },
  }, c.glyph, count(c.unread)));
}

function head(c) {
  const [text, on] = c.status === 'loading' ? ['Đang tải'] : c.status === 'error' ? ['Mất kết nối'] : c.unread ? [`${c.unread} tin chưa đọc`, true] : c.muted ? ['Đã tắt thông báo'] : ['Không có tin mới'];
  return el('div', { class: 'head' },
    el('div', { class: 'who' }, el('h1', {}, c.name), el('p', { class: on ? 'on' : '' }, text)),
    c.away && el('button', { class: 'orb text', onclick: () => call('home', c.id) }, 'Về tin nhắn'),
    c.kind === 'zalo' && orb('video', 'Gọi bằng Zalo PC', () => call('zalo-call')),
    orb(c.muted ? 'bellOff' : 'bell', c.muted ? `Bật thông báo ${c.name}` : `Tắt thông báo ${c.name}`, () => call('mute', c.id), !!c.muted),
    orb('reload', `Tải lại ${c.name}`, () => call('reload', c.id)));
}
const TITLE = { themes: 'Kho giao diện', settings: 'Cài đặt', rename: 'Đổi tên' };

/* ---------- Khung chính ---------- */
function pane(c) {
  if (c.status !== 'error') return el('section', { class: 'glass wait' }, el('p', {}, `Đang mở ${c.name}`));
  return el('section', { class: 'glass panel' }, el('h2', {}, `Không mở được ${c.name}`),
    el('p', {}, 'Kiểm tra kết nối mạng. App tự thử lại sau 20 giây.'),
    el('div', { class: 'actions' }, el('button', { class: 'btn main', onclick: () => call('home', c.id) }, 'Thử lại ngay')));
}

const mini = (t) => paint(el('span', { class: 'mini', 'aria-hidden': 'true' },
  el('span', {}, el('em', { class: 'on' }), el('em'), el('em')),
  el('span', {}, el('s'), el('s'), el('s'), el('s'), el('s')),
  el('span', {}, el('u'), el('u', { class: 'me' }), el('u'))), t.ui);

const themesPanel = () => el('section', { class: 'glass panel' },
  el('h2', {}, 'Kho giao diện'),
  el('p', {}, 'Giao diện áp dụng cho cả khung app, Zalo và Messenger. Giao diện mới sẽ xuất hiện ở đây sau mỗi lần cập nhật.'),
  el('div', { class: 'store' }, ...state.themes.map((t) => el('button', { 'aria-pressed': t.id === state.theme, 'aria-label': t.name, onclick: () => call('theme', t.id) },
    mini(t), el('b', {}, t.name, t.id === state.theme && el('i', {}, 'Đang dùng')), el('p', {}, t.note)))));

const KEY = { Control: '⌃', Alt: '⌥', Shift: '⇧', Command: '⌘' };
const pretty = (s) => (s ? s.split('+').map((k) => KEY[k] || k).join('') : 'Chưa đặt');

function check(label, note, checked, name) {
  const i = el('input', { type: 'checkbox', role: 'switch', checked, 'aria-label': label, onchange: () => call(name, i.checked) });
  return el('label', { class: 'row' }, el('span', {}, label, el('p', {}, note)), i);
}
const row = (label, note, ...btns) => el('div', { class: 'row' }, el('span', {}, label, note), el('span', { class: 'btns' }, ...btns));
const btn = (text, onclick, main) => el('button', { class: 'btn' + (main ? ' main' : ''), onclick }, text);

function updateRow() {
  const u = state.update;
  const p = (t, bad) => el('p', { class: bad ? 'bad' : '' }, t);
  const again = btn('Kiểm tra ngay', () => call('update-check'));
  const label = `Cập nhật (đang dùng bản ${u.running})`;
  if (u.state === 'ready') return row(label, p(`Bản ${u.version} đã tải xong.`), btn('Khởi động lại để cập nhật', () => call('update-restart'), true));
  if (u.state === 'shell') return row(label, p(`Bản ${u.version} cần cài lại app một lần.`), btn('Mở trang tải', () => call('update-page'), true));
  if (u.state === 'checking') return row(label, p('Đang kiểm tra.'));
  if (u.state === 'error') return row(label, p(`Chưa kiểm tra được: ${u.error}.`, true), again);
  return row(label, p(u.at ? 'Bạn đang dùng bản mới nhất.' : 'App tự kiểm tra mỗi 4 giờ.'), again);
}

function settingsPanel() {
  const keys = el('button', { class: 'btn keys', onclick: record }, pretty(state.shortcut));
  function record() {
    keys.textContent = 'Bấm tổ hợp phím';
    const stop = (v) => {
      removeEventListener('keydown', onKey, true);
      keys.removeEventListener('blur', cancel);
      if (v === undefined) keys.textContent = pretty(state.shortcut); else call('shortcut', v);
    };
    const cancel = () => stop();
    const onKey = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') return stop();
      if (e.key === 'Backspace') return stop('');
      const m = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean);
      const k = /^Key([A-Z])$/.exec(e.code)?.[1] || /^Digit(\d)$/.exec(e.code)?.[1] || (/^F\d+$/.test(e.code) ? e.code : e.code === 'Space' ? 'Space' : null);
      if (k && (m.some((x) => x !== 'Shift') || /^F\d/.test(k))) stop([...m, k].join('+'));
    };
    addEventListener('keydown', onKey, true);
    keys.addEventListener('blur', cancel);
  }
  return el('section', { class: 'glass panel' },
    el('h2', {}, 'Cài đặt'),
    updateRow(),
    check('Không làm phiền', 'Vẫn đếm tin chưa đọc nhưng không hiện thông báo.', state.dnd, 'dnd'),
    check('Mở khi đăng nhập máy', 'App chạy sẵn trên menu bar khi bạn bật Mac.', state.openAtLogin, 'login'),
    check('Ẩn thanh Facebook', 'Bỏ thanh tìm kiếm và bảng tin phía trên Messenger.', state.hideFacebookBar, 'facebook-bar'),
    row('Phím tắt hiện và ẩn app', el('p', { class: state.shortcutOk ? '' : 'bad' }, state.shortcutOk ? 'Dùng được khi đang ở app khác. Bấm Delete để bỏ phím tắt.' : 'App khác đang dùng tổ hợp này. Chọn tổ hợp khác.'), keys),
    row('Thông báo', el('p', {}, 'Gửi thử một thông báo để kiểm tra quyền trên macOS.'), btn('Mở cài đặt macOS', () => call('open-notifications')), btn('Gửi thử', () => call('test-notification'))),
    el('h3', {}, 'Tài khoản'),
    ...state.channels.map((c) => row(c.name, null, btn('Đổi tên', () => setPanel({ name: 'rename', id: c.id, value: c.name })), c.removable && btn('Xoá', () => call('remove', c.id)))),
    el('div', { class: 'actions' }, ...state.kinds.map((k) => btn(`Thêm tài khoản ${k.name}`, () => call('add', k.kind)))));
}

function renamePanel() {
  const input = el('input', { type: 'text', value: panel.value, maxLength: 40, 'aria-label': 'Tên hiển thị' });
  const { id } = panel;
  return el('section', { class: 'glass panel' }, el('h2', {}, 'Đổi tên hiển thị'),
    el('form', { onsubmit: (e) => { e.preventDefault(); call('rename', id, input.value); setPanel(null); } },
      input, el('button', { class: 'btn', type: 'button', onclick: () => setPanel(null) }, 'Huỷ'), el('button', { class: 'btn main' }, 'Lưu tên')));
}

function draw() {
  if (!state) return;
  const on = state.shown.map((id) => state.channels.find((c) => c.id === id));
  paint(document.documentElement, state.themes.find((t) => t.id === state.theme).ui);
  redraw('channels', [state.channels, state.shown, !!panel], railButtons);
  $('split').setAttribute('aria-pressed', state.split && !panel);
  $('dnd').setAttribute('aria-pressed', state.dnd);
  $('themes').setAttribute('aria-pressed', panel?.name === 'themes');
  $('settings').setAttribute('aria-pressed', panel?.name === 'settings');
  redraw('heads', panel ? panel.name : on, () => (panel
    ? [el('div', { class: 'head' }, el('div', { class: 'who' }, el('h1', {}, TITLE[panel.name])), el('button', { class: 'orb text', onclick: () => setPanel(null) }, 'Về tin nhắn'))]
    : on.map(head)));
  const { name } = panel || {};
  const key = !panel ? on.map((c) => [c.name, c.status === 'error'])
    : name === 'themes' ? [name, state.theme]
      : name === 'settings' ? [name, state.dnd, state.openAtLogin, state.hideFacebookBar, state.shortcut, state.shortcutOk, state.update, state.channels.map((c) => c.name)]
        : [panel];
  const top = $('stage').firstChild?.scrollTop;
  const same = seen.stage?.startsWith(`["${name}"`);
  if (redraw('stage', key, () => (panel ? [{ themes: themesPanel, settings: settingsPanel, rename: renamePanel }[name]()] : on.map(pane)))) {
    if (same) $('stage').firstChild.scrollTop = top;
    if (name === 'rename') $('stage').querySelector('input').select();
  }
}

function setPanel(p) { panel = p; call('panel', !!p); draw(); }
const toggle = (name) => () => setPanel(panel?.name === name ? null : { name });

$('themes').onclick = toggle('themes');
$('settings').onclick = toggle('settings');
$('split').onclick = () => call('split', !(state.split && !panel));
$('dnd').onclick = () => call('dnd', !state.dnd);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel) setPanel(null); });

let msgTimer;
hopthu.on('message', ({ text, action }) => {
  const m = $('message'); const b = m.querySelector('button');
  m.querySelector('span').textContent = text;
  b.hidden = !action;
  if (action) { b.textContent = action.label; b.onclick = () => { call(action.name, action.arg); m.hidden = true; }; }
  m.hidden = false;
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { m.hidden = true; }, 9000);
});
hopthu.on('panel', (p) => { panel = p; draw(); });
hopthu.on('state', (s) => { state = s; draw(); });
call('ready');
