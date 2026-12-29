# Hộp Thư Nerin

App macOS gộp Zalo và Messenger vào một cửa sổ. Dành cho Mac chip Apple, macOS 13 trở lên.

## Cài đặt

1. Tải `HopThu-mac-arm64.zip`, giải nén, kéo `HopThu.app` vào Applications (thay bản cũ nếu có, tài khoản vẫn được giữ).
2. Lần đầu mở, macOS sẽ chặn. Vào Cài đặt hệ thống > Quyền riêng tư & Bảo mật, bấm "Vẫn mở".

## Phím tắt

| Phím | Việc |
| --- | --- |
| ⌃⌥M | Hiện hoặc ẩn app từ bất cứ đâu |
| ⌘1, ⌘2 | Zalo, Messenger |
| ⌘D | Chia đôi màn hình |
| ⌘T | Kho giao diện |
| ⌘R | Tải lại |
| ⌘+ ⌘- ⌘0 | Cỡ chữ |

## Phát hành bản mới

Tăng `version` trong `package.json` rồi đưa vào nhánh `main`. GitHub Actions chạy kiểm tra trên Mac, đóng gói, ký và phát hành. App đang cài tự tải bản mới.

- Repo cần có secret `UPDATE_SIGNING_KEY` (khoá riêng Ed25519, dạng PEM). Khoá công khai nằm trong `src/update-core.js`.
- `minShell` là bản cài tối thiểu nhận được OTA. Chỉ tăng khi đổi phiên bản Electron, quyền của macOS, `src/boot.js` hoặc icon trong `.app`; khi đó người dùng cần cài lại app một lần.
- Thêm giao diện mới: thêm một mục vào `src/themes.js`.

## Chạy từ mã nguồn

Cần Node.js 22.12 trở lên: `npm run setup`, `npm start`, `npm test`, `npm run build`.

Dữ liệu đăng nhập nằm trên máy, tại `~/Library/Application Support/HopThu`. App không có server riêng.
