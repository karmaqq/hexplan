import { App } from './core/App';
import { installPauseGate } from './ui/pauseMenu';

installPauseGate();

const app = new App();
app.start();
