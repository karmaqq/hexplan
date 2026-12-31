import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const hash = text => createHash('sha1').update(text).digest('hex');

export function viewerServer() {
  const drafts = new Map();
  const backups = new Map();
  const target = file => {
    if (!/^Src\/(?:[\w-]+\/)*[\w-]+\.ts$/.test(file) || !existsSync(resolve(file))) throw Error('Yalnız Src altındaki dosyalar düzenlenir.');
    return resolve(file).replaceAll('\\', '/');
  };
  return {
    name: 'hexplan-viewer-editor',
    apply: 'serve',
    enforce: 'pre',
    load(id) { return drafts.get(id); },
    configureServer(server) {
      const refresh = path => server.moduleGraph.getModulesByFile(path)?.forEach(mod => server.moduleGraph.invalidateModule(mod));
      server.middlewares.use((req, res, next) => {
        if (req.method === 'POST' && req.url?.startsWith('/__hexplan/shot?') && req.headers['x-hexplan-dev'] === '1') {
          const name = new URL(req.url, 'http://x').searchParams.get('ad') ?? '';
          const parts = [];
          let size = 0;
          req.on('data', chunk => { size += chunk.length; if (size > 30e6) req.destroy(); else parts.push(chunk); });
          req.on('end', () => {
            const ok = /^[\p{L}\p{N}-]+\.png$/u.test(name);
            if (ok) {
              mkdirSync(resolve('dev/model/shots'), { recursive: true });
              writeFileSync(resolve('dev/model/shots', name), Buffer.concat(parts));
            }
            res.writeHead(ok ? 204 : 400);
            res.end();
          });
          return;
        }
        next();
      });
      server.middlewares.use('/__hexplan/code', async (req, res) => {
        const reply = (status, body) => {
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        try {
          if (req.headers['x-hexplan-dev'] !== '1') return reply(403, {});
          if (req.method === 'GET') {
            const path = target(new URL(req.url, 'http://x').searchParams.get('file'));
            const disk = readFileSync(path, 'utf8');
            return reply(200, { code: drafts.get(path) ?? disk, hash: hash(disk), draft: drafts.has(path), backup: backups.has(path) });
          }
          let raw = '';
          req.setEncoding('utf8');
          for await (const chunk of req) if ((raw += chunk).length > 3e6) throw Error('Dosya çok büyük.');
          const { action, file, code, base } = JSON.parse(raw);
          const path = target(file);
          const disk = readFileSync(path, 'utf8');
          if (action === 'discard') { drafts.forEach((_, key) => refresh(key)); drafts.delete(path); }
          else if (action === 'revert') {
            const last = backups.get(path);
            if (!last || hash(disk) !== last.after) throw Error('Dosya kayıttan sonra değişmiş; geri alınmadı.');
            drafts.delete(path);
            writeFileSync(path, last.before);
            backups.delete(path);
          } else {
            if (hash(disk) !== base) throw Error('Dosya dışarıda değişmiş. Yenile ve tekrar dene.');
            const { parseSync } = await import('vite');
            const { errors } = parseSync(path, code);
            if (errors.length) throw Error('Sözdizimi hatası: ' + errors[0].message);
            if (action === 'draft') drafts.set(path, code);
            else if (action === 'save') {
              mkdirSync(resolve('dev/model/backups'), { recursive: true });
              writeFileSync(resolve('dev/model/backups', Date.now() + '-' + basename(path) + '.bak'), disk);
              backups.set(path, { before: disk, after: hash(code) });
              drafts.delete(path);
              writeFileSync(path, code);
            } else throw Error('Bilinmeyen işlem.');
          }
          refresh(path);
          reply(200, {});
        } catch (error) {
          reply(400, { error: error.message });
        }
      });
    },
  };
}
