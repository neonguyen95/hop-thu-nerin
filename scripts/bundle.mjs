// Gộp Dark Reader vào preload của kênh (preload trong sandbox không tự nạp được thư viện).
import esbuild from 'esbuild';
import fs from 'node:fs';

const FROM = 'const hsl = rgbToHSL(rgb);\n    const pole = poleColor == null';
// Đổi xanh dương của Zalo và Messenger sang màu nhấn của giao diện đang chọn.
const TO = `const hsl = rgbToHSL(rgb);
    if (theme.accentHue != null && hsl.s > 0.24 && hsl.h >= 190 && hsl.h <= 262) { hsl.h = theme.accentHue; hsl.s *= 0.62; if (modifyHSL === modifyBgHSL && hsl.l < 0.7) hsl.l *= 0.62; }
    const pole = poleColor == null`;

await esbuild.build({
  entryPoints: ['src/channel/preload.js'], outfile: 'src/channel/preload.built.js',
  bundle: true, minify: true, format: 'cjs', platform: 'browser', target: 'chrome130', external: ['electron'], legalComments: 'eof',
  plugins: [{ name: 'accent', setup(b) {
    b.onResolve({ filter: /^darkreader$/ }, () => ({ path: fs.realpathSync('node_modules/darkreader/darkreader.mjs') }));
    b.onLoad({ filter: /darkreader\.mjs$/ }, (a) => {
      const src = fs.readFileSync(a.path, 'utf8').replace(/\r\n/g, '\n');
      const keys = '    "mode",\n    "brightness",';
      if (!src.includes(FROM) || !src.includes(keys)) throw new Error('Dark Reader đã đổi mã nguồn, cần sửa scripts/bundle.mjs');
      return { contents: src.replace(FROM, TO).replace(keys, '    "accentHue",\n' + keys), loader: 'js' };
    });
  } }],
});
