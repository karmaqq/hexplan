const WIDTH = 1180;
const HEIGHT = 720;
const SOIL = 468;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const number = new Intl.NumberFormat('tr-TR');
const collator = new Intl.Collator('tr', { numeric: true });
const tierColor = { key: '#f6cf79', linked: '#7fdbac', tip: '#a1bbc1' };
const tierName = { key: 'Anahtar dosya', linked: 'Bağlayıcı dosya', tip: 'Uç dosya' };
const labels = { Core: 'Çekirdek', Player: 'Oyuncu', Rooms: 'Odalar', UI: 'Arayüz', Story: 'Hikâye' };
const canopyOrder = ['Rooms', 'Player', 'Core', 'UI', 'Story', 'Oyun araçları', 'Panel araçları', 'Proje girişi'];
const trunkPoints = { 'index.html': [590, 432], 'Src/Core/App.ts': [590, 337] };
const groupName = name => labels[name] ?? name;
const bound = (value, lower, upper) => Math.min(upper, Math.max(lower, value));
const fold = value => value.toLocaleLowerCase('tr-TR').replaceAll('ı', 'i');

function positionTree(nodes) {
  const points = new Map();
  const groups = new Map();
  for (const node of nodes) {
    const trunk = trunkPoints[node.id];
    if (trunk) {
      points.set(node.id, { x: trunk[0], y: trunk[1], node });
      continue;
    }
    const key = node.zone + '/' + node.group;
    const group = groups.get(key) ?? { zone: node.zone, label: node.group, nodes: [] };
    group.nodes.push(node);
    groups.set(key, group);
  }
  const order = label => {
    const index = canopyOrder.indexOf(label);
    return index < 0 ? canopyOrder.length : index;
  };
  const branches = [...groups.values()].filter(group => group.zone === 'branch')
    .sort((a, b) => order(a.label) - order(b.label) || collator.compare(a.label, b.label));
  const roots = [...groups.values()].filter(group => group.zone === 'root')
    .sort((a, b) => collator.compare(a.label, b.label));
  const topCount = Math.ceil(branches.length / 2);
  const rows = [branches.slice(0, topCount), branches.slice(topCount), roots];
  rows.forEach((row, rowIndex) => row.forEach((group, i) => {
    const span = WIDTH - 138;
    const cell = span / row.length;
    const x = 69 + cell * (i + .5);
    const arch = Math.abs(x - WIDTH / 2) * .085;
    const y = rowIndex === 0 ? 133 + arch : rowIndex === 1 ? 268 + arch : 560 + arch * .77;
    const rx = Math.min(cell * .42, 34 + Math.sqrt(group.nodes.length) * 16);
    const ry = Math.min(rowIndex === 2 ? 35 : 49, 20 + Math.sqrt(group.nodes.length) * 7);
    Object.assign(group, { x, y, rx, ry, anchor: rowIndex === 2 ? y - ry : y + 26 });
    group.nodes.sort((a, b) => b.score - a.score || collator.compare(a.id, b.id));
    group.nodes.forEach((node, n) => {
      const r = Math.sqrt(n / group.nodes.length);
      const angle = n * GOLDEN_ANGLE + i * .54;
      points.set(node.id, { x: x + Math.cos(angle) * r * rx, y: y + Math.sin(angle) * r * ry, node, group });
    });
  }));
  return { points, groups: [...branches, ...roots] };
}

