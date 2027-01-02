import './styles/main.css';
import { Game } from './core/Game';

import { loadHumanModel, loadBossModel, loadMarineModel, loadMossModel, loadWalkerModel, loadZombieModel } from './arena/ZombieModel';

const boot = document.getElementById('boot-screen')!;
const subtitle = boot.querySelector('.boot-subtitle')!;

async function start(): Promise<void> {
  subtitle.textContent = 'LOADING ZOMBIE MODEL';
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), 15000));
  const base = import.meta.env.BASE_URL;
  // Each model falls back to the primitive figures on its own if it fails to load.
  await Promise.allSettled([
    Promise.race([loadZombieModel(`${base}assets/zombies/Zombie2.glb`), timeout]),
    Promise.race([loadMarineModel(`${base}assets/zombies/Marine.glb`), timeout]),
    Promise.race([loadWalkerModel(`${base}assets/zombies/Walker.glb`), timeout]),
    Promise.race([loadMossModel(`${base}assets/zombies/Moss.glb`), timeout]),
    Promise.race([loadBossModel(`${base}assets/zombies/Boss.glb`), timeout]),
    Promise.race([loadHumanModel(`${base}assets/zombies/Xbot.glb`), timeout]),
  ]).then((results) => results.forEach((r) => r.status === 'rejected' && console.warn('Model not loaded, using primitive figures:', r.reason)));
  try {
    new Game(document.getElementById('viewport-container')!);
    boot.remove();
  } catch (error) {
    console.error(error);
    subtitle.textContent = 'COULD NOT START: WEBGL 2 IS REQUIRED';
  }
}

void start();
