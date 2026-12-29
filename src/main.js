'use strict';
const {
  app, BrowserWindow, WebContentsView, Menu, Tray, Notification, ipcMain, session, shell, dialog,
  globalShortcut, nativeImage, nativeTheme, systemPreferences, desktopCapturer, powerMonitor, screen, clipboard,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const PRESETS = require('./presets');
const THEMES = require('./themes');
const updater = require('./updater');
const { countFromTitle, hostAllowed, unwrapLink } = require('./util');

const isMac = process.platform === 'darwin';
// Khớp với các biến --x, --top, --gap trong ui/style.css
const FRAME = { x: 92, top: 72, gap: 12, edge: 14, radius: 18 };
const APP_NAME = 'Hộp Thư Nerin';
const DEFAULT_SHORTCUT = 'Control+Alt+M';
const UI_URL = pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href;

let win, tray, toast, toastTimer;
let quitting = false;
let panelOpen = false;
let shortcutOk = true;
let config;
/** id -> { view, status, titleCount, badge, missed, zeroTimer, notifs } */
const live = new Map();

// Chrome thật không tự xưng là Electron; vài trang chat từ chối trình duyệt lạ.
app.userAgentFallback = app.userAgentFallback
  .replace(/\s(?:Electron|HopThu|hop-thu)\/\S+/gi, '')
  .replace(/Chrome\/(\d+)\.[\d.]+/, 'Chrome/$1.0.0.0');
// Để kênh chạy nền vẫn nhận tin đều sau vài phút.
app.commandLine.appendSwitch('disable-features', 'IntensiveWakeUpThrottling');

/* ---------- Cấu hình ---------- */
const configPath = () => path.join(app.getPath('userData'), 'config.json');

function loadConfig() {
  const base = { channels: [], active: null, split: false, theme: THEMES[0].id, dnd: false, shortcut: DEFAULT_SHORTCUT, bounds: null };
  try {
    const c = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    config = { ...base, ...c };
    // Bản 1.0 có nhiều dịch vụ khác; từ 1.1 chỉ giữ Zalo và Messenger.
    config.channels = (Array.isArray(c.channels) ? c.channels : []).filter((ch) => ch && ch.id && PRESETS[ch.kind]);
  } catch (e) {
    if (e.code !== 'ENOENT') { // giữ lại file hỏng thay vì ghi đè
      try { fs.renameSync(configPath(), configPath() + '.hong'); } catch {}
    }
    config = base;
  }
  for (const kind of Object.keys(PRESETS)) {
    if (!config.channels.some((c) => c.kind === kind)) config.channels.push({ id: randomUUID().slice(0, 8), kind });
  }
  if (!getChannel(config.active)) config.active = config.channels[0].id;
}

function saveConfig() {
  const tmp = configPath() + '.tmp';
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2));
  fs.renameSync(tmp, configPath());
}

const theme = () => THEMES.find((t) => t.id === config.theme) || THEMES[0];
const info = (ch) => ({ ...PRESETS[ch.kind], name: ch.name || PRESETS[ch.kind].name });
const getChannel = (id) => config.channels.find((c) => c.id === id);
/** Các kênh đang hiện: một kênh, hoặc hai kênh khi chia đôi. */
function shown() {
  const cur = getChannel(config.active);
  if (!config.split || !cur) return cur ? [cur] : [];
  const other = config.channels.find((c) => c.kind !== cur.kind);
  return config.channels.filter((c) => c === cur || c === other);
}
const channelOf = (wc) => config.channels.find((c) => live.get(c.id)?.view.webContents === wc);

/* ---------- Trạng thái gửi ra giao diện ---------- */
function unreadOf(id) {
  const l = live.get(id);
  return l ? Math.max(l.titleCount, l.badge, l.missed) : 0;
}

let pushQueued = false;
function push() {
  if (pushQueued) return;
  pushQueued = true;
  setImmediate(() => { pushQueued = false; pushNow(); });
}

