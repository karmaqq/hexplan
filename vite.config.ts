import { defineConfig } from 'vite';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig(({ command, isPreview }) => {
  const entry = resolve('Src/Dev.local.ts');
  const local = command === 'serve' && !isPreview && existsSync(entry);
  const defaults = resolve('Src/Core/Defaults.json');
  return {
    base: './',
    build: { sourcemap: false, emptyOutDir: true },
    server: { host: '127.0.0.1', port: 5173, strictPort: true },
    define: { __LOCAL__: JSON.stringify(local) },
    resolve: { alias: { '#local-tools': local ? entry : resolve('Src/Tools.ts') } },
    plugins: [{
      name: 'hexplan-local',
      configureServer(server) {
        if (!local) return;
        server.ws.on('hex:defaults', (changes, client) => {
          try {
            const config = JSON.parse(readFileSync(defaults, 'utf8'));
            for (const [path, value] of Object.entries(changes)) {
              const [section, key, ...extra] = path.split('.');
              if (extra.length || !Object.hasOwn(config, section) || !Object.hasOwn(config[section], key)) throw Error();
              const previous = config[section][key];
              if (typeof previous !== typeof value || (typeof value === 'number' && !Number.isFinite(value))) throw Error();
              if (typeof value === 'string' && (key === 'name' ? !value.trim() || value.length > 12 :
                key === 'crosshairStyle' ? !['halka','nokta','artı'].includes(value) : !/^#[0-9a-f]{6}$/i.test(value))) throw Error();
              config[section][key] = value;
            }
            writeFileSync(defaults, JSON.stringify(config, null, 2) + '\n');
            client.send('hex:result', true);
          } catch {
            client.send('hex:result', false);
          }
        });
      },
      generateBundle(_, bundle) {
        for (const file of Object.values(bundle)) {
          if (file.type !== 'chunk') continue;
          if (Object.keys(file.modules).some(id => /(?:Dev|ModelViewer)\.local\.ts|lil-gui/.test(id)) ||
              /teleport-board|hex:defaults|god-mode|grid-helper|dev-info|showGridHelper|hexplan-local-controls|boardHeightOffset|ghostActive|flyCamera/.test(file.code)) {
            this.error('Geliştirici araçları dağıtıma giremez.');
          }
        }
      },
    }],
  };
});
