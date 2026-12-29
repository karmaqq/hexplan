export const ACTION_KEYS = {
  interact: 'KeyE',
  lamp: 'KeyF',
  headset: 'KeyQ',
  drop: 'KeyG',
};

export type Action = keyof typeof ACTION_KEYS;
export type Bindings = Record<Action, string>;

const FIXED_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'KeyH', 'KeyV', 'KeyM']);
const actions = Object.keys(ACTION_KEYS) as Action[];
let bindings: Bindings = { ...ACTION_KEYS };

export function canBind(code: string): boolean {
  return /^Key[A-Z]$/.test(code) && !FIXED_KEYS.has(code);
}

export function getBindings(): Bindings {
  return { ...bindings };
}

export function loadBindings(value: unknown): void {
  const saved = value as Partial<Bindings> | null;
  const next = { ...ACTION_KEYS };
  for (const action of actions) {
    const code = saved?.[action];
    if (typeof code === 'string' && canBind(code)) next[action] = code;
  }
  bindings = new Set(Object.values(next)).size === actions.length ? next : { ...ACTION_KEYS };
}

export function bindAction(action: Action, code: string): boolean {
  if (!canBind(code)) return false;
  const other = actions.find(key => key !== action && bindings[key] === code);
  if (other) bindings[other] = bindings[action];
  bindings[action] = code;
  return true;
}

export const actionCode = (action: Action): string => bindings[action];
export const actionLabel = (action: Action): string => actionCode(action).slice(3);
export const matchesAction = (event: KeyboardEvent, action: Action): boolean =>
  event.code === actionCode(action) && !event.ctrlKey && !event.altKey && !event.metaKey;
