# Архитектура (`v1.8.0`)

## Слои модулей (TypeScript 7 + Vite 8)

```text
index.html
  └── src/main.ts (оркестратор, связи модулей, импорт 6 CSS-слоёв)
        ├── src/types/game.ts        (общие интерфейсы, типы релизного манифеста и OTA)
        ├── src/core/                (100% чистая логика, без DOM и Capacitor)
        │     ├── journey.ts         (цели и начальные поля)
        │     ├── shelves.ts         (группы, опора, падение и новый ряд)
        │     ├── match.ts           (состояние партии и переходы)
        │     ├── leaderboard.ts     (контракт Топ-10)
        │     ├── constants.ts       (конфиг, 39 фигур, фразы, пути ./assets/..., USER_RESET_EPOCH)
        │     ├── rules.ts           (математика поля, очки, группы очисток, баннеры)
        │     ├── balance.ts         (адаптивная генерация троек и спасение)
        │     ├── integrity.ts       (подписанный конверт localStorage + runLedger)
        │     ├── playerName.ts      (общая очистка имени и проверка видимых символов)
        │     └── profanity.ts       (общий RU/EN/транслит фильтр матов для клиента и api/)
        ├── api/                     (Node.js Vercel Functions, явные .js ESM-импорты)
        │     ├── leaderboard.ts     (GET/POST /api/leaderboard, Upstash Redis, rate limit)
        │     ├── _leaderboardStore.ts (профили и атомарная запись в Redis)
        │     └── _leaderboardLogic.ts (валидация, SHA-256 токены, tie-break)
        ├── src/platform/            (граница Web ↔ Capacitor Native)
        │     ├── player.ts          (профиль и рекорд)
        │     ├── storage.ts         (санитизация, миграция, USER_RESET_EPOCH, настройки)
        │     ├── leaderboardApi.ts  (клиент глобального Топ-10 с офлайн-fallback)
        │     ├── nativeBridge.ts    (Haptics Вкл/Выкл, StatusBar, SplashScreen + web fallback)
        │     └── updater.ts         (автообновление в простое + индикатор в партии + OtaAdapter)
        ├── src/engine/
        │     ├── effectBudget.ts    (лимиты декоративных эффектов)
        │     ├── soundEffects.ts    (звуки игровых событий)
        │     ├── audio.ts           (BGM + place.wav + SFX-шина с компрессором)
        │     ├── gameTimers.ts      (таймеры партии с паузой)
        │     ├── fx.ts              (canvas искр + canvas прозрачных пузыриков)
        │     └── preloader.ts       (взвешенная предзагрузка ресурсов)
        └── src/ui/
              ├── board/             (view, input, preview, tray, shelves, celebrations)
              ├── dialogs/           (controller, ranking)
              ├── lifecycle.ts       (пауза и возобновление)
              ├── elements.ts        (общие элементы)
              ├── settings.ts        (громкость и вибрация)
              ├── score.ts           (счёт и итог)
              ├── updates.ts         (версия и кнопка обновления)
              └── renderer.ts        (DOM-компоненты и анимация чисел)
```

Сборка Vite использует `base: './'`, поэтому одинаково корректно работает на Vercel CDN и внутри нативных `WKWebView` / Android `WebView` с Capacitor 9. Ни один модуль не пишет данные в `window`.

## Путь одного хода

1. `ui/board/input.ts` определяет клетку для касания или перетаскивания. Для лотка, перетаскивания и подсказки используется общий `createPieceGrid`. Пока фигура перемещается между допустимыми позициями, `preview.ts` сдвигает подсказку через `translate3d`. Указатель проходит сквозь неё, подсвечиваются только участники будущей очистки.
2. `core/match.ts` проверяет координаты, занимает клетки, снимает фигуру из лотка и фиксирует очки в журнале. Пока ход ожидает завершения, новый ввод отклоняется.
3. `main.ts` связывает изменение состояния со звуком, вибрацией и анимацией. Сразу после принятия хода учёт очков уже включает вклад фигуры и линии. При очистке с постановкой `ui/score.ts` показывает промежуточный счёт 180 мс. Бонус над полем появляется через 205 мс. До `settle` проходит 320 мс игрового времени либо 480 мс, если есть перелёт звёзд к цели. Пауза останавливает таймеры.
4. `settle(move)` принимает только текущий ход. Он очищает группы, выдаёт бонус за пустое поле, при необходимости раздаёт тройку и определяет конец партии. Устаревший вызов после рестарта ничего не меняет.
5. `platform/player.ts` хранит профиль и сверяет две копии рекорда. `ui/dialogs/ranking.ts` обновляет представление только по последнему запросу. Код сервера в браузер не импортируется.

