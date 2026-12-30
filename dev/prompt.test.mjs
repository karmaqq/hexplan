import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { editPrompt, listPrompts, syncPrompts } from './prompt.mjs';

function fixture(t) {
  const temp = realpathSync(tmpdir());
  const root = realpathSync(mkdtempSync(join(temp, 'hexplan-prompts-')));
  assert.equal(dirname(root), temp);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['Src/Rooms', 'Src/Core', 'hex_core', 'dev']) mkdirSync(join(root, dir), { recursive: true });
  return root;
}

test('oyun kataloğunda kategori, konum ve dinamik metin', () => {
  const list = listPrompts();
  const examples = {
    'Devam et': 'Menü ve ayarlar',
    'Kapı': 'Etkileşimler',
    Odun: 'Eşyalar ve envanter',
    'İlk adımlar': 'Görevler ve öğretici',
    'Mühür · [] yük kaldı': 'Oyun içi bildirimler',
    Merkez: 'Odalar ve cihazlar',
    'Gölgenin hafızası': 'Notlar ve kitaplar',
    '[]: Burası tanıdık geldi.': 'Hikâye ve sinematikler',
    'Eşyalarını []. odada bulabilirsin': 'Ölüm ve yeniden doğma',
    'Oyun yükleniyor…': 'Açılış ve yükleme',
  };
  for (const [text, category] of Object.entries(examples)) {
    const entry = list.find(item => item.text === text && item.category === category);
    assert.ok(entry, text);
    assert.ok(entry.locations.every(location => location.file && location.line > 0));
  }
  for (const text of ['app container bulunamadı', 'Kapı kuralı eksik:', 'Kayıt okunamadı', '6 kapılı nötr çıkış', 'Pirana sürüsü']) {
    assert.ok(!list.some(entry => entry.text === text), text);
  }
});

test('yeni arayüzü kaynaktan bulur ve değişkenli metinleri güvenli düzenler', t => {
  const root = fixture(t);
  const file = join(root, 'Src/Rooms/Room42.ts');
  const original = [
    "console.warn('İç hata');",
    "const label = ready === 'oyunDurumu' ? 'On' : 'Off';",
    'sign.textContent = label;',
    "card.replaceChildren('Eşyalarını ', number, '. odada bulabilirsin');",
    'showNotice(`İlerleme ${current} / ${total}`);',
    'card.innerHTML = `<p aria-label="Açıklama">Selam</p><i class="${className}">Oda ${room}</i>`;',
    'panel.innerHTML = "<button title=\\"Kapı\\">Gir</button>";',
  ].join('\n');
  assert.deepEqual(listPrompts(root), []);
  writeFileSync(file, original);
  const list = listPrompts(root);
  const entry = text => list.find(item => item.text === text);
  assert.ok(entry('On'));
  assert.ok(entry('Off'));
  assert.ok(!entry('İç hata'));
  assert.ok(!entry('oyunDurumu'));

  const lost = entry('Eşyalarını []. odada bulabilirsin');
  assert.throws(() => editPrompt(root, lost.key, 'Eşyalarını burada bulabilirsin'), /Değer yerlerini/);
  assert.equal(readFileSync(file, 'utf8'), original);
  editPrompt(root, lost.key, 'Sandığın [] numaralı odada.');
  assert.match(readFileSync(file, 'utf8'), /replaceChildren\("Sandığın ", number, " numaralı odada\."\)/);

  const notice = entry('İlerleme [1] / [2]');
  assert.throws(() => editPrompt(root, notice.key, '[2] üzerinden [1]'), /Değer yerlerini/);
  editPrompt(root, notice.key, 'Toplanan [1] / [2]');
  assert.match(readFileSync(file, 'utf8'), /Toplanan \$\{current\} \/ \$\{total\}/);

  editPrompt(root, entry('Açıklama').key, 'aç & "kapat"');
  assert.match(readFileSync(file, 'utf8'), /aria-label="aç &amp; &quot;kapat&quot;"/);
  editPrompt(root, entry('Oda []').key, '[] numaralı <oda>');
  assert.match(readFileSync(file, 'utf8'), /\$\{room\} numaralı &lt;oda&gt;/);
  editPrompt(root, entry('Kapı').key, 'Geçit');
  assert.ok(readFileSync(file, 'utf8').includes('title=\\"Geçit\\"'));
  const doc = join(root, 'dev/prompt.md');
  writeFileSync(doc, readFileSync(doc, 'utf8').replace('\nSelam\n', '\nmerhaba <oda>\n'));
  syncPrompts(root);
  assert.match(readFileSync(file, 'utf8'), /merhaba &lt;oda&gt;/);
  assert.ok(listPrompts(root).some(item => item.text === 'merhaba <oda>'));
});

test('Blood oda adını ve kapı koşulunu düzenler, oda açıklamasını atlar', t => {
  const root = fixture(t);
  const file = join(root, 'hex_core/data.blood');
  writeFileSync(file, [
    'pub const ROOM_DEFS_JSON: str = """',
    '[{"id":0,"label":"Merkez","note":"Panel açıklaması"}]',
    '""";',
    'pub const RULES_JSON: str = """',
    '{"guc":{"manual":"Güç ver"}}',
    '""";',
  ].join('\n'));
  const [rule, room] = listPrompts(root);
  assert.equal(rule.text, 'Güç ver');
  assert.equal(room.text, 'Merkez');
  editPrompt(root, room.key, 'ana "oda"');
  assert.deepEqual(listPrompts(root).map(item => item.text), ['Güç ver', 'ana "oda"']);
  assert.match(readFileSync(file, 'utf8'), /"note":"Panel açıklaması"/);
});