function curve(ctx, x, y, cx1, cy1, cx2, cy2, endX, endY, color, width) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(cx1, cy1, cx2, cy2, endX, endY);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function backdrop(ctx, groups, points) {
  const sky = ctx.createRadialGradient(590, 245, 38, 590, 245, 650);
  sky.addColorStop(0, '#234034');
  sky.addColorStop(.65, '#11271f');
  sky.addColorStop(1, '#0b1b18');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const ground = ctx.createLinearGradient(0, SOIL, 0, HEIGHT);
  ground.addColorStop(0, '#302a20');
  ground.addColorStop(1, '#181a17');
  ctx.beginPath();
  ctx.moveTo(0, SOIL);
  ctx.bezierCurveTo(294, SOIL + 6, 740, SOIL - 16, WIDTH, SOIL);
  ctx.lineTo(WIDTH, HEIGHT);
  ctx.lineTo(0, HEIGHT);
  ctx.closePath();
  ctx.fillStyle = ground;
  ctx.fill();
  curve(ctx, 0, SOIL, 294, SOIL + 6, 740, SOIL - 16, WIDTH, SOIL, '#719374', 1.3);
  ctx.lineCap = 'round';
  for (let i = 0; i < 66; i++) {
    const x = (i * 137.9) % WIDTH;
    const y = SOIL + 15 + (i * 61.3) % 230;
    curve(ctx, x, y, x + 2, y - 2, x + 5, y + 1, x + 6 + i % 8, y - 2, '#9b845438', .9);
  }

  curve(ctx, 590, SOIL + 24, 566, 414, 608, 339, 590, 289, '#604d38', 34);
  curve(ctx, 585, SOIL + 18, 569, 409, 603, 334, 584, 278, '#a182544c', 6);
  for (const group of groups) {
    const { zone, x, y, rx, ry, anchor, nodes } = group;
    const root = zone === 'root';
    const tint = root ? '#a88352' : '#88bd90';
    ctx.beginPath();
    ctx.ellipse(x, y, rx + 16, ry + 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = root ? '#a8835211' : '#748f6b17';
    ctx.fill();
    curve(ctx, 590, root ? SOIL : 330 + Math.abs(x - 590) * .12,
      590 + (x - 590) * .18, root ? SOIL + 60 : 302,
      x, root ? SOIL + 22 : anchor + 60, x, anchor, tint + '75', 2 + Math.sqrt(nodes.length) * 1.35);
    for (const node of nodes) {
      const point = points.get(node.id);
      curve(ctx, x, anchor, x, (anchor + point.y) / 2, point.x, (anchor + point.y) / 2,
        point.x, point.y, tint + '60', node.tier === 'key' ? 1.6 : .8);
    }
  }
  ctx.textBaseline = 'middle';
  ctx.font = '600 11px Segoe UI, sans-serif';
  ctx.fillStyle = '#b0c5ae';
  ctx.textAlign = 'left';
  ctx.fillText('DALLAR', 21, SOIL - 13);
  ctx.fillStyle = '#d1b487';
  ctx.fillText('KÖKLER', 21, SOIL + 16);
}

function marker(ctx, point, active, highlighted, visible) {
  const { x, y, node } = point;
  const color = tierColor[node.tier];
  const radius = active ? 9 : node.tier === 'key' ? 6.4 : node.tier === 'linked' ? 4.8 : 3.5;
  ctx.save();
  ctx.globalAlpha = visible || active || highlighted ? 1 : .17;
  ctx.beginPath();
  if (active || highlighted) {
    ctx.arc(x, y, radius + 4, 0, 2 * Math.PI);
    ctx.fillStyle = '#deeed631';
    ctx.fill();
    ctx.beginPath();
  }
  if (node.tier === 'key') {
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius, y);
    ctx.lineTo(x, y + radius);
    ctx.lineTo(x - radius, y);
    ctx.closePath();
  } else {
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
  }
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

export function createDependencyView(dialog, { load, openFile }) {
  const get = id => dialog.querySelector('#dependency-' + id);
  const canvas = get('canvas');
  const ctx = canvas.getContext('2d');
  const stage = get('stage');
  const tooltip = get('hover');
  const status = get('status');
  const search = get('search');
  const zones = get('zones');
  const list = get('files');
  const detail = get('detail');
  let data, signature = '', tree, selected = null, hover = null, working = null, touchStart;
  let byId = new Map(), connected = [], matches = new Set();
  let zoom = 1, panX = 0, panY = 0, frame = 0, transform = { x: 0, y: 0, scale: 1 };
  let timer;

  function draw() {
    frame = 0;
    if (!dialog.open || !tree || !ctx) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const rw = Math.round(width * dpr), rh = Math.round(height * dpr);
    if (canvas.width !== rw || canvas.height !== rh) {
      canvas.width = rw;
      canvas.height = rh;
    }
    const base = Math.min(width / WIDTH, height / HEIGHT);
    transform = {
      x: (width - WIDTH * base * zoom) / 2 + panX,
      y: (height - HEIGHT * base * zoom) / 2 + panY,
      scale: base * zoom,
    };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.scale, transform.scale);
    backdrop(ctx, tree.groups, tree.points);
    const highlighted = new Set();
    for (const edge of connected) {
      const outgoing = edge.from === selected;
      const id = outgoing ? edge.to : edge.from;
      const start = tree.points.get(edge.from), end = tree.points.get(edge.to);
      if (!start || !end) continue;
      highlighted.add(id);
      const middle = (start.y + end.y) * .5;
      curve(ctx, start.x, start.y, start.x, middle, end.x, middle, end.x, end.y,
        outgoing ? '#63d6d47b' : '#ffaf8794', edge.kinds.every(kind => kind === 'Tür') ? .9 : 1.45);
    }
    for (const [id, point] of tree.points) marker(ctx, point, selected === id, highlighted.has(id) || hover === id, matches.has(id));
    ctx.font = '600 13px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    for (const group of tree.groups) {
      ctx.fillStyle = group.zone === 'root' ? '#e3c89e' : '#d0ead6';
      const y = group.zone === 'root' ? group.y + group.ry + 13 : group.y - group.ry - 10;
      ctx.fillText(groupName(group.label) + ' · ' + group.nodes.length, group.x, y);
    }
    const app = tree.points.get('Src/Core/App.ts');
    const entry = tree.points.get('index.html');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4e4bf';
    if (app) ctx.fillText('App.ts', app.x + 15, app.y);
    if (entry) ctx.fillText('index.html', entry.x + 15, entry.y);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function choose(id, showInList = true) {
    if (!byId.has(id)) return;
    selected = id;
    connected = data.edges.filter(edge => edge.from === id || edge.to === id);
    updateList();
    if (showInList) list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    updateDetails();
    schedule();
  }

  function updateList() {
    const words = fold(search.value.trim()).split(/\s+/).filter(Boolean);
    const zone = zones.value;
    const files = data.nodes.filter(node => {
      const title = fold([node.id, node.group, groupName(node.group), tierName[node.tier], node.zone === 'root' ? 'kök' : 'dal'].join(' '));
      return (!zone || node.zone === zone) && words.every(word => title.includes(word));
    }).sort((a, b) => b.score - a.score || collator.compare(a.id, b.id));
    matches = new Set(files.map(file => file.id));
    const scroll = list.scrollTop;
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.node : null;
    const buttons = files.map(node => {
      const button = element('button');
      button.type = 'button';
      button.title = node.id;
      button.dataset.node = node.id;
      button.setAttribute('aria-pressed', String(node.id === selected));
      button.append(element('strong', node.name), element('span', number.format(node.score)));
      return button;
    });
    list.replaceChildren(...(buttons.length ? buttons : [element('p', 'Eşleşen dosya yok.', 'muted')]));
    list.scrollTop = scroll;
    if (focused) buttons.find(button => button.dataset.node === focused)?.focus({ preventScroll: true });
  }

  function relations(title, edges, target) {
    const section = element('details');
    section.open = true;
    section.append(element('summary', title + ' · ' + number.format(edges.length)));
    const rows = element('div', undefined, 'dependency-links');
    for (const edge of edges) {
      const node = byId.get(edge[target]);
      const kind = edge.kinds.join(', ');
      const button = element('button');
      button.type = 'button';
      button.dataset.node = node.id;
      button.title = node.id + ' · ' + kind;
      button.append(element('strong', node.name), element('span', kind));
      rows.append(button);
    }
    if (!edges.length) rows.append(element('p', 'Yerel dosya bağlantısı yok.'));
    section.append(rows);
    return section;
  }

  function updateDetails() {
    const node = byId.get(selected);
    detail.replaceChildren();
    if (!node) return;
    const metrics = element('dl', undefined, 'dependency-metrics');
    for (const [key, value] of [['Kaynak satırı', node.lines], ['Kullandığı', node.outgoing], ['Kullanan', node.incoming],
      ['Girişten uzaklık', node.depth ?? '—']]) {
      const cell = element('div');
      cell.append(element('dt', key), element('dd', typeof value === 'number' ? number.format(value) : value));
      metrics.append(cell);
    }
    const open = element('button', 'VS Code’da aç', 'mini main');
    open.type = 'button';
    open.addEventListener('click', () => openFile(node.id));
    detail.append(element('h3', node.name), element('p', node.id, 'dependency-path'),
      element('p', tierName[node.tier] + ' · ' + number.format(node.score) + '/100', 'dependency-score'), open, metrics,
      relations('Kullandığı dosyalar', connected.filter(edge => edge.from === node.id), 'to'),
      relations('Kullanan dosyalar', connected.filter(edge => edge.to === node.id), 'from'));
    if (node.chain.length > 1) {
      const chain = element('details');
      const steps = element('ol', undefined, 'dependency-chain');
      for (const file of node.chain) {
        const item = element('li');
        const button = element('button', byId.get(file).name, 'mini');
        button.type = 'button';
        button.dataset.node = file;
        button.title = file;
        if (file === node.id) button.setAttribute('aria-current', 'true');
        item.append(button);
        steps.append(item);
      }
      chain.append(element('summary', 'Girişten gelen zincir'), steps);
      detail.append(chain);
    }
    if (node.external.length) {
      const packages = element('details');
      packages.append(element('summary', 'Harici paketler · ' + number.format(node.external.length)), element('p', node.external.join(', ')));
      detail.append(packages);
    }
    if (node.partial) detail.append(element('p', 'Bu dosya tam çözümlenemedi.', 'warn'));
    if (node.unresolved.length) {
      const paths = element('details');
      paths.append(element('summary', 'Çözümlenemeyen yollar · ' + number.format(node.unresolved.length)),
        element('p', node.unresolved.join(', ')));
      detail.append(paths);
    }
    if (node.dynamic) detail.append(element('p', number.format(node.dynamic) + ' dinamik yol çalışma sırasında belirleniyor.', 'muted'));
  }

  function hit(event) {
    if (!tree) return null;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left - transform.x) / transform.scale;
    const y = (event.clientY - rect.top - transform.y) / transform.scale;
    let closest = null, distance = Math.max(8, 11 / transform.scale);
    for (const [id, point] of tree.points) {
      if (!matches.has(id)) continue;
      const d = Math.hypot(point.x - x, point.y - y);
      if (d < distance) { closest = point.node; distance = d; }
    }
    return closest;
  }

  function adjustZoom(multiplier, x, y) {
    const next = bound(zoom * multiplier, .8, 4);
    if (x !== undefined) {
      const cx = canvas.clientWidth / 2, cy = canvas.clientHeight / 2;
      panX = x - cx + (panX + cx - x) * next / zoom;
      panY = y - cy + (panY + cy - y) * next / zoom;
    }
    zoom = next;
    schedule();
  }

  function fit() {
    zoom = 1;
    panX = panY = 0;
    schedule();
  }

  function refresh(silent = false) {
    if (working) return working;
    if (!silent) {
      get('refresh').disabled = true;
      status.hidden = false;
      status.textContent = 'Bağımlılıklar taranıyor…';
    }
    working = (async () => {
      try {
        const next = await load();
        const version = JSON.stringify(next);
        if (signature !== version) {
          signature = version;
          data = next;
          byId = new Map(data.nodes.map(node => [node.id, node]));
          tree = positionTree(data.nodes);
          get('count').textContent = number.format(data.nodes.length) + ' dosya · ' + number.format(data.edges.length) + ' yerel bağ';
          if (data.issues.length) get('count').textContent += ' · ' + number.format(data.issues.length) + ' kısmi çözümleme';
          const nextId = byId.has(selected) ? selected : data.entries[0] ?? data.nodes[0]?.id;
          if (nextId) choose(nextId, false);
          else { selected = null; connected = []; updateList(); updateDetails(); }
        }
        status.hidden = data.nodes.length > 0;
        if (!status.hidden) status.textContent = 'Ağaçta gösterilecek kaynak dosya bulunamadı.';
        schedule();
      } catch (error) {
        status.hidden = false;
        status.textContent = error.message || 'Bağımlılıklar okunamadı.';
      } finally {
        get('refresh').disabled = false;
        working = null;
        if (dialog.open && !timer) timer = setInterval(() => refresh(true), 8000);
      }
    })();
    return working;
  }

  dialog.addEventListener('close', () => {
    clearInterval(timer);
    timer = null;
    hover = null;
    tooltip.hidden = true;
  });
  get('refresh').addEventListener('click', () => refresh());
  get('fit').addEventListener('click', fit);
  get('zoom-out').addEventListener('click', () => adjustZoom(.82));
  get('zoom-in').addEventListener('click', () => adjustZoom(1.22));
  dialog.addEventListener('click', event => {
    const button = event.target.closest('[data-node]');
    if (button) choose(button.dataset.node);
  });
  function applySearch() { if (data) { updateList(); schedule(); } }
  search.addEventListener('input', applySearch);
  zones.addEventListener('change', applySearch);
  search.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    const first = list.querySelector('button');
    if (first) { event.preventDefault(); choose(first.dataset.node); }
  });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    touchStart = { x: event.clientX, y: event.clientY, panX, panY, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (touchStart) {
      const dx = event.clientX - touchStart.x, dy = event.clientY - touchStart.y;
      touchStart.moved ||= Math.hypot(dx, dy) > 4;
      if (touchStart.moved) {
        panX = touchStart.panX + dx;
        panY = touchStart.panY + dy;
        canvas.classList.add('dragging');
        tooltip.hidden = true;
        schedule();
      }
      return;
    }
    const node = hit(event);
    hover = node?.id ?? null;
    tooltip.hidden = !node;
    if (node) tooltip.textContent = node.id + ' · ' + tierName[node.tier] + ' · ' + node.score + '/100';
    canvas.style.cursor = node ? 'pointer' : 'grab';
    schedule();
  });
  canvas.addEventListener('pointerup', event => {
    if (touchStart && !touchStart.moved) {
      const node = hit(event);
      if (node) choose(node.id);
    }
    touchStart = null;
    canvas.classList.remove('dragging');
  });
  canvas.addEventListener('pointercancel', () => { touchStart = null; canvas.classList.remove('dragging'); });
  canvas.addEventListener('pointerleave', () => { hover = null; tooltip.hidden = true; schedule(); });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    adjustZoom(event.deltaY < 0 ? 1.12 : .89, event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });
  new ResizeObserver(schedule).observe(stage);
  return { refresh };
}
