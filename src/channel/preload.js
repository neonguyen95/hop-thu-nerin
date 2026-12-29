'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const DarkReader = require('darkreader');

// ---- Phủ màu giao diện lên trang ----
// Không phủ trang đăng nhập: mã QR đảo màu sẽ không quét được.
const skinnable = () => /^(chat\.zalo\.me|127\.0\.0\.1)$/.test(location.hostname) ||
  (/(^|\.)facebook\.com$/.test(location.hostname) && /^\/messages(\/|$)/.test(location.pathname));

DarkReader.setFetchMethod(async (url) => {
  const css = await ipcRenderer.invoke('channel:css', String(url));
  return new Response(css, { headers: { 'content-type': 'text/css' } });
});
function applySkin(page) {
  try {
    if (!page || !skinnable()) return DarkReader.disable();
    DarkReader.enable({
      mode: 1, brightness: 100, contrast: 100, sepia: 0,
      darkSchemeBackgroundColor: page.background, darkSchemeTextColor: page.text,
      accentHue: page.accentHue,
    });
  } catch (e) { console.error('Không phủ được màu:', e); }
}
let skin = ipcRenderer.sendSync('channel:skin');
ipcRenderer.on('channel:skin', (_e, page) => { skin = page; applySkin(skin); });
const start = () => applySkin(skin);
if (document.documentElement) start();
else new MutationObserver((_m, o) => { if (document.documentElement) { o.disconnect(); start(); } }).observe(document, { childList: true });


// Chuyển thông báo của trang web sang app, để bấm vào thì mở đúng kênh
// và để chế độ "Không làm phiền" có tác dụng. Không đọc nội dung chat.
const send = (type, data) => ipcRenderer.send('channel:event', type, data);
const listen = (fn) => { ipcRenderer.on('channel:notif', (_e, id, type) => fn(id, type)); };

contextBridge.executeInMainWorld({
  args: [send, listen],
  func: (send, listen) => {
    const live = new Map();
    let next = 1;
    const str = (v) => (v == null ? '' : String(v));

    class AppNotification extends EventTarget {
      constructor(title, options = {}) {
        super();
        const o = options || {};
        this.title = str(title);
        this.body = str(o.body);
        this.tag = str(o.tag);
        this.icon = str(o.icon);
        this.data = o.data === undefined ? null : o.data;
        this.silent = !!o.silent;
        this.onclick = this.onclose = this.onshow = this.onerror = null;
        this._id = next++;
        live.set(this._id, this);
        if (live.size > 100) live.delete(live.keys().next().value);
        send('notify', { id: this._id, title: this.title, body: this.body, tag: this.tag, silent: this.silent });
        setTimeout(() => this._fire('show'), 0);
      }
      _fire(type) {
        const e = new Event(type, { cancelable: true });
        try { if (typeof this['on' + type] === 'function') this['on' + type](e); } catch (err) { console.error(err); }
        this.dispatchEvent(e);
      }
      close() {
        if (!live.delete(this._id)) return;
        send('notify-close', { id: this._id });
        this._fire('close');
      }
      static get permission() { return 'granted'; }
      static get maxActions() { return 0; }
      static requestPermission(cb) {
        if (typeof cb === 'function') cb('granted');
        return Promise.resolve('granted');
      }
    }
    listen((id, type) => { const n = live.get(id); if (n) n._fire(type); });

    Object.defineProperty(window, 'Notification', { value: AppNotification, configurable: true, writable: true });
    if (window.ServiceWorkerRegistration) {
      ServiceWorkerRegistration.prototype.showNotification = function (title, options) {
        new AppNotification(title, options);
        return Promise.resolve();
      };
      ServiceWorkerRegistration.prototype.getNotifications = () => Promise.resolve([]);
    }
    navigator.setAppBadge = (n) => { send('badge', n === undefined ? 1 : Number(n) || 0); return Promise.resolve(); };
    navigator.clearAppBadge = () => { send('badge', 0); return Promise.resolve(); };
  },
});