В «Полочках» контроллер `ui/board/shelves.ts` принимает жест или пару касаний. `match.slide` начинает ход. `advanceShelf` выдаёт одну фазу движения или очистки за вызов. Для каждой очистки используется тот же `settle`. Прогноз меняется только при подъёме ряда.

Время в `GameTimers.now()` исключает объединение интервалов фоновой паузы и открытых окон. `main.ts` задаёт срок окончания спринта при первом ходе. `platform/storage.ts` хранит локальные целые значения `kotikoty_sprint_v1`, `kotikoty_journey_v1`, `kotikoty_shelves_v1` и `kotikoty_stage_v1`. Последний ключ содержит наибольший пройденный уровень. При недоступном хранилище значения живут до перезагрузки. Схема классики прежняя, `rankedCombo` исключает серии других режимов при переименовании.

Для незаконченной партии в дополнительном режиме `localRuns()` использует отдельный ключ `kotikoty_run_<mode>_<level>_v1`. Вне тропы уровень равен нулю. После завершения хода `match.checkpoint()` копирует поле, индексы форм и цвета, прогноз, статистику, серию и прогресс. Для спринта сохраняется остаток времени, в том числе при уходе в фон или смене режима в устойчивом состоянии. Пока идёт очистка или сдвиг, действует предыдущая запись. После финиша или перезапуска запись удаляется. При повторном выборе режима проверяются контрольная сумма, соответствие уровню, размеры поля, допустимость цветов, фигур и чисел. Для классики чтение, запись и восстановление отключены. Обращения к рейтингу проходят через классический профиль.

Подробности проверки границ модулей, размера сборки и производительности собраны в [STACK.md](STACK.md).

## Принципы целостности архитектуры (единое дерево)

- **Однонаправленный поток зависимостей:** `types`/`core` (чистые данные и правила) → `platform` (граница Web ↔ Native, хранилище, API, обновления) → `engine` (аудио, canvas FX, предзагрузка) → `ui` (безопасный DOM-рендер) → `main.ts` (оркестрация). Никаких циклических импортов и обратных связей снизу вверх.
- **Поведение и feature-detection вместо UA-костылей:** модули `core/` и `engine/` не ветвятся по `navigator.userAgent` — каждый браузер и устройство проходят один и тот же предсказуемый конвейер (например, восстановление аудио опирается на `ctx.state`, `ctx.currentTime` и наличие `navigator.audioSession`).
- **Чистый ствол без мёртвых веток:** любая новая механика, эффект или фикс встраиваются в существующий пайплайн с учётом текущих инвариантов. Мёртвые параметры, дублирующиеся хелперы, неиспользуемые типы и служебный мусор удаляются сразу и закрепляются автопроверками в CI.

## Слои CSS (`src/styles/`)

Импортируются в `src/main.ts` в строгом каскадном порядке (Vite объединяет их в один минифицированный CSS-файл без водопадов запросов):

1. `tokens.css` — локальные шрифты, логотип, подложки пяти котиков, палитра, переменные `safe-area-inset-*`, блокировка rubber-band/callout на iOS, standalone-фикс `100vh`, каркас `.app-shell`.
2. `board.css` — HUD, поле `8×8`, глянцевый блеск `.cat-shine` / `.cat-glint`, GPU-анимация схождения `.cell.clearing`, попапы `#callouts-layer`, верхние баннеры `#banner-layer` (внутри `.board-stage`, `top: -38px` desktop, `-30px` small phones, `-12px` landscape, без перекрытия `.hud`).
3. `tray.css` — лоток фигур (раздельные `.tray-spawn` и `.tray-return`), `#drag-layer` и `#bubble-canvas`.
4. `modals.css` — единый пастельный стиль модалок с безопасными отступами `safe-area-inset-*` и строкой версии `.settings-version`.
5. `loader.css` — экран загрузки с двумя SVG-котиками и безопасными отступами.
6. `responsive.css` — брейкпоинты для iPad/планшетов (`>=700×900`), iPhone 15/16/Pro Max (`<=390px`), iPhone SE (`max-height: 680px`), компактного мобильного landscape (`max-height: 560px`).

