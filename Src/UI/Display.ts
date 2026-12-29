import { invoke, isTauri } from '@tauri-apps/api/core';

export { isTauri as hasGameWindow };

export type DisplayMode = 'windowed' | 'fullscreen' | 'borderless';

export function quitGame(): Promise<void> {
  return invoke('quit_game');
}

export async function applyDisplayMode(mode: DisplayMode): Promise<void> {
  if (isTauri()) {
    await invoke('set_display_mode', { mode });
  } else if (mode === 'fullscreen') {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
  } else if (document.fullscreenElement) {
    await document.exitFullscreen();
  }
}

export function restoreDisplayMode(mode: DisplayMode): void {
  const apply = () => {
    void applyDisplayMode(mode).catch(error => console.warn('Ekran modu uygulanamadı.', error));
  };
  if (isTauri()) apply();
  else if (mode === 'fullscreen') window.addEventListener('click', apply, { once: true });
}
