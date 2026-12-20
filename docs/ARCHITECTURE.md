# Архитектура

## Поток данных (ES-модули)

```text
index.html
  └── src/js/main.js (оркестратор, состояние партии, ввод)
        ├── constants.js   (конфиг, каталог фигур, фразы, пути)
        ├── rules.js       (чистая математика поля, очков и баннеров)
        ├── balance.js     (генерация троек и проверка проходимости)
        ├── integrity.js   (подписанный конверт localStorage + runLedger)
        ├── storage.js     (санитизация, миграция и сохранение рекордов)
        ├── audio.js       (Web Audio BGM + place.wav + SFX)
        ├── fx.js          (canvas искр + canvas прозрачных пузыриков)
        ├── ui.js          (безопасный DOM-рендер, попапы, баннеры, твин счёта)
        └── preloader.js   (реальная взвешенная предзагрузка)
```

Ни один модуль не пишет данные в `window`. Все зависимости передаются явно через импорты и фабрики.

## Слои CSS (`src/styles/`)

Подключаются напрямую в `index.html` в детерминированном порядке (без `@import`-водопадов):

1. `tokens.css` — палитра, переменные, фон и `.app-shell`.
2. `board.css` — HUD, поле `8×8`, глянцевый блеск `.cat-shine` / `.cat-glint`, GPU-анимация схождения `.cell.clearing`, попапы `#callouts-layer`, верхние баннеры `#banner-layer`.
3. `tray.css` — лоток фигур (раздельные `.tray-spawn` и `.tray-return`), `#drag-layer` и `#bubble-canvas`.
4. `modals.css` — единый пастельный стиль модалок: онбординг/смена имени, «Таблица лидеров», «Настройки», `Game Over`.
5. `loader.css` — экран загрузки с двумя SVG-котиками.
6. `responsive.css` — адаптивные брейкпоинты `max-height: 680px` и `max-width: 390px`.

## Анимационный конвейер

- Все горячие анимации (`tileShineSweep`, `tileGlintTwinkle`, `clearConverge`, `floatCallout`, `bannerPop`, `bannerSheen`, `popIn`, `boardPop`, `boardMega`, `scoreBump`, `dragPickIn`) используют только GPU-дружественные `transform` и `opacity` (без анимации `filter` или геометрии).
- `.cat-shine` имеет `overflow: hidden` и `border-radius: inherit`, чтобы луч света не выходил за подушечку плитки, в то время как сам `.cat-tile` остаётся `overflow: visible`, сохраняя выступающие ушки котиков.
- Форма звезды `.cat-glint` вынесена на `::before` с `clip-path`, а `filter: drop-shadow` применён к родителю, чтобы ореол не срезался.
- Во время `.cell.clearing` сдвигается только дочерний `.cat-tile` — пустая ячейка остаётся на месте и плавно раскрывается от краёв к центру. `z-index` управляется переменной `--clear-z`, чтобы крайние плитки естественно накрывали внутренние.

## Двойной Canvas FX (`src/js/fx.js`)

1. `#fx-canvas` (внутри `.board-frame`, `z-index: 8`): звёздные конфетти на `All Clear`.
2. `#bubble-canvas` (на весь экран, `position: fixed`, `pointer-events: none`, `z-index: 90`):
   - прозрачные мыльные пузырики с полым центром, вращающимся радужным ободком, нижним рефлексом, бликом и лопанием в кольцо с микрокаплями;
   - мягкие кольца расхождения `centerRings` в центре очищенных фигур;
   - пассивные всплески на `pointerdown` и интерполированный след на `pointermove` (лимит `MAX_BUBBLES = 150`, сброс на `pointerout` и фильтр скачков `> 240px` без нажатия).

## Аудио (`src/js/audio.js`)

- **BGM:** Web Audio API с обрезкой тихих краёв MP3 (`trimSilentEdges`) и 20ms косинусными фейдами для бесшовного лупа; fallback на `<audio>`.
- **Постановка:** предзагруженный `assets/audio/place.wav` через `AudioBufferSourceNode` с fallback на `new Audio(...)`.
- **Синтезированные SFX:** `pick`, `select`, `uiClick`, `invalid`, `trayRefill`, `clear` (с гармониками лопания пузыриков на `205ms`), `newBest`, `allClear`, `gameOver`.

## Управление и стек `Escape`

- Поддерживается drag-and-drop (мышь + тач с подъёмом `-76px`) и click-to-place.
- `pointercancel` всегда отменяет драг (никогда не ставит фигуру).
- Защита от мультитача (`if (dragState) return`).
- Приоритет `Escape`: смена имени → «Таблица лидеров» → «Настройки» → активное перетаскивание → выбранная фигура.