## Анимационный конвейер

- Горячие анимации (`tileShineSweep`, `tileGlintTwinkle`, `clearConverge`, `floatCallout`, `bannerPop`, `bannerSheen`, `popIn`, `boardPop`, `boardMega`, `scoreBump`, `dragPickIn`) используют только GPU-свойства `transform` и `opacity`.
- `.cat-shine` имеет `overflow: hidden` и `border-radius: inherit`; `.cat-tile` остаётся `overflow: visible`, сохраняя выступающие ушки котиков.
- Звезда `.cat-glint` использует `clip-path` и радиальный градиент. На очищаемых плитках нет фильтра тени.
- Во время `.cell.clearing` сдвигается только `.cat-tile` с глубиной `--clear-z` — ячейка остаётся пустой и раскрывается от краёв к центру.

## Двойной Canvas FX (`src/engine/fx.ts`)

1. `#fx-canvas` (внутри `.board-frame`, `z-index: 8`): звёздные конфетти на `All Clear`.
2. `#bubble-canvas` (на весь экран, `position: fixed`, `pointer-events: none`, `z-index: 60`): полые радужные мыльные пузырики, кольца расхождения `centerRings`, пассивные тап-всплески и интерполированный след указателя (`MAX_BUBBLES = 150`, сброс на `pointerout`, фильтр скачков `> 240px`).

## Аудиосистема (`src/engine/audio.ts`)

- **Единая кривая громкости `sliderToGain(vol)`:** `0` при `vol <= 0`, иначе `Math.pow(clamp01(vol), 1.5)`. Одинакова для музыки и всех SFX в Web Audio и `<audio>` fallback:
  - `0%` → `0` (`-Inf dB`)
  - `1%` → `0.001` (`-60.00 dB`)
  - `50%` → `0.354` (`-9.03 dB`)
  - `100%` → `1.0` (`0.00 dB`)
- **Эталон громкости:** `public/assets/audio/bgm.mp3` (`-18.42 dBFS` active RMS, `-2.99 dBFS` peak).
- **DSP-нормализация постановки:** `public/assets/audio/place.wav` нормализован через `ffmpeg` (`volume=14.0dB, alimiter=limit=0.69`) до `-18.29 dBFS` active RMS и `-3.22 dBFS` peak.
- **SFX-шина:** `sfxPreBus` → `DynamicsCompressorNode(threshold: -6, knee: 4, ratio: 4, attack: 0.002, release: 0.08)` → `sfxMasterGain(sliderToGain(vol))` → общая шина музыки и эффектов → `destination`. При поддержке `WaveShaperNode` пики выше 0,8 плавно ограничиваются до 0,99. Сигнал после ограничителя проверяет `npm run test:audio`. В Chrome для 12 вариантов эффектов получено от −19,39 до −17,26 дБFS при пороге активности 0,001.
- **Значение громкости по умолчанию для музыки и звуковых эффектов одинаковое:** **`55%`**.
- **Пауза и звук.** После старта `blur`, `pagehide`, `freeze` и скрытие документа приостанавливают аудио с сохранением позиции, останавливают игровые таймеры, анимации поля и циклы canvas. Нативный `<dialog>` блокирует интерфейс, сохраняя открытое окно под ним. Возврат фокуса оставляет паузу. Только кнопка «Продолжить» синхронно вызывает `audio.resumeFromBackground({ fromGesture: true })` и возвращает таймерам остаток времени. До «Играть» при возврате достаточно `audio.clearBackgroundState()`.
- При инициализации вызывается `audio.prepareUnlock()`, чтобы любой жест во время экрана загрузки заранее разблокировал `AudioContext`, не запуская музыку до нажатия «Играть». Флаг `bgmRequested` отделяет запрос музыки от ранней разблокировки (сбрасывается при явном мьюте, сохраняется при уходе в фон и позволяет `ensureAudio()` дозапустить BGM, если контекст создаётся уже `'running'`), а при переходе `<audio>` fallback → Web Audio сохраняется `bgmAudioEl.currentTime`. Восстановление работает одинаково на всех устройствах и браузерах (без UA-проверок): feature-detection `navigator.audioSession.type = 'playback'`, универсальный 1-сэмпловый праймер `primeAudioHardware`, отложенный `150ms` цикл `suspend() → resume()` (если часы `currentTime` не пошли сами, под флагом `isPerformingPipelineKick`), `260ms` watchdog по `currentTime` и синхронное пересоздание `AudioContext` на первом жесте для `'interrupted'`/`'closed'`/зависшего `'running'` контекста (кулдаун `600ms`, из кешированных `rawBytes`), экран загрузки завершается кнопкой «Играть» (`#loader-play-btn` → `audio.unlockFromGesture()` синхронно внутри `click`: праймер, `resume()` и старт BGM), разблокировка только по доверенным активациям iOS `touchend`/`click`/`keydown` (без `pointerdown`/`touchstart`/`pointerup`), праймер `primeAudioHardware` на каждом жесте даже при `running` (включая режим «только SFX» и `blur` без `focus`), `250ms` окно доигрывания SFX после `resume()`, сброс неудачных decode-промисов и пропуск `Range`-запросов в `sw.js`.

