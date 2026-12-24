// Proje kökünde bir kez çalıştır:  node kur.mjs
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const run = (cmd) => execSync(cmd, { stdio: 'inherit' });
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const writeJson = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const createIfMissing = (p, text) => existsSync(p) || writeFileSync(p, text);

if (!existsSync('index.html') || !existsSync('src/main.ts')) {
  console.error('index.html ve src/main.ts bulunamadı. Betiği proje kökünde çalıştır.');
  process.exit(1);
}

/* package.json: var olanı koru, betikleri ekle */
const pkg = existsSync('package.json') ? readJson('package.json') : { name: 'hexplan', version: '0.1.0', private: true };
pkg.type = 'module';
pkg.scripts = {
  ...pkg.scripts,
  dev: 'vite --open',
  web: 'vite',
  build: 'vite build',
  preview: 'vite preview --open',
  deploy: 'vite build && npx --yes netlify-cli deploy --prod --dir=dist',
  desktop: 'tauri dev',
  exe: 'tauri build --no-bundle',
  oyna: 'tauri build --no-bundle && start "" src-tauri\\target\\release\\app.exe',
  kurulum: 'tauri build --bundles nsis',
};
writeJson('package.json', pkg);

createIfMissing('vite.config.ts', `import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
});
`);
createIfMissing('tsconfig.json', JSON.stringify({
  compilerOptions: {
    target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler',
    lib: ['ES2022', 'DOM'], strict: true, noEmit: true, skipLibCheck: true,
  },
  include: ['src'],
}, null, 2) + '\n');
createIfMissing('.gitignore', 'node_modules\ndist\nsrc-tauri/target\n');

/* VS Code düğmeleri: alt çubuk (actboy168.tasks eklentisi) ve Görev Çalıştır menüsü */
const task = (label, script, extra = {}) => ({
  label, type: 'shell', command: `npm run ${script}`, problemMatcher: [], ...extra,
});
mkdirSync('.vscode', { recursive: true });
createIfMissing('.vscode/tasks.json', JSON.stringify({
  version: '2.0.0',
  tasks: [
    task('$(globe) Tarayıcı', 'dev'),
    task('$(play) Oyna', 'oyna', { group: { kind: 'build', isDefault: true } }),
    task('$(tools) Exe', 'exe'),
    task('$(package) Kurulum', 'kurulum'),
    task('$(cloud-upload) Yayınla', 'deploy'),
  ],
}, null, 2) + '\n');
createIfMissing('.vscode/extensions.json',
  JSON.stringify({ recommendations: ['actboy168.tasks'] }, null, 2) + '\n');

run('npm install three lil-gui @dimforge/rapier3d-compat');
run('npm install -D vite typescript @types/three @tauri-apps/cli');

/* Tauri iskeleti (ikonlar dahil) */
if (!existsSync('src-tauri')) {
  run('npx tauri init --ci --app-name Hexplan --window-title Hexplan --frontend-dist ../dist ' +
      '--dev-url http://localhost:5173 --before-dev-command "npm run web" --before-build-command "npm run build"');
  const path = 'src-tauri/tauri.conf.json';
  const conf = readJson(path);
  conf.identifier = 'com.hexplan.game'; // varsayılan kimlikle exe derlenmez
  Object.assign(conf.app.windows[0], { width: 1280, height: 720 });
  writeJson(path, conf);
}

console.log('\nHazır:  npm run dev | npm run oyna | npm run exe | npm run kurulum | npm run deploy');