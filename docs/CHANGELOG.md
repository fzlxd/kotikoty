# История изменений (CHANGELOG)

## `1.1.0` — Вибрации с настройкой силы, усиление безопасности и `AGENTS.md`
- **Было (`1.0.1`):** были только базовые вызовы `hapticLight`/`hapticMedium`/`hapticSuccess`/`hapticWarning` без настроек отключения и силы; отсутствовал `AGENTS.md`; в CSP не было `upgrade-insecure-requests`, `COOP`/`CORP` и расширенной `Permissions-Policy`; в документации оставались упоминания Capacitor 8 при фактическом Capacitor 9.
- **Стало:**
  - **Полная хореография вибраций (`src/platform/nativeBridge.ts`):** тактильная отдача на все уместные события — нажатия UI (`hapticUiTap`), взятие/выбор фигуры (`hapticPick`), вход в очищаемую линию (`hapticSnapPreview`), постановка (`hapticPlace`), очистка линий с эскалацией и синхронизацией со всплеском `205ms` (`hapticClear`), `All Clear` (`hapticAllClear`), новый рекорд (`hapticNewRecord`), пополнение лотка (`hapticTrayRefill`), неверный ход и тряска пустого имени (`hapticInvalid`), `Game Over` (`hapticGameOver`). Добавлен троттлинг `>= 28ms` против перегрузки `VibratorService`.
  - **Настройки вибрации (`#settings-modal`):** переключатель вкл/выкл и слайдер силы `0–100%` (`Выкл` / `Слабая · N%` / `Средняя · N%` / `Сильная · N%`), сохраняемые в `localStorage` (`kotikoty_haptics_enabled_v1`, `kotikoty_haptics_intensity_v1`), с превью-откликом при изменении и `max-height` + скроллом на низких экранах.
  - **Адаптация Android / iOS / Web:** на нативном iOS/Android сила маппится на `ImpactStyle.Light/Medium/Heavy`, `selectionChanged`, `NotificationType`; на Android Web/PWA длительности `navigator.vibrate` масштабируются (`0.45 + 0.85 * intensity`) с сохранением пауз; на iOS Safari/desktop — безопасный no-op.
  - **Безопасность (клиент/сервер/проект):** в `vercel.json` добавлены `upgrade-insecure-requests`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, расширена `Permissions-Policy`; `.env*` добавлены в `.gitignore` и `.vercelignore`; `AGENTS.md` исключён из прод-деплоя; проверен `npm audit` (**0 уязвимостей**).
  - **`AGENTS.md` (стандарт AAIF):** добавлен компактный корневой файл инструкций для ИИ-агентов с границами архитектуры, инвариантами и командами.
  - **Тесты и актуальные версии:** добавлен `tests/haptics.test.ts` (итого 5 файлов, 18 тестов); документация синхронизирована с фактическими версиями (`TypeScript 7`, `Vite 8`, `Vitest 5`, `Capacitor 9`).

## `1.0.1` — Полировка компактного landscape, iPhone SE и плотности верхнего баннера
- **Было (`1.0.0`):** на компактном горизонтальном экране (`667×375`) шапка HUD и лоток сжимались до ширины поля; на iPhone SE (`375×667`) высокие 3-рядные фигуры вплотную касались нижней рамки слота; сквозь полупрозрачный край верхнего баннера слегка просвечивала полоска `Комбо ×N`.
- **Стало:**
  - В режиме компактного mobile landscape (`max-height: 520px`) включена двухколоночная сетка: поле слева, `HUD + Combo + Tray` справа.
  - На малых экранах (`max-height: 680px`, iPhone SE) высота лотка увеличена с `98px` до `112px` с `--board-size: min(84vw, 48dvh, 400px)`.
  - Непрозрачность фона `.top-banner` повышена до `0.96` (`blur(18px)`), чтобы баннер читался идеально чисто.