## Управление, Haptics и стек `Escape`

- Потеря захвата, второе касание и отпускание за пределами окна снимают подсветку. Если быстрый перенос прошёл без промежуточного события движения, точку постановки задаёт `pointerup`. На коротком экране подъём рассчитывается по зазору от поля до верхней границы слота с запасом в пятую часть шага сетки.
- Drag-and-drop (мышь + тач с подъёмом до `76px` в пределах свободного места под полем, захватом **за всю площадь `.tray-slot`**, отложенной активацией drag после порога сдвига `6px` мышь / `8px` тач с мягким `.pressing`, магнитной доводкой `<= 0.65` клетки к ближайшей из 4 соседних позиций и `setPointerCapture` + проверкой `e.buttons === 0` против зависания при отпускании за пределами окна в Firefox) и click-to-place (с плавным `syncTraySelection()` без пересборки DOM и `invalid` SFX/вибрацией при нажатии на недоступную клетку).
- Блокировка `contextmenu` на `.board-frame` и `#tray`, защита от двойной отправки `submitPlayerName()` / `#play-again-btn` и очистка всех отложенных действий партии через `gameTimers.clear()` в `resetGame()`.
- `findTapPlacement` в `src/core/rules.ts` выбирает ближайшую допустимую позицию, покрывающую клетку касания. Предпросмотр и клик используют одинаковый расчёт.
- `pointercancel` и движение мыши без нажатой кнопки отменяют перетаскивание. При обычном `pointerup` позиция уточняется по координатам отпускания.
- `showModal` показывает одно окно и блокирует фон через `inert`. На заставке основная часть игры также недоступна с клавиатуры.
- Защита от мультитача (`if (dragState) return`).
- Нативная тактильная отдача через `src/platform/nativeBridge.ts` с простым переключателем **Вкл / Выкл** (`.toy-switch`, `kotikoty_haptics_enabled_v1`), анти-усталостным троттлингом `>= 28ms` и чёткими паттернами:
  - iOS / Android (Capacitor 9): `@capacitor/haptics` (`selectionChanged`, `ImpactStyle.Light/Medium/Heavy`, `NotificationType.Success/Warning/Error`);
  - Android Web / PWA: `navigator.vibrate` (`snapPreview: 10ms`, `place/preview: 20ms`, паттерны очисток/комбо);
  - Веб-браузер без `navigator.vibrate` пропускает вибрацию. Искусственных нажатий и скрытых переключателей нет.
  - Разнесение событий в `main.ts`: `hapticPlace()` вызывается только на ходах без очистки (не перебивает `hapticClear()`), `hapticTrayRefill()` задержан на `65ms`, тап по фигуре не дублирует `hapticPick()`.
  События: `hapticUiTap`, `hapticPick`, `hapticSnapPreview`, `hapticPlace`, `hapticClear(lines, combo)` (при принятии очистки до запуска эффектов), `hapticAllClear`, `hapticNewRecord`, `hapticTrayRefill`, `hapticInvalid`, `hapticGameOver`, `hapticPreview`.
