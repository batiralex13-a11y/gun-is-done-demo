import './styles/main.css';
import { Game } from './core/Game';

import { loadZombieModel } from './arena/ZombieModel';

const boot = document.getElementById('boot-screen')!;
const subtitle = boot.querySelector('.boot-subtitle')!;

async function start(): Promise<void> {
  subtitle.textContent = 'LOADING ZOMBIE MODEL';
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), 15000));
  try {
    await Promise.race([loadZombieModel(`${import.meta.env.BASE_URL}assets/zombies/Xbot.glb`), timeout]);
  } catch (error) {
    // The game still works with the primitive figures.
    console.warn('Zombie model not loaded, using primitive figures:', error);
  }
  try {
    new Game(document.getElementById('viewport-container')!);
    boot.remove();
  } catch (error) {
    console.error(error);
    subtitle.textContent = 'COULD NOT START: WEBGL 2 IS REQUIRED';
  }
}

void start();
