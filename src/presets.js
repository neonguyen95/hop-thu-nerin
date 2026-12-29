'use strict';

// Hai kênh của app. `domains`: tên miền được mở bên trong app; liên kết khác chuyển sang trình duyệt.
const T = process.defaultApp ? process.env : {}; // địa chỉ giả chỉ dùng khi chạy thử từ mã nguồn
module.exports = {
  zalo: {
    name: 'Zalo', glyph: 'Z', url: T.HOPTHU_TEST_ZALO || 'https://chat.zalo.me/',
    domains: ['zalo.me', 'zaloapp.com', 'zalo.vn', ...(T.HOPTHU_TEST_ZALO ? ['127.0.0.1'] : [])],
  },
  messenger: {
    name: 'Messenger', glyph: 'M', url: T.HOPTHU_TEST_MESSENGER || 'https://www.facebook.com/messages/',
    domains: ['facebook.com', 'messenger.com', 'fbsbx.com', 'meta.com', ...(T.HOPTHU_TEST_MESSENGER ? ['127.0.0.1'] : [])],
  },
};
