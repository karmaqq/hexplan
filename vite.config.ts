import { defineConfig } from 'vite';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const localModules = /\.local\.ts(?:\?|$)|[/\\]lil-gui[/\\]/i;
const localMarkers = /lil-gui|model-viewer|story-viewer|hexplan-viewer-open|teleport-board|hex:defaults|god-mode|grid-helper|dev-info|showGridHelper|hexplan-local-controls|boardHeightOffset|ghostActive|flyCamera/i;
const devRoot = resolve('dev').replaceAll('\\', '/') + '/';
const productionPolicy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' ipc: http://ipc.localhost; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'";

export default defineConfig(({ command, isPreview }) => {
  const entry = resolve('dev/Dev.local.ts');
  const local = command === 'serve' && !isPreview && existsSync(entry);
  const defaults = resolve('Src/Core/Defaults.json');
  return {
    base: './',
    publicDir: false,
    cacheDir: 'node_modules/.vite-hexplan-game',
    optimizeDeps: { entries: ['index.html'] },
    build: { sourcemap: false, emptyOutDir: true },
    server: {
      host: '127.0.0.1', port: 5173, strictPort: true,
      watch: { ignored: /[/\\](?:src-tauri[/\\]target(?:[/\\]|$)|hex_core[/\\]hex_core\.(?:dll|lib|h)$)/i },
    },
    define: { __LOCAL__: JSON.stringify(local) },
    resolve: { alias: { '#local-tools': local ? entry : resolve('Src/Tools.ts') } },
    plugins: [command === 'serve' && !isPreview && {
      name: 'hexplan-dev-ready',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.method === 'POST' && req.url === '/__hexplan/stop' && req.headers['x-hexplan-dev'] === '1') {
            res.writeHead(204);
            res.end(() => process.exit(0));
            return;
          }
          if (req.method !== 'GET' || req.url !== '/__hexplan/ready') return next();
          res.writeHead(204, { 'x-hexplan-dev': '1' });
          res.end();
        });
      },
    }, local && {
      name: 'hexplan-local-defaults',
      configResolved(config) {
        if (!['127.0.0.1', 'localhost', '::1'].some(host => config.server.host === host)) {
          throw new Error('Yerel geliştirici araçları yalnız bu bilgisayarda çalıştırılabilir.');
        }
      },
      configureServer(server) {
        server.ws.on('hex:defaults', (changes, client) => {
          try {
            const config = JSON.parse(readFileSync(defaults, 'utf8'));
            for (const [path, value] of Object.entries(changes)) {
              const [section, key, ...extra] = path.split('.');
              if (extra.length || !Object.hasOwn(config, section) || !Object.hasOwn(config[section], key)) throw Error();
              const previous = config[section][key];
              if (typeof previous !== typeof value || (typeof value === 'number' && !Number.isFinite(value))) throw Error();
              if (typeof value === 'string' && (key === 'name' ? !value.trim() || value.length > 12 :
                !/^#[0-9a-f]{6}$/i.test(value))) throw Error();
              config[section][key] = value;
            }
            writeFileSync(defaults, JSON.stringify(config, null, 2) + '\n');
            client.send('hex:result', true);
          } catch {
            client.send('hex:result', false);
          }
        });
      },
    }, {
      name: 'hexplan-release',
      apply: 'build',
      enforce: 'post',
      configResolved(config) {
        if (config.build.sourcemap) throw new Error('Dağıtımda kaynak haritası üretilemez.');
      },
      transformIndexHtml() {
        return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: productionPolicy }, injectTo: 'head-prepend' }];
      },
      generateBundle(_, bundle) {
        for (const file of Object.values(bundle)) {
          const localModule = file.type === 'chunk' && Object.keys(file.modules).some(id => localModules.test(id) || id.replaceAll('\\', '/').startsWith(devRoot));
          const content = file.type === 'chunk' ? file.code : file.source;
          if (localModule || localModules.test(file.fileName) || localMarkers.test(file.fileName) ||
              (/\.(?:js|css|html|json|map)$/i.test(file.fileName) && localMarkers.test(content.toString()))) {
            this.error(`Geliştirici araçları dağıtıma giremez: ${file.fileName}`);
          }
        }
      },
    }],
  };
});
