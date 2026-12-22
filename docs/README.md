# kotikoty — документация (`v1.5.0`)

Пазл-игра в стиле Block Blast (поле `8×8`) с разноцветными спящими котятами, глянцевым блеском очищаемых линий, схождением фигур от краёв к центру, прозрачными мыльными пузыриками, большими комбо-баннерами, выровненным звуком, автоматическими бесшовными обновлениями, онбордингом игрока с выбором котика, фильтром матов (RU/EN) и общей онлайн-таблицей лидеров (Топ-10) только для настоящих игроков.

[Происхождение графики, шрифтов и фона](ARTWORK.md)

## Структура проекта

```text
kotikoty/
├── index.html                  # Точка входа с PWA/Apple мета-тегами и разметкой
├── AGENTS.md                   # Инструкции и 3-уровневые правила для ИИ-агентов (AAIF)
├── .github/workflows/ci.yml    # CI-проверка (typecheck, test:ci, build, hygiene & ESM guard)
├── package.json                # Единый источник версии (1.5.0), скрипты и зависимости
├── tsconfig.json               # Строгий TypeScript 7-конфиг (включает src, api, tests)
├── vite.config.ts              # Vite 8 (base: './', __APP_VERSION__, генерация version.json & sw.js)
├── capacitor.config.ts         # Конфиг Capacitor 9 для iOS (SPM) и Android
├── vercel.json                 # Сборка Vite, CSP (worker-src 'self'), кеш SW/version.json/API
├── api/                        # Node.js Vercel Functions (Upstash Redis)
│   ├── leaderboard.ts          # GET/POST /api/leaderboard (rate limit, CORS, метрики)
│   └── _leaderboardLogic.ts    # Чистая валидация, SHA-256 токены, tie-break (не HTTP-роут)
├── public/
│   ├── manifest.webmanifest    # Манифест PWA (portrait, standalone, раздельные any/maskable)
│   ├── icons/                  # garden-icon-192.png, garden-icon-512.png, garden-apple-touch-icon.png
│   └── assets/
│       ├── audio/
│       │   ├── bgm.mp3         # Фоновая музыка (-18.42 dBFS active RMS)
│       │   └── place.wav       # Нормализованный звук постановки (-18.29 dBFS active RMS)
│       ├── fonts/              # Nunito, DynaPuff и лицензии OFL
│       ├── images/garden/      # Кнопки, рамки и украшения Garden Cozy
│       └── images/cats/        # 5 спящих котят WebP
├── src/
│   ├── main.ts                 # Оркестратор, состояние партии, ввод, импорт CSS
│   ├── vite-env.d.ts           # Типы Vite и __APP_VERSION__
│   ├── types/game.ts           # Общие интерфейсы и типы
│   ├── core/                   # Чистая платформо-независимая логика
│   │   ├── constants.ts        # Константы, 37 фигур, палитры, баннеры, USER_RESET_EPOCH
│   │   ├── rules.ts            # Правила игры, очки, группировка очисток, баннеры
│   │   ├── balance.ts          # Адаптивный генератор троек и проверка проходимости
│   │   ├── integrity.ts        # Подписанный конверт localStorage и runLedger
│   │   └── profanity.ts        # Общий клиент+сервер фильтр матов (RU/EN/транслит)
│   ├── platform/               # Граница Web ↔ Native
│   │   ├── storage.ts          # Санитизация имени, миграция, USER_RESET_EPOCH, настройки
│   │   ├── leaderboardApi.ts   # Клиент /api/leaderboard с таймаутом и нормализацией
│   │   ├── nativeBridge.ts     # Фасад Capacitor 9 (Haptics Вкл/Выкл, StatusBar, SplashScreen)
│   │   └── updater.ts          # Автообновление в простое + индикатор во время партии + OtaAdapter
│   ├── engine/                 # Движок эффектов, аудио и загрузки
│   │   ├── audio.ts            # Кривая pow(v, 1.5), SFX-шина, автопауза и единое восстановление
│   │   ├── fx.ts               # Два canvas: искры поля и спрайт мыльных пузыриков 96×96
│   │   ├── gardenSky.ts        # Пастельный фон WebGL с резервным градиентом CSS
│   │   └── preloader.ts        # Взвешенная предзагрузка картинок, звука и шрифтов
│   ├── ui/renderer.ts          # Безопасный DOM-рендер (textContent), попапы, баннеры, empty state
│   └── styles/                 # tokens, board, tray, modals, loader, responsive
├── tests/                      # Vitest-тесты (rules, balance, integrity, profanity, leaderboardApi, storage, updater, audio, haptics)
└── docs/
    ├── README.md               # Навигация и соглашения проекта
    ├── GAME_DESIGN.md          # Правила, баланс, очки, комбо-баннеры и Game Over
    ├── ARCHITECTURE.md         # Слои модулей, CSS, кроссбраузерность, обновления, API и звук
    ├── SECURITY.md             # Модель угроз, CSP, серверная валидация, XSS и целостность
    ├── VERSIONING.md           # Правила SemVer, тегов, релизов Web/App Store/Google Play
    ├── MOBILE_ROADMAP.md       # Подготовка и публикация в App Store и Google Play
    └── CHANGELOG.md            # История изменений (было → стало)
```

