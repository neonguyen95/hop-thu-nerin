'use strict';

// Kho giao diện. Thêm một giao diện mới = thêm một mục vào đây.
//   ui:   màu của khung app
//   page: màu phủ lên trang Zalo và Messenger; null = giữ màu gốc của trang
//         accentHue: sắc độ (0-360) thay cho màu xanh dương của hai trang
module.exports = [
  {
    id: 'nerin-meta',
    name: 'Nerin Meta',
    note: 'Xám đen, ánh xanh logo Nerin.',
    ui: { base: '#08090A', panel: '#1B1D1E', raised: '#2A2D2E', glow: '#1F5547', line: '#3B4A46', ink: '#F1F5F3', soft: '#9FAAA6', accent: '#4FC09C', onAccent: '#06120E', logoA: '#2F8068', logoB: '#5BB496' },
    page: { background: '#14181A', text: '#E9EFEC', accentHue: 161 },
  },
  {
    id: 'goc',
    name: 'Màu gốc',
    note: 'Khung xám đen, Zalo và Messenger giữ màu của họ. Chọn khi một trang hiển thị sai màu.',
    ui: { base: '#0C0D0E', panel: '#1C1E20', raised: '#2B2E30', glow: '#2B2E30', line: '#3A3E41', ink: '#F1F3F4', soft: '#A3A9AD', accent: '#D5DBDE', onAccent: '#0C0D0E', logoA: '#2F8068', logoB: '#5BB496' },
    page: null,
  },
];
