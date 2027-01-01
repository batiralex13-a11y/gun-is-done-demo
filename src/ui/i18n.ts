export type Lang = 'ru' | 'en';

const RU: Record<string, string> = {
  PLAY: 'ИГРАТЬ', WORKSHOP: 'МАСТЕРСКАЯ', MAP: 'КАРТА', MODE: 'РЕЖИМ',
  'Ancient ruins': 'Древние руины', 'Night depot': 'Ночной склад', 'Desert town': 'Город в пустыне',
  ARCADE: 'АРКАДА', ZOMBIES: 'ЗОМБИ', 'DUEL VS BOT': 'ДУЭЛЬ С БОТОМ',
  'Targets, combo and a 45 second timer': 'Мишени, комбо и 45 секунд', 'Survive endless waves': 'Переживите бесконечные волны', 'First to 5 wins': 'Победа до 5 очков',
  HEALTH: 'ЗДОРОВЬЕ', RELOAD: 'ПЕРЕЗАРЯДКА', WAVE: 'ВОЛНА', ENEMIES: 'ВРАГОВ', YOU: 'ВЫ', BOT: 'БОТ', Wave: 'Волна',
  'Get ready': 'Приготовьтесь', 'Hit the targets': 'Поражайте мишени', 'Bot destroyed': 'Бот уничтожен', Headshot: 'В голову!', 'You died': 'ВЫ ПОГИБЛИ',
  VICTORY: 'ПОБЕДА', DEFEAT: 'ПОРАЖЕНИЕ', Kills: 'Убито', PAUSE: 'ПАУЗА', 'EXIT TO MODES': 'К ВЫБОРУ РЕЖИМА',
  'WASD: move · Shift: run · Space: jump · Mouse: aim and fire · R: reload · Esc: pause': 'WASD: ходьба · Shift: бег · Пробел: прыжок · Мышь: прицел и огонь · R: перезарядка · Esc: пауза',
  'Modular block workshop & arcade testing range': 'Блочная мастерская и аркадный полигон',
  CONTINUE: 'ПРОДОЛЖИТЬ', 'NEW BUILD': 'НОВАЯ СБОРКА', 'LOAD PROJECT': 'ЗАГРУЗИТЬ ПРОЕКТ', SETTINGS: 'НАСТРОЙКИ',
  BUILD: 'СБОРКА', TEST: 'ИСПЫТАНИЕ', SAVE: 'СОХРАНИТЬ', LOAD: 'ЗАГРУЗИТЬ', UNDO: 'ОТМЕНА', REDO: 'ПОВТОР', CLEAR: 'ОЧИСТИТЬ', MENU: 'МЕНЮ',
  PARTS: 'ДЕТАЛИ', CONSTRUCTION: 'КОНСТРУКЦИЯ', SELECTION: 'ВЫБРАНО', MATERIAL: 'МАТЕРИАЛ',
  MOVE: 'ДВИГАТЬ', TURN: 'ПОВЕРНУТЬ', TILT: 'НАКЛОНИТЬ', DELETE: 'УДАЛИТЬ', Default: 'Стандарт',
  CAMERA: 'КАМЕРА', ISO: 'УГОЛ', FRONT: 'СПЕРЕДИ', SIDE: 'СБОКУ', TOP: 'СВЕРХУ', Grid: 'Сетка', 'Coarse snap': 'Крупный шаг',
  'Orange arrow = front · Click: place / select · Drag: rotate · Right drag: pan · R/T: turn · G: move · Arrows, PgUp/PgDn: nudge · Esc: cancel':
    'Оранжевая стрелка = перёд · Клик: поставить / выбрать · Тянуть: вращать · Правой: сдвиг · R/T: поворот · G: двигать · Стрелки, PgUp/PgDn: сдвиг детали · Esc: отмена',
  'Wooden Block': 'Деревянный блок', 'Metal Block': 'Металлический блок', 'Metal Barrel': 'Металлический ствол',
  'Wooden Handle': 'Деревянная рукоять', 'Metal Plate': 'Металлическая пластина', 'Plastic Connector': 'Пластиковый соединитель',
  'Mechanical Module': 'Механический модуль', 'Energy Module': 'Энергомодуль',
  'Knife Blade': 'Нож', 'Machete': 'Мачете', 'Axe Head': 'Топор', 'Chainsaw': 'Бензопила', 'Fuel Tank': 'Бензобак',
  'Magazine': 'Магазин', 'Electric Magazine': 'Электромагазин', 'Mini Generator': 'Мини-генератор',
  'Add a magazine to the build to fire': 'Добавьте магазин, чтобы стрелять',
  'The electric magazine needs a mini generator': 'Электромагазину нужен мини-генератор',
  Wood: 'Дерево', Steel: 'Сталь', Aluminum: 'Алюминий', Plastic: 'Пластик', Copper: 'Медь',
  Parts: 'Деталей', Weight: 'Вес', Power: 'Мощность', 'Fire rate': 'Скорострельность', Accuracy: 'Точность', Stability: 'Стабильность',
  Assembly: 'Сборка', Connected: 'Соединена', 'separate pieces': 'отдельных частей', 'Nothing selected': 'Ничего не выбрано', Placing: 'Ставим',
  TIME: 'ВРЕМЯ', SCORE: 'ОЧКИ', HITS: 'ПОПАДАНИЯ', COMBO: 'КОМБО', BEST: 'РЕКОРД',
  'START TEST': 'НАЧАТЬ ТЕСТ', '← WORKSHOP': '← МАСТЕРСКАЯ',
  'Hold left button: fire · Mouse: aim · A/D: step left and right': 'Держать левую кнопку: огонь · Мышь: прицел · A/D: шаг влево и вправо',
  'TEST RESULTS': 'РЕЗУЛЬТАТЫ', 'NEW RECORD!': 'НОВЫЙ РЕКОРД!', Shots: 'Выстрелы', Hits: 'Попадания', 'Best combo': 'Лучшее комбо',
  'PLAY AGAIN': 'ЕЩЁ РАЗ', CLOSE: 'ЗАКРЫТЬ',
  'Graphics quality': 'Качество графики', Low: 'Низкое', Medium: 'Среднее', High: 'Высокое', Language: 'Язык', Sound: 'Звук', On: 'Вкл', Off: 'Выкл',
  'SAVE PROJECT': 'СОХРАНИТЬ ПРОЕКТ', 'Project name': 'Название проекта', 'EXPORT JSON': 'ЭКСПОРТ JSON', 'IMPORT JSON': 'ИМПОРТ JSON',
  'No saved projects yet.': 'Сохранённых проектов пока нет.',
  'Add a Metal Barrel to run a test': 'Для испытания добавьте металлический ствол',
  Saved: 'Сохранено', 'Browser storage is unavailable': 'Хранилище браузера недоступно', 'Project loaded': 'Проект загружен',
  'This file is not a valid construction': 'Этот файл не является конструкцией',
};

let lang: Lang = read();

function read(): Lang {
  try {
    return localStorage.getItem('gid.lang') === 'en' ? 'en' : 'ru';
  } catch {
    return 'ru';
  }
}

export const getLang = () => lang;

export function setLang(next: Lang): void {
  lang = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem('gid.lang', next);
  } catch {
    /* storage blocked */
  }
}

export const t = (text: string): string => (lang === 'ru' ? (RU[text] ?? text) : text);
