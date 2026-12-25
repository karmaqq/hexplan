import { App } from './core/App';
import { installPauseGate } from './ui/pauseMenu';

/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          UYGULAMA GİRİŞİ                                  */
/* ═══════════════════════════════════════════════════════════════════════════ */

// ESC kapısı oyunun tüm tuş dinleyicilerinden ÖNCE kurulmalı (menü açıkken tuşları yutar)
installPauseGate();

const app = new App();
app.start();