## `1.0.0` — Первый стабильный публичный релиз (Web/PWA + готовность к App Store и Google Play)
- **Было (пререлиз `0.4.0`):** статичные JS-файлы без системы сборки, тестов и мобильного моста; громкость музыки (по умолчанию `55%`) и звуковых эффектов (`85%`) различалась, а короткие SFX звучали тише музыки и друг друга; верхний баннер `#banner-layer` мог перекрывать шапку HUD на `1280×800`; отсутствовали PWA-манифест, иконки Apple Touch, `safe-area-inset-*`, адаптация под iPad/landscape и правила версионирования; оставались лишние `.DS_Store` и исходники `assets/audio/raw/`.
- **Стало:**
  - **Стек и архитектура:** полный переезд на строгий **TypeScript + Vite 8 (`base: './'`) + Vitest (14 автотестов) + Capacitor 8** (`@capacitor/core`, `@capacitor/haptics`, `@capacitor/status-bar`, `@capacitor/splash-screen`) с разделением на `src/types`, `src/core`, `src/platform`, `src/engine`, `src/ui` и `src/styles`. Удалены старые `src/js/`, корневые `assets/`, `assets/audio/raw/` и `.DS_Store`.
  - **Единое версионирование `1.0.0`:** внедрён [VERSIONING.md](VERSIONING.md) (SemVer `MAJOR.MINOR.PATCH`), единый источник правды в `package.json`, инъекция `__APP_VERSION__` и отображение `kotikoty v1.0.0` в «Настройках».
  - **Выровненная громкость звука:** `place.wav` нормализован через DSP (`-18.29 dBFS` active RMS, `-3.22 dBFS` peak) под эталон `bgm.mp3` (`-18.42 dBFS`, `-2.99 dBFS`); внедрена SFX-шина с `DynamicsCompressorNode` и единая перцептивная кривая `sliderToGain(v) = v^1.5` (`0% = -Inf`, `1% = -60 dB`, `50% = -9.03 dB`, `100% = 0 dB`). Все 12 SFX откалиброваны в Chrome `OfflineAudioContext` в диапазон `-19.35 … -18.27 dBFS` без клиппинга. Дефолтная громкость музыки и SFX уравнена (`55%`).
  - **Мобильная готовность и Apple-адаптация:** добавлены `public/manifest.webmanifest`, иконки `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `viewport-fit=cover`, `safe-area-inset-*`, блокировка rubber-band/touch-callout, фикс standalone-высоты iOS, брейкпоинты под iPad (`700×900+`), iPhone SE (`max-height: 680px`), iPhone 15/16/Pro Max и landscape.
  - **Визуальный фикс верхнего баннера:** `#banner-layer` перенесён внутрь `.board-stage` (`top: -32px`), чтобы большие баннеры комбо не перекрывали HUD.
  - **Документация и безопасность:** обновлены `vercel.json` (Vite + CSP `manifest-src 'self'`), корневой `README.md`, `MOBILE_ROADMAP.md`, `VERSIONING.md`, `ARCHITECTURE.md`, `SECURITY.md`, `README.md`.

## `0.4.0` (Pre-release) — Верхние баннеры, попапы в центре пузыриков и безопасность
- **Было:** монолитные `style.css` и `game.js` в корне; очки `+N` всплывали в месте клика, не было верхнего баннера и подписи `localStorage` / CSP; строка 6 в таблице лидеров могла обрезаться.
- **Стало:** чистая структура папок, попапы `+N` в центре схождения пузыриков (`205ms`), большие верхние баннеры (`Круто!`, `Мурр-классно!`, `Мяутильно!`, `Пушисто круто!`, `Мяувосхитительно!`, `Котолегенда!`, `Идеальная очистка!`, `Новый рекорд!`), строгий CSP, чистый DOM (`createElement` + `textContent`), подписанный `localStorage` и `runLedger`, стат-чипы в `Game Over`, высота `.leaderboard-list` до `min(50dvh, 384px)`.

## `0.3.0` (Pre-release) — Полировка анимаций, баланс, звуки и «Таблица лидеров»
- **Было:** при наведении многоклеточной фигуры светились все её квадраты; анимации использовали `filter`; отсутствовали имя игрока, таблица лидеров и расширенные звуки.
- **Стало:** точечная подсветка только очищаемых квадратов (`.drag-piece .cat-tile.will-clear`), GPU-анимации, раздельные `.tray-spawn` / `.tray-return`, адаптивный генератор фигур, онбординг имени, локальная «Таблица лидеров» и набор Web Audio SFX.

## `0.2.0` (Pre-release) — Блеск, схождение к центру и прозрачные мыльные пузырики
- **Было:** простая белая подсветка и исчезновение клеток на месте.
- **Стало:** глянцевый блеск `.cat-shine` и искорка `.cat-glint`, схождение к центру фигуры с прозрачными пузыриками, глобальный слой пузыриков на тапы/след, исправления `pointercancel`, мультитача, `Escape` во время драга и `pointerout`.

## `0.1.0` (Pre-release) — Базовый прототип kotikoty
- Поле `8×8`, 5 пастельных 3D-котиков, лоток из 3 фигур, drag-and-drop и click-to-place, экран загрузки с двумя бегущими котиками, фоновая музыка, звук постановки и настройки.
