import * as THREE from 'three';

export type Requirement = {
  label: string;
  have?: number;
  need?: number;
  met: boolean;
};

export type Prompt = {
  title: string;
  at: THREE.Vector3;
  ready: boolean;
  go?: boolean;
  needs?: Requirement[];
};

export class PromptView {
  private readonly root = document.createElement('div');
  private readonly point = new THREE.Vector3();
  private shown: Prompt | null = null;
  private shownNeedKey = '';

  constructor(private readonly camera: THREE.Camera) {
    this.root.className = 'hud-card prompt';
    document.getElementById('app')?.append(this.root);
  }

  update(candidates: ReadonlyArray<Prompt | null>, from: THREE.Vector3): void {
    let best: Prompt | null = null;
    let bestGap = Number.POSITIVE_INFINITY;
    for (const p of candidates) {
      if (!p) continue;
      const gap = Math.hypot(p.at.x - from.x, p.at.z - from.z);
      if (gap < bestGap) {
        best = p;
        bestGap = gap;
      }
    }
    if (best) {
      this.camera.updateMatrixWorld();
      this.point.copy(best.at).project(this.camera);
    }
    const x = (this.point.x + 1) * 50;
    const y = (1 - this.point.y) * 50;
    const onScreen = best !== null && this.point.z > -1 && this.point.z < 1 && x >= 2 && x <= 98 && y >= 2 && y <= 98;
    this.root.style.display = onScreen ? 'block' : 'none';
    if (!onScreen || !best) return;
    this.root.style.left = `${x}%`;
    this.root.style.top = `${y}%`;

    const needKey = (best.needs ?? []).map((r) => `${r.label}|${r.have ?? ''}|${r.need ?? ''}|${r.met ? 1 : 0}`).join(';');
    if (this.shown === best && this.shownNeedKey === needKey) return;
    this.shown = best;
    this.shownNeedKey = needKey;
    this.render(best);
  }

  private render({ title, ready, go, needs = [] }: Prompt): void {
    const span = (className: string, text: string): HTMLSpanElement => {
      const el = document.createElement('span');
      el.className = className;
      el.textContent = text;
      return el;
    };
    const head = document.createElement('div');
    head.append(`${title} (`, span(ready ? (go ? 'key go' : 'key') : 'key off', 'E'), ')');
    const rows = needs.map((r) => {
      const count = r.need === undefined ? '' : ` ${r.have ?? 0}/${r.need}`;
      const row = document.createElement('div');
      row.append(span(r.met ? 'met' : 'unmet', r.label + count));
      return row;
    });
    this.root.replaceChildren(head, ...rows);
  }
}
