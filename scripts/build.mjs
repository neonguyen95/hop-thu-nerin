// Đóng gói HopThu.app cho Mac chip Apple.
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const [out] = await packager({
  dir: '.', out: 'dist', overwrite: true, platform: 'darwin', arch: 'arm64', asar: true, prune: true,
  name: 'HopThu', icon: 'assets/icon.icns',
  appBundleId: 'vn.hung.hopthu', appCategoryType: 'public.app-category.social-networking',
  ignore: [/^\/node_modules($|\/)/, /^\/dist($|\/)/, /^\/scripts($|\/)/, /^\/(test|\.github)($|\/)/, /^\/README\.md$/],
  extendInfo: {
    CFBundleDisplayName: 'Hộp Thư Nerin',
    NSCameraUsageDescription: 'Hộp Thư dùng camera khi bạn gọi video.',
    NSMicrophoneUsageDescription: 'Hộp Thư dùng micro khi bạn gọi thoại, gọi video hoặc gửi tin nhắn thoại.',
    NSAudioCaptureUsageDescription: 'Hộp Thư dùng âm thanh máy khi bạn chia sẻ màn hình kèm tiếng.',
  },
});
const app = path.join(out, 'HopThu.app');
// Chữ ký ad-hoc: chip Apple bắt buộc app phải có chữ ký mới chạy.
if (process.platform === 'darwin') execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
else if (process.env.RCODESIGN) execFileSync(process.env.RCODESIGN, ['sign', app], { stdio: 'inherit' });
console.log('Xong: ' + app);