function pushNow() {
  const total = config.channels.reduce((n, c) => n + (c.muted ? 0 : unreadOf(c.id)), 0);
  if (isMac) app.dock.setBadge(total ? String(total) : '');
  if (tray) {
    if (isMac) tray.setTitle(total ? ` ${total}` : '');
    tray.setToolTip(total ? `${APP_NAME}: ${total} tin chưa đọc` : APP_NAME);
  }
  if (!win || win.isDestroyed()) return;
  win.webContents.send('shell:state', {
    channels: config.channels.map((c) => {
      const i = info(c);
      const l = live.get(c.id);
      return {
        id: c.id, kind: c.kind, name: i.name, glyph: i.glyph, muted: !!c.muted, unread: unreadOf(c.id), status: l?.status || 'loading',
        away: !!l?.away, removable: config.channels.filter((x) => x.kind === c.kind).length > 1,
      };
    }),
    kinds: Object.entries(PRESETS).map(([kind, p]) => ({ kind, name: p.name })),
    shown: shown().map((c) => c.id),
    active: config.active,
    split: config.split,
    themes: THEMES,
    theme: theme().id,
    hideFacebookBar: config.hideFacebookBar !== false,
    dnd: config.dnd,
    shortcut: config.shortcut,
    shortcutOk,
    openAtLogin: isMac && app.getLoginItemSettings().openAtLogin,
    update: updater.get(),
  });
}
const say = (text, action) => win?.webContents.send('shell:message', { text, action });

/* ---------- Mở liên kết ngoài ---------- */
function openExternal(url) {
  const real = unwrapLink(url);
  if (/^(https?|mailto|tel):/i.test(real)) shell.openExternal(real);
}

function guardNavigation(wc, domains, isPopup) {
  wc.setWindowOpenHandler(({ url }) => {
    const real = unwrapLink(url);
    if (!url || url === 'about:blank' || (real === url && hostAllowed(url, domains))) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1040, height: 740, minWidth: 420, minHeight: 320, title: APP_NAME, autoHideMenuBar: true,
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: undefined },
        },
      };
    }
    openExternal(real);
    return { action: 'deny' };
  });
  wc.on('did-create-window', (child) => guardNavigation(child.webContents, domains, true));
  wc.on('will-navigate', (e) => {
    const real = unwrapLink(e.url);
    if (!e.isMainFrame || e.url === 'about:blank') return;
    if (real === e.url && hostAllowed(e.url, domains)) return;
    e.preventDefault();
    openExternal(real);
    if (isPopup && (!wc.getURL() || wc.getURL() === 'about:blank')) BrowserWindow.fromWebContents(wc)?.close();
  });
  wc.on('will-prevent-unload', (e) => e.preventDefault());
  wc.on('context-menu', (_e, p) => contextMenu(wc, p));
}

function contextMenu(wc, p) {
  const items = [];
  for (const w of p.dictionarySuggestions || []) items.push({ label: w, click: () => wc.replaceMisspelling(w) });
  if (items.length) items.push({ type: 'separator' });
  if (/^https?:/.test(p.linkURL)) {
    items.push({ label: 'Mở liên kết trong trình duyệt', click: () => openExternal(p.linkURL) });
    items.push({ label: 'Sao chép liên kết', click: () => clipboard.writeText(unwrapLink(p.linkURL)) });
  }
  if (p.mediaType === 'image') {
    items.push({ label: 'Sao chép ảnh', click: () => wc.copyImageAt(p.x, p.y) });
    if (p.srcURL) items.push({ label: 'Lưu ảnh', click: () => wc.downloadURL(p.srcURL) });
  }
  if (p.isEditable) {
    items.push({ role: 'cut', label: 'Cắt' }, { role: 'copy', label: 'Sao chép' }, { role: 'paste', label: 'Dán' }, { role: 'selectAll', label: 'Chọn tất cả' });
  } else if (p.selectionText) items.push({ role: 'copy', label: 'Sao chép' });
  if (items.length) Menu.buildFromTemplate(items).popup();
}

/* ---------- Quyền camera, micro, chia sẻ màn hình, tải file ---------- */
const PERMISSIONS = new Set(['notifications', 'media', 'fullscreen', 'clipboard-sanitized-write', 'clipboard-read', 'speaker-selection', 'pointerLock', 'display-capture', 'window-management', 'background-sync', 'persistent-storage', 'storage-access']);

