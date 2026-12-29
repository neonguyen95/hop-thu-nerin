'use strict';

/** Đọc số tin chưa đọc từ tiêu đề trang, ví dụ "(3) Messenger" hoặc "3 notifications". */
function countFromTitle(title) {
  const t = String(title || '');
  const m = t.match(/^\s*[([](\d{1,4})\+?[)\]]/) ||
    t.match(/[([](\d{1,4})\+?[)\]]\s*$/) ||
    t.match(/^\s*(\d{1,4})\+?\s+(?:notifications?|unread|new|messages?|thông báo|tin nhắn|tin mới)/i);
  return m ? parseInt(m[1], 10) : 0;
}

function parse(url) {
  try { return new URL(url); } catch { return null; }
}

function hostAllowed(url, domains) {
  const u = parse(url);
  if (!u || !/^(https?|blob):$/.test(u.protocol)) return false;
  const host = u.protocol === 'blob:' ? (parse(u.pathname) || {}).hostname : u.hostname;
  return !!host && domains.some((d) => host === d || host.endsWith('.' + d));
}

/** Bỏ lớp chuyển hướng l.facebook.com / l.instagram.com để mở thẳng liên kết thật. */
function unwrapLink(url) {
  const u = parse(url);
  if (u && /^lm?\.(facebook|instagram|messenger)\.com$/.test(u.hostname)) {
    const real = u.searchParams.get('u');
    if (real && /^https?:\/\//i.test(real)) return real;
  }
  return url;
}

module.exports = { countFromTitle, hostAllowed, unwrapLink };
