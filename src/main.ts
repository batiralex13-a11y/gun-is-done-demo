import './styles/main.css';
import { Game } from './core/Game';

const boot = document.getElementById('boot-screen')!;

try {
  new Game(document.getElementById('viewport-container')!);
  boot.remove();
} catch (error) {
  console.error(error);
  boot.querySelector('.boot-subtitle')!.textContent = 'COULD NOT START: WEBGL 2 IS REQUIRED';
}