async function allowMedia(types) {
  if (!isMac) return true;
  for (const t of types) {
    const kind = t === 'video' ? 'camera' : 'microphone';
    if (await systemPreferences.askForMediaAccess(kind)) continue;
    say(`macOS đang chặn ${kind === 'camera' ? 'camera' : 'micro'} của ${APP_NAME}.`, { label: 'Mở cài đặt quyền', name: 'open-privacy', arg: kind });
    return false;
  }
  return true;
}

function setupSession(ses, domains) {
  ses.setPermissionCheckHandler((_wc, perm, origin) => PERMISSIONS.has(perm) && hostAllowed(origin, domains));
  ses.setPermissionRequestHandler((wc, perm, cb, d) => {
    const from = d.requestingUrl || wc.getURL();
    if (!PERMISSIONS.has(perm) || !hostAllowed(from, domains)) return cb(false);
    if (perm === 'media') return void allowMedia(d.mediaTypes || []).then(cb, () => cb(false));
    cb(true);
  });
  // macOS 15 trở lên dùng bảng chọn của hệ thống; bản cũ hơn chọn từ menu này.
  ses.setDisplayMediaRequestHandler(async (_req, cb) => {
    const deny = () => { try { cb({}); } catch {} };
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } });
      let done = false;
      const pick = (s) => { if (!done) { done = true; s ? cb({ video: s }) : deny(); } };
      Menu.buildFromTemplate([
        { label: 'Chia sẻ màn hình hoặc cửa sổ nào?', enabled: false }, { type: 'separator' },
        ...sources.map((s) => ({ label: s.name || 'Không tên', click: () => pick(s) })),
        { type: 'separator' }, { label: 'Huỷ', click: () => pick(null) },
      ]).popup({ callback: () => setTimeout(() => pick(null), 200) });
    } catch { deny(); }
  }, { useSystemPicker: true });
  ses.on('will-download', (_e, item) => {
    const dir = app.getPath('downloads');
    const { name, ext } = path.parse(path.basename(item.getFilename()) || 'tep');
    let file = path.join(dir, name + ext);
    for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${name} (${i})${ext}`);
    item.setSavePath(file);
    item.on('updated', () => {
      const total = item.getTotalBytes();
      win?.setProgressBar(total ? item.getReceivedBytes() / total : 2);
    });
    item.once('done', (_ev, state) => {
      win?.setProgressBar(-1);
      if (state === 'completed') say(`Đã lưu ${path.basename(file)} vào thư mục Tải về.`, { label: 'Hiện trong Finder', name: 'reveal', arg: file });
      else if (state !== 'cancelled') say(`Không tải được ${path.basename(file)}. Thử tải lại trong cuộc trò chuyện.`);
    });
  });
}

/* ---------- Kênh ---------- */
const preparedSessions = new Set();

function openChannel(ch) {
  const i = info(ch);
  const partition = 'persist:kenh-' + ch.id;
  const ses = session.fromPartition(partition);
  if (!preparedSessions.has(partition)) { preparedSessions.add(partition); setupSession(ses, i.domains); }

  const view = new WebContentsView({
    webPreferences: { partition, preload: path.join(__dirname, 'channel', 'preload.built.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: true },
  });
  view.setBackgroundColor(theme().page?.background || '#FFFFFF');
  view.setBorderRadius(FRAME.radius);
  view.setVisible(false);
  const l = { view, status: 'loading', titleCount: 0, badge: 0, missed: 0, zeroTimer: null, notifs: new Map(), away: false, barKey: null };
  live.set(ch.id, l);
  win.contentView.addChildView(view);

  const wc = view.webContents;
  guardNavigation(wc, i.domains, false);

  const setTitleCount = (n) => {
    clearTimeout(l.zeroTimer);
    const apply = () => { if (l.titleCount !== n) { l.titleCount = n; push(); } };
    // Có trang nhấp nháy tiêu đề giữa "3 tin mới" và tên trang, nên chờ rồi mới xoá số.
    if (n === 0 && l.titleCount) l.zeroTimer = setTimeout(apply, 2500); else apply();
  };
  const setStatus = (s) => { l.status = s; layout(); push(); };

  wc.on('page-title-updated', (_e, title) => setTitleCount(countFromTitle(title)));
  wc.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) setStatus('loading'); });
  wc.on('dom-ready', () => { if (l.status === 'loading') setStatus('ready'); });
  wc.on('did-finish-load', () => { wc.setZoomLevel(ch.zoom || 0); });
  const moved = () => {
    const u = wc.getURL();
    l.away = ch.kind === 'messenger' && /facebook\.com/.test(u) && !/facebook\.com\/(messages|login|checkpoint|two_step)/.test(u);
    dressMessenger(ch.id);
    push();
  };
  wc.on('did-navigate', () => { l.barKey = null; moved(); });
  wc.on('did-navigate-in-page', (_e, _u, isMain) => { if (isMain) moved(); });
  wc.on('did-fail-load', (_e, code, _d, _u, isMain) => {
    if (!isMain || code === -3) return; // -3: trang tự chuyển hướng
    setStatus('error');
    clearTimeout(l.retry);
    l.retry = setTimeout(() => { if (l.status === 'error') load(ch.id); }, 20000);
  });
  wc.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') setStatus('error'); });
  wc.on('focus', () => clearMissed(ch.id));
  load(ch.id);
}

/** Ẩn thanh Facebook phía trên khi đang ở trang tin nhắn, để khung chat chiếm trọn chỗ. */
const HIDE_BAR = ':root{--header-height:0px!important}[role="banner"]{display:none!important}';
async function dressMessenger(id) {
  const ch = getChannel(id), l = live.get(id);
  if (!l || ch?.kind !== 'messenger') return;
  const wc = l.view.webContents;
  const want = config.hideFacebookBar !== false && /\/messages(\/|$)/.test(wc.getURL());
  if (want && !l.barKey) l.barKey = await wc.insertCSS(HIDE_BAR, { cssOrigin: 'user' }).catch(() => null);
  else if (!want && l.barKey) { const k = l.barKey; l.barKey = null; await wc.removeInsertedCSS(k).catch(() => {}); }
}

function load(id) {
  const ch = getChannel(id);
  const l = live.get(id);
  if (ch && l) l.view.webContents.loadURL(info(ch).url).catch(() => {});
}

function reload(id) {
  const l = live.get(id);
  if (!l) return;
  if (l.status === 'error') load(id); else l.view.webContents.reload();
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const { width, height } = win.getContentBounds();
  const ids = shown().map((c) => c.id);
  const w = Math.floor((width - FRAME.x - FRAME.edge - FRAME.gap * (ids.length - 1)) / Math.max(1, ids.length));
  for (const [id, l] of live) {
    const i = ids.indexOf(id);
    const show = i >= 0 && !panelOpen && l.status !== 'error';
    if (show) l.view.setBounds({ x: FRAME.x + i * (w + FRAME.gap), y: FRAME.top, width: Math.max(0, w), height: Math.max(0, height - FRAME.top - FRAME.edge) });
    l.view.setVisible(show);
  }
}

function clearMissed(id) {
  const l = live.get(id);
  if (l?.missed) { l.missed = 0; push(); }
}

function activate(id) {
  if (!getChannel(id)) return;
  panelOpen = false;
  win.webContents.send('shell:panel', null);
  config.active = id;
  saveConfig();
  layout();
  if (win.isFocused()) live.get(id)?.view.webContents.focus();
  clearMissed(id);
  push();
}

function addChannel(kind) {
  if (!PRESETS[kind]) return;
  const same = config.channels.filter((c) => c.kind === kind).length;
  const ch = { id: randomUUID().slice(0, 8), kind, name: `${PRESETS[kind].name} ${same + 1}` };
  config.channels.push(ch);
  openChannel(ch);
  activate(ch.id);
}

function setSplit(v) {
  config.split = !!v;
  panelOpen = false;
  win.webContents.send('shell:panel', null);
  if (config.split && win.getBounds().width < 1180 && !win.isFullScreen()) win.setSize(1180, win.getBounds().height, true);
  saveConfig();
  layout();
  push();
}

function setTheme(id) {
  if (!THEMES.some((t) => t.id === id)) return;
  config.theme = id;
  saveConfig();
  applyTheme();
  push();
}
function applyTheme() {
  const t = theme();
  nativeTheme.themeSource = t.page ? 'dark' : 'system';
  win?.setBackgroundColor(t.ui.base);
  for (const l of live.values()) {
    l.view.setBackgroundColor(t.page?.background || '#FFFFFF');
    l.view.webContents.send('channel:skin', t.page);
  }
}

async function removeChannel(id) {
  const ch = getChannel(id);
  if (!ch || config.channels.filter((c) => c.kind === ch.kind).length < 2) return;
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning', buttons: ['Xoá tài khoản', 'Huỷ'], defaultId: 1, cancelId: 1,
    message: `Xoá tài khoản ${info(ch).name}?`,
    detail: 'App sẽ đăng xuất tài khoản này trên máy. Tin nhắn của bạn không bị ảnh hưởng.',
  });
  if (response !== 0) return;
  const l = live.get(id);
  live.delete(id);
  clearTimeout(l.retry);
  clearTimeout(l.zeroTimer);
  const ses = l.view.webContents.session;
  win.contentView.removeChildView(l.view);
  l.view.webContents.close();
  config.channels = config.channels.filter((c) => c.id !== id);
  if (config.active === id) config.active = config.channels[0]?.id ?? null;
  saveConfig();
  layout();
  push();
  await ses.clearStorageData();
  await ses.clearCache();
}

function toggleMute(id) {
  const ch = getChannel(id);
  if (ch) { ch.muted = !ch.muted; saveConfig(); push(); }
}

function channelMenu(id) {
  const ch = getChannel(id);
  if (!ch) return;
  Menu.buildFromTemplate([
    { label: 'Tải lại', click: () => reload(id) },
    { label: 'Tắt thông báo', type: 'checkbox', checked: !!ch.muted, click: () => toggleMute(id) },
    { label: 'Đổi tên…', click: () => { setPanel(true); win.webContents.send('shell:panel', { name: 'rename', id, value: info(ch).name }); } },
    ...(config.channels.filter((c) => c.kind === ch.kind).length > 1 ? [{ type: 'separator' }, { label: 'Xoá tài khoản…', click: () => removeChannel(id) }] : []),
  ]).popup({ window: win });
}

function setPanel(open) {
  panelOpen = !!open;
  layout();
  if (panelOpen) win.webContents.focus();
  else live.get(config.active)?.view.webContents.focus();
}

/* ---------- Thông báo ---------- */
function onNotify(ch, n) {
  const l = live.get(ch.id);
  const watching = win.isFocused() && !panelOpen && shown().includes(ch) && l.view.webContents.isFocused();
  if (!watching) { l.missed++; push(); }
  if (watching || config.dnd || ch.muted) return;

  const name = info(ch).name;
  const title = String(n.title || name).slice(0, 120);
  const body = String(n.body || '').slice(0, 300);
  const open = () => { showWindow(); activate(ch.id); l.view.webContents.send('channel:notif', n.id, 'click'); };
  const fallback = () => showToast({ title, body, channel: name, open });
  if (!Notification.isSupported()) return fallback();

  const key = n.tag ? 't:' + n.tag : 'i:' + n.id;
  l.notifs.get(key)?.note.close();
  const note = new Notification({ title, subtitle: isMac ? name : undefined, body, silent: !!n.silent });
  l.notifs.set(key, { note, id: n.id });
  if (l.notifs.size > 50) l.notifs.delete(l.notifs.keys().next().value);
  note.on('click', open);
  note.on('failed', fallback); // macOS từ chối hiển thị: dùng thẻ báo của app
  note.show();
}

/** Thẻ báo ở góc màn hình, chỉ dùng khi macOS không cho hiện thông báo hệ thống. */
function showToast({ title, body, channel, open }) {
  toast?.destroy();
  clearTimeout(toastTimer);
  const { workArea: a } = screen.getPrimaryDisplay();
  const t = toast = new BrowserWindow({
    x: a.x + a.width - 356, y: a.y + 12, width: 344, height: 92, frame: false, resizable: false, show: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, type: isMac ? 'panel' : undefined, roundedCorners: true,
    webPreferences: { preload: path.join(__dirname, 'preload-shell.js'), sandbox: true },
  });
  t.openFromToast = open;
  t.loadFile(path.join(__dirname, 'ui', 'toast.html'));
  t.webContents.once('did-finish-load', () => { t.webContents.send('shell:toast', { title, body, channel }); t.showInactive(); });
  toastTimer = setTimeout(closeToast, 7000);
}
function closeToast() { toast?.destroy(); toast = null; }

ipcMain.on('channel:event', (e, type, data) => {
  const ch = channelOf(e.sender);
  if (!ch) return;
  const l = live.get(ch.id);
  if (type === 'notify' && data) onNotify(ch, data);
  else if (type === 'badge') { l.badge = Math.max(0, Math.min(9999, Number(data) || 0)); push(); }
  else if (type === 'notify-close' && data) {
    for (const [k, v] of l.notifs) if (v.id === data.id) { v.note.close(); l.notifs.delete(k); }
  }
});

/* ---------- Lệnh từ giao diện ---------- */
function handle(name, fn) {
  ipcMain.handle('shell:' + name, (e, ...args) => {
    if (e.sender !== win?.webContents || !e.senderFrame?.url.startsWith(UI_URL)) throw new Error('Nguồn không hợp lệ');
    return fn(...args);
  });
}
handle('ready', () => { pushNow(); global.hopthuUpdate.healthy(); });
handle('activate', activate);
handle('add', addChannel);
handle('menu', channelMenu);
handle('panel', setPanel);
handle('mute', toggleMute);
handle('reload', (id) => reload(id));
handle('home', (id) => load(id));
handle('split', setSplit);
handle('theme', setTheme);
handle('facebook-bar', (hide) => { config.hideFacebookBar = !!hide; saveConfig(); for (const c of config.channels) dressMessenger(c.id); push(); });
handle('remove', (id) => removeChannel(id));
handle('zalo-call', () => {
  const found = ['/Applications/Zalo.app', path.join(app.getPath('home'), 'Applications', 'Zalo.app')].find((p) => fs.existsSync(p));
  if (found) shell.openPath(found);
  else say('Máy chưa có Zalo PC, cần app này để gọi trên Zalo.', { label: 'Tải Zalo PC', name: 'zalo-get' });
});
handle('zalo-get', () => shell.openExternal('https://zalo.me/pc'));
handle('update-check', () => updater.check(onUpdate));
handle('update-restart', () => updater.restart());
handle('update-page', () => shell.openExternal('https://github.com/neonguyen95/hop-thu-nerin/releases/latest'));
handle('rename', (id, name) => {
  const ch = getChannel(id);
  if (!ch) return;
  const v = String(name || '').trim().slice(0, 40);
  if (v) ch.name = v; else delete ch.name;
  saveConfig(); push();
});
handle('dnd', (v) => setDnd(v));
handle('login', (v) => { if (isMac) app.setLoginItemSettings({ openAtLogin: !!v }); push(); });
handle('shortcut', (v) => { config.shortcut = String(v || ''); saveConfig(); registerShortcut(); push(); });
handle('open-privacy', (k) => shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_' + (k === 'camera' ? 'Camera' : 'Microphone')));
handle('reveal', (f) => { if (path.dirname(f) === app.getPath('downloads')) shell.showItemInFolder(f); });
handle('open-notifications', () => shell.openExternal('x-apple.systempreferences:com.apple.Notifications-Settings.extension'));
handle('test-notification', () => {
  const again = () => showToast({ title: 'Thông báo thử', body: 'Bạn sẽ thấy tin mới ở đây.', channel: APP_NAME, open: showWindow });
  if (!Notification.isSupported()) return again();
  const n = new Notification({ title: 'Thông báo thử', body: 'Bạn sẽ thấy tin mới ở đây.' });
  n.on('failed', again);
  n.show();
});
function onUpdate(s) {
  push();
  if (s.state === 'ready') say(`Đã tải bản ${s.version}.`, { label: 'Khởi động lại để cập nhật', name: 'update-restart' });
}
ipcMain.on('channel:skin', (e) => { e.returnValue = theme().page; });
// Trang web dùng CSS từ tên miền khác: đọc hộ để đổi màu. Chỉ nhận CSS qua https.
ipcMain.handle('channel:css', async (e, url) => {
  if (!channelOf(e.sender) || !/^https:\/\//.test(url)) throw new Error('Không hợp lệ');
  const r = await e.sender.session.fetch(url);
  if (!r.ok || !/text\/css/.test(r.headers.get('content-type') || '')) throw new Error('Không phải CSS');
  return r.text();
});
ipcMain.handle('shell:toast-click', (e) => {
  if (!toast || e.sender !== toast.webContents) return;
  const open = toast.openFromToast;
  setImmediate(() => { closeToast(); open?.(); });
});

function setDnd(v) { config.dnd = !!v; saveConfig(); buildMenus(); push(); }

/* ---------- Cửa sổ, menu bar, phím tắt ---------- */
function showWindow() {
  if (win.isMinimized()) win.restore();
  win.show();
  if (isMac) app.focus({ steal: true });
  win.focus();
}

function toggleWindow() {
  if (win.isVisible() && win.isFocused()) isMac ? app.hide() : win.hide();
  else showWindow();
}

function registerShortcut() {
  globalShortcut.unregisterAll();
  if (!config.shortcut) { shortcutOk = true; return; }
  try { shortcutOk = globalShortcut.register(config.shortcut, toggleWindow); } catch { shortcutOk = false; }
}

function createWindow() {
  const b = config.bounds;
  const onScreen = b && screen.getAllDisplays().some(({ workArea: a }) =>
    b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 10 && b.y < a.y + a.height - 80);
  win = new BrowserWindow({
    width: 1240, height: 800, ...(onScreen ? b : {}), minWidth: 760, minHeight: 520, show: false, title: APP_NAME,
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 19, y: 18 },
    backgroundColor: theme().ui.base,
    webPreferences: { preload: path.join(__dirname, 'preload-shell.js'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadURL(UI_URL);
  win.once('ready-to-show', () => { if (!app.getLoginItemSettings().wasOpenedAtLogin) win.show(); });

  let t;
  const remember = () => {
    layout();
    clearTimeout(t);
    t = setTimeout(() => { if (!win.isDestroyed() && !win.isFullScreen() && !win.isMinimized()) { config.bounds = win.getBounds(); saveConfig(); } }, 500);
  };
  win.on('resize', remember);
  win.on('move', remember);
  win.on('enter-full-screen', layout);
  win.on('leave-full-screen', layout);
  win.on('focus', () => {
    if (!panelOpen && config.active) { live.get(config.active)?.view.webContents.focus(); clearMissed(config.active); }
  });
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    if (win.isFullScreen()) { win.once('leave-full-screen', () => win.hide()); win.setFullScreen(false); } else win.hide();
  });
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'trayTemplate.png'));
  img.setTemplateImage(true);
  tray = new Tray(img);
  tray.on('click', toggleWindow);
  tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate([
    ...config.channels.map((c) => {
      const n = unreadOf(c.id);
      return { label: info(c).name + (n ? ` (${n})` : ''), click: () => { showWindow(); activate(c.id); } };
    }),
    { type: 'separator' },
    { label: 'Không làm phiền', type: 'checkbox', checked: config.dnd, click: (i) => setDnd(i.checked) },
    { type: 'separator' },
    { label: `Thoát ${APP_NAME}`, click: () => app.quit() },
  ])));
}

function openPanel(name) { showWindow(); setPanel(true); win.webContents.send('shell:panel', { name }); }

function zoom(delta) {
  const ch = getChannel(config.active);
  if (!ch) return;
  ch.zoom = delta === 0 ? 0 : Math.max(-3, Math.min(4, (ch.zoom || 0) + delta));
  live.get(ch.id).view.webContents.setZoomLevel(ch.zoom);
  saveConfig();
}

function step(d) {
  const n = config.channels.length;
  if (!n) return;
  const i = config.channels.findIndex((c) => c.id === config.active);
  activate(config.channels[(i + d + n) % n].id);
}

function buildMenus() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: APP_NAME, submenu: [
      { role: 'about', label: `Giới thiệu ${APP_NAME}` }, { type: 'separator' },
      { label: 'Cài đặt…', accelerator: 'CmdOrCtrl+,', click: () => openPanel('settings') },
      { label: 'Không làm phiền', type: 'checkbox', checked: config.dnd, click: (i) => setDnd(i.checked) },
      { label: 'Kiểm tra cập nhật…', click: () => { openPanel('settings'); updater.check(onUpdate); } },
      { type: 'separator' },
      { role: 'hide', label: `Ẩn ${APP_NAME}` }, { role: 'hideOthers', label: 'Ẩn app khác' }, { role: 'unhide', label: 'Hiện tất cả' },
      { type: 'separator' }, { role: 'quit', label: `Thoát ${APP_NAME}` },
    ] },
    { label: 'Sửa', submenu: [
      { role: 'undo', label: 'Hoàn tác' }, { role: 'redo', label: 'Làm lại' }, { type: 'separator' },
      { role: 'cut', label: 'Cắt' }, { role: 'copy', label: 'Sao chép' }, { role: 'paste', label: 'Dán' },
      { role: 'pasteAndMatchStyle', label: 'Dán không định dạng' }, { role: 'selectAll', label: 'Chọn tất cả' },
    ] },
    { label: 'Kênh', submenu: [
      { label: 'Chia đôi Zalo và Messenger', accelerator: 'CmdOrCtrl+D', click: () => setSplit(!config.split) },
      { label: 'Kho giao diện…', accelerator: 'CmdOrCtrl+T', click: () => openPanel('themes') },
      { label: 'Tải lại kênh', accelerator: 'CmdOrCtrl+R', click: () => reload(config.active) },
      { type: 'separator' },
      { label: 'Kênh tiếp theo', accelerator: 'Control+Tab', click: () => step(1) },
      { label: 'Kênh trước', accelerator: 'Control+Shift+Tab', click: () => step(-1) },
      ...Array.from({ length: 9 }, (_, i) => ({
        label: `Kênh ${i + 1}`, accelerator: `CmdOrCtrl+${i + 1}`, visible: false, acceleratorWorksWhenHidden: true,
        click: () => config.channels[i] && activate(config.channels[i].id),
      })),
      { type: 'separator' },
      { label: 'Phóng to', accelerator: 'CmdOrCtrl+=', click: () => zoom(0.5) },
      { label: 'Thu nhỏ', accelerator: 'CmdOrCtrl+-', click: () => zoom(-0.5) },
      { label: 'Cỡ chuẩn', accelerator: 'CmdOrCtrl+0', click: () => zoom(0) },
    ] },
    { label: 'Cửa sổ', role: 'window', submenu: [
      { role: 'close', label: 'Đóng' }, { role: 'minimize', label: 'Thu nhỏ xuống Dock' }, { role: 'togglefullscreen', label: 'Toàn màn hình' },
    ] },
  ]));
}

/* ---------- Khởi động ---------- */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => win && showWindow());
  app.on('activate', () => win && showWindow());
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => { if (quitting) app.quit(); });
  app.whenReady().then(() => {
    loadConfig();
    saveConfig();
    applyTheme();
    buildMenus();
    createWindow();
    for (const ch of config.channels) openChannel(ch);
    layout();
    try { createTray(); } catch (e) { console.error('Không tạo được biểu tượng menu bar:', e.message); }
    registerShortcut();
    if (app.isPackaged) {
      setTimeout(() => updater.check(onUpdate), 15000);
      setInterval(() => updater.check(onUpdate), 4 * 3600 * 1000);
    }
    // Sau khi máy ngủ dậy, thử lại những kênh đang mất kết nối.
    powerMonitor.on('resume', () => setTimeout(() => {
      for (const [id, l] of live) if (l.status === 'error') load(id);
    }, 4000));
  });
}