## Соглашения по коду и именованию

- Папки и файлы кода: `kebab-case` для CSS (`responsive.css`) и `camelCase` для TS (`nativeBridge.ts`).
- Документация: `UPPER_SNAKE_CASE.md` в папке `docs/`.
- TypeScript: строгий режим (`strict: true`, `noUnusedLocals`, `noUnusedParameters`), никаких глобальных переменных в `window`.
- Единое дерево модулей и отсутствие дублей: строгий поток зависимостей `core` → `platform` → `engine` → `ui` → `main`; кроссплатформенная логика строится на feature-detection и поведении движка (без UA-костылей в `core/` и `engine/`); мёртвые ветки, дублирующиеся хелперы и служебный мусор удаляются сразу.
- Относительные импорты внутри `api/` (`"type": "module"`): **всегда** с явным расширением `.js` (`./_leaderboardLogic.js`, `../src/core/profanity.js`).
- Безопасность DOM: никаких шаблонных `innerHTML` с пользовательскими строками — только `createElement` + `textContent`.
- Чистота продакшен-данных: тестовые/мок/демо-записи запрещены в `src/`, `public/`, `dist/` и не должны оставаться в живом Upstash Redis — все фикстуры живут строго в `tests/`.
- Бесшовность обновлений: в простое/при обновлении сайта новая версия ставится автоматически; во время активной партии игра не перезагружается — появляются только точка на шестерёнке и кнопка в «Настройках» (без нижней плашки `#update-toast`).
- Кроссбраузерность: `vh` перед `dvh` (`@supports (height: 100dvh)`), `button, input { font-family: inherit }`, инпуты `>= 16px`, `-webkit-text-fill-color: transparent` на градиентном тексте, стандартный `font-weight`, `-webkit-clip-path`, `::-moz-range-track`, fallback для `ctx.roundRect`, раздельные `any`/`maskable` иконки манифеста.
- Беззвучное тестирование: любые автоматические браузерные тесты запускать строго с `--mute-audio`.
- Версионирование: строго по [VERSIONING.md](VERSIONING.md), единственный источник правды — `package.json` (`"version"`).

## Локальный запуск

```bash
npm install
npm run dev
```

Проверки и production-сборка:

```bash
npm run typecheck && npm run test:ci && npm run build
```

## Правило сопровождения документации

При любом изменении механик, баланса, визуальных эффектов, безопасности, архитектуры или версии необходимо обновлять соответствующие файлы в `docs/`, `README.md`, `AGENTS.md` и добавлять запись в [CHANGELOG.md](CHANGELOG.md) в формате «было → стало».