- **Оптимизация анимаций для мобильных GPU (`v1.3.0`):** предрендеренный спрайт радужного мыльного пузырика `96×96` (убрано создание `LinearGradient` на каждый пузырик/кольцо в кадре), полностью убраны `backdrop-filter: blur(...)` и поклеточный `filter: drop-shadow(...)`, добавлен `contain: layout style` на `.board-frame` и `.tray`, анимация фоновых `.orb` отключена на touch-устройствах (`pointer: coarse`) и при `prefers-reduced-motion`.
- Приоритет `Escape` при закрытой паузе — отмена подтверждения → выбор уровня → выбор режима → смена имени → «Таблица лидеров» → «Настройки» → активное перетаскивание → выбранная фигура.

## Бесшовные обновления (Web/PWA + Mobile OTA)

Принцип — **разделение загрузки и активации** (как в современных мобильных играх):

1. **Сборка (`vite.config.ts` → `kotikotyReleaseManifestPlugin`):** при каждом production-билде генерируются:
   - `dist/version.json` (`{ version, buildId, minNativeVersion, builtAt }`) — единый манифест версии с `sha256`-хешем бандла;
   - `dist/sw.js` — версионированный Service Worker (`kotikoty-v<buildId>`) со списком всех файлов `dist/`.
2. **Жизненный цикл Web/PWA (`src/platform/updater.ts`):**
   - В `vite dev` и внутри нативного Capacitor (`isNative === true`) браузерный SW не регистрируется.
   - На вебе SW регистрируется после готовности preloader (`updateViaCache: 'none'`); при установке ресурсы запрашиваются с `{ cache: 'reload' }`.
   - Если версия в `version.json` совпадает с текущей (`manifest.version <= currentVersion`), ожидающий SW активируется тихо (`reloadArmed = false`) без перезагрузки и без уведомлений.
   - Проверка обновлений идёт при старте, при возврате на вкладку (`visibilitychange`, троттлинг `>= 30 с`), при `online` / `pageshow` (bfcache), при открытии «Настроек» (троттлинг `>= 15 с`) и раз в `3 мин`.
   - Если вышла новая версия и игрок не в середине партии (`canAutoApply()` — счёт `0`, пустое поле, нет драга/анимации/модалок имени/Game Over), обновление устанавливается автоматически с защитой `sessionStorage['kotikoty_auto_updated_to']` от цикла перезагрузок.
   - Если обновление вышло прямо во время активной партии, игра не прерывается: появляется точка `#settings-update-dot` на кнопке «Настройки» и кнопка `#settings-update-btn` внутри «Настроек» (плюс авто-применение по «Играть снова» / «Новая игра»). Нижняя плашка `#update-toast` удалена.
3. **Кеширование и атомарные деплои (`vercel.json`):**
   - `/sw.js` и `/version.json`: `Cache-Control: no-cache, no-store, must-revalidate`.
   - `/` и `/index.html`: `no-cache` (в SW — `network-first` с оффлайн-fallback на кеш).
   - При поиске в кеше SW игнорирует `Vary` только для точных URL публичных файлов сборки из `PRECACHE_URLS`. Так модули и стили доступны офлайн, даже если сервер выставляет `Vary: Origin`.
   - Хешированные JS/CSS в `/assets/*`: `immutable` (`max-age=31536000`).
   - Нехешированные `/assets/audio/*` и `/assets/images/*`: `max-age=86400, stale-while-revalidate=604800`.
   - Для новых файлов шрифтов выбирать новые имена при замене содержимого из-за политики immutable. Во время активной партии обновление ждёт перезапуска или явного выбора игрока.
4. **Реальная таблица лидеров без тестовых данных (`src/platform/storage.ts`):**
   - `loadLeaderboard()` возвращает `[]` на чистой установке и автоматически вырезает устаревшие `seeded: true` записи из прошлых версий с переподписью `kotikoty_leaderboard_v2`.
   - `updatePlayerProfile` переносит строку при смене имени с сохранением рекорда и комбо. В интерфейсе учитывается только ответ последнего запроса к рейтингу.
   - При пустом списке `renderLeaderboardList` отображает `.lb-empty`.
   - Все тестовые фикстуры изолированы строго в `tests/`.
5. **Готовность к мобильному OTA (`OtaAdapter`):**
   - `updater.ts` принимает адаптер нативных обновлений (`notifyAppReady`, `checkForUpdate`, `applyPendingUpdate`) и экспортирует чистые проверки `isNativeCompatible(currentNative, minNative)` для безопасной совместимости JS-бандла с установленным бинарником iOS/Android.

## Общая онлайн-таблица лидеров и модерация имён (`v1.4.0–v1.4.3`)

- **Сервер (`api/leaderboard.ts`, `api/_leaderboardLogic.ts`, `api/_leaderboardStore.ts`):** Node.js Vercel Function на Fluid Compute + **Upstash Redis** (`kotikoty-leaderboard`, `fra1`, Free tier):
  - `kotikoty:lb:zset` — Sorted Set (`score * 1000 + maxCombo`, мгновенный Топ-10 и честный tie-break по комбо);
  - `kotikoty:lb:profiles` — Hash с профилем (`id`, `tokenHash`, `name`, `score`, `maxCombo`, `avatar`, `updatedAt`);
  - `GET /api/leaderboard?playerId=<uuid>` и `POST /api/leaderboard` всегда отдаются с `Cache-Control: no-store` и обходятся Service Worker (`if (url.pathname.startsWith('/api/')) return;`).
  - Запись через Redis-скрипт проверяет неизменность прочитанного профиля и обновляет обе структуры за одну операцию. См. [SECURITY.md](SECURITY.md).
  - Наблюдаемость: `@vercel/functions` `metric('leaderboard.read' | 'leaderboard.submit' | 'leaderboard.duration_ms')`.
- **Клиент (`src/platform/leaderboardApi.ts` + `src/ui/dialogs/ranking.ts`):**
  - У каждого устройства создаётся стабильный `playerId` (UUID v4) и секретный `playerToken` — игроки с одинаковыми никами не перезаписывают друг друга.
  - Одноразовый сброс базы игроков управляется константой `USER_RESET_EPOCH` (`src/core/constants.ts`) и `applyUserResetEpochIfNeeded()` (`src/platform/storage.ts`) — сбрасывает имя, аватарку, токены, рекорды и локальные таблицы при обновлении эпохи, сохраняя настройки звука и вибрации.
  - Синхронизация запускается при открытии «Таблицы лидеров», на `Game Over`, при новом рекорде (троттлинг `>= 8 с`) и при смене имени/котика. При отсутствии сети игра мгновенно показывает локальный подписанный рейтинг.
- **Фильтр нецензурной лексики (`src/core/profanity.ts`):** чистый общий модуль для клиента и сервера — маскирование безопасных слов (защита от ложных срабатываний Сканторпа), транслитерация гомоглифов/leetspeak в обе стороны (Cyrillic ↔ Latin), склейка разнесённых букв (`х у й`), схлопывание повторов (`хуууй`) и точная проверка коротких слов.

## Кроссбраузерность и совместимость устройств (`v1.4.2–v1.4.4`)

- Блокировка double-tap/pinch зума и пост-зум зависаний (`v1.4.4`): `touch-action: manipulation` на `html, body, button, input, label` и `.modal-backdrop`, `touch-action: none` на `.board-frame`/`.board`/`.cell`/`.tray`/`.tray-slot`/`.loader-screen`, `touch-action: pan-y` на скроллируемых карточках/списках, Safari `gesture*` / multi-touch / `touchend (320ms)` / `dblclick` guards, подписка на `visualViewport.resize` и сброс `dragState` на `touchcancel`.

- `vh`-фолбеки перед каждым `dvh` (`@supports (height: 100dvh)`) для старых iOS Safari (< 15.4) и Android WebView.
- `button, input { font-family: inherit; }`, стандартный `font-weight: 800`, `font-size: 16px` на `#player-name-input` (исключает автозум в iOS Safari).
- Белая обводка логотипа `.brand-title` и `.loader-logo` через `text-shadow` по умолчанию + `@supports (paint-order: stroke fill)`.
- `-webkit-text-fill-color: transparent` и `text-shadow: none` на градиентных баннерах и числах бонусов.
- `-webkit-clip-path` для `.cat-glint`, `-webkit-overflow-scrolling: touch`, `::-moz-range-track` для Firefox, `transform` вместо standalone `scale` в `.toy-switch`.
- Fallback `ctx.rect()` при отсутствии `ctx.roundRect()` в `src/engine/fx.ts` и раздельные записи `"any"` / `"maskable"` в `public/manifest.webmanifest`.
