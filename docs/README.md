# kotikoty — документация (`v1.8.0`)

Пазл-игра в стиле Block Blast (поле `8×8`) с пастельными 3D-котиками, глянцевым блеском очищаемых линий, схождением фигур от краёв к центру, прозрачными мыльными пузыриками, большими комбо-баннерами, выровненным звуком, автоматическими бесшовными обновлениями, онбордингом игрока с выбором котика, фильтром матов (RU/EN) и общей онлайн-таблицей лидеров (Топ-10) только для настоящих игроков.

[Режимы и правила](GAME_DESIGN.md) · [Наблюдения и проверки](GAMEPLAY_RESEARCH.md) · [Оформление](DESIGN_SYSTEM.md) · [Ресурсы](ASSETS.md) · [Проверки](TESTING.md) · [Замеры](PERFORMANCE.md) · [История версий](CHANGELOG.md)

## Структура проекта

```text
kotikoty/
├── index.html                  # Точка входа с PWA/Apple мета-тегами и разметкой
├── AGENTS.md                   # Инструкции и 3-уровневые правила для ИИ-агентов (AAIF)
├── .github/workflows/ci.yml    # CI-проверка (typecheck, test:ci, build, hygiene & ESM guard)
├── package.json                # Единый источник версии (1.8.0), скрипты и зависимости
├── tsconfig.json               # Строгий TypeScript 7-конфиг (включает src, api, tests)
├── vite.config.ts              # Vite 8 (base: './', __APP_VERSION__, генерация version.json & sw.js)
├── capacitor.config.ts         # Конфиг Capacitor 9 для iOS (SPM) и Android
├── vercel.json                 # Сборка Vite, CSP (worker-src 'self'), кеш SW/version.json/API
├── api/                        # Node.js Vercel Functions (Upstash Redis)
│   ├── leaderboard.ts          # GET/POST /api/leaderboard (rate limit, CORS, метрики)
│   ├── _leaderboardStore.ts    # Согласованная запись профиля и позиции в Redis
│   └── _leaderboardLogic.ts    # Чистая валидация, SHA-256 токены, tie-break (не HTTP-роут)
├── public/
│   ├── manifest.webmanifest    # Манифест PWA (portrait, standalone, раздельные any/maskable)
│   ├── icons/                  # icon-192.png, icon-512.png, apple-touch-icon.png
│   └── assets/
│       ├── fonts/              # Fredoka, Nunito и тексты OFL
│       ├── audio/
│       │   ├── bgm.mp3         # Фоновая музыка (-18.42 dBFS active RMS)
│       │   └── place.wav       # Нормализованный звук постановки (-18.29 dBFS active RMS)
│       └── images/cats/        # 5 спрайтов котиков (grey, orange, black, blue, lavender)
├── src/
│   ├── main.ts                 # Оркестратор, связи модулей, импорт CSS
│   ├── vite-env.d.ts           # Типы Vite и __APP_VERSION__
│   ├── types/game.ts           # Общие интерфейсы и типы
│   ├── core/                   # Чистая платформо-независимая логика
│   │   ├── journey.ts          # Стартовые поля и цели десяти заданий
│   │   ├── shelves.ts          # Сдвиг групп, падение и прогноз
│   │   ├── match.ts            # Ход, очистка, серия, раздача и конец партии
│   │   ├── leaderboard.ts      # Общие ограничения и контракт клиента и сервера
│   │   ├── constants.ts        # Константы, 39 фигур, палитры, баннеры, USER_RESET_EPOCH
│   │   ├── rules.ts            # Правила игры, очки, группировка очисток, баннеры
│   │   ├── balance.ts          # Адаптивный генератор троек и проверка проходимости
│   │   ├── integrity.ts        # Подписанный конверт localStorage и runLedger
│   │   ├── playerName.ts       # Общая проверка и очистка имени
│   │   └── profanity.ts        # Общий клиент+сервер фильтр матов (RU/EN/транслит)
│   ├── platform/               # Граница Web ↔ Native
│   │   ├── player.ts           # Профиль и восстановление рекорда
│   │   ├── storage.ts          # Санитизация имени, миграция, USER_RESET_EPOCH, настройки
│   │   ├── leaderboardApi.ts   # Клиент /api/leaderboard с таймаутом и нормализацией
│   │   ├── nativeBridge.ts     # Фасад Capacitor 9 (Haptics Вкл/Выкл, StatusBar, SplashScreen)
│   │   └── updater.ts          # Автообновление в простое + индикатор во время партии + OtaAdapter
│   ├── engine/                 # Движок эффектов, аудио и загрузки
│   │   ├── gameTimers.ts       # Пауза и сброс таймеров партии
│   │   ├── soundEffects.ts     # Звуки игровых событий
│   │   ├── effectBudget.ts     # Лимиты частиц и разрешения canvas
│   │   ├── audio.ts            # Кривая pow(v, 1.5), SFX-шина, автопауза и единое восстановление
│   │   ├── fx.ts               # Два canvas: искры поля и спрайт мыльных пузыриков 96×96
│   │   └── preloader.ts        # Взвешенная предзагрузка картинок, звука и шрифтов
│   ├── ui/                     # board/, dialogs/, lifecycle, settings, score, updates, elements, renderer
│   └── styles/                 # tokens, board, tray, modals, loader, responsive
├── scripts/                    # Проверка релиза и временных нативных проектов
├── tests/                      # Vitest и браузерные проверки Playwright
└── docs/
    ├── README.md               # Навигация и соглашения проекта
    ├── STACK.md                # Выбор стека и зависимости
    ├── DESIGN_SYSTEM.md        # Визуальные роли, типографика, состояния
    ├── ASSETS.md               # Происхождение и лицензии
    ├── PERFORMANCE.md          # Сравнение сборок и ограничения
    ├── TESTING.md              # Проверки и мобильные сценарии
    ├── GAME_DESIGN.md          # Правила, баланс, очки, комбо-баннеры и Game Over
    ├── GAMEPLAY_RESEARCH.md    # Наблюдения за механиками и результаты проверок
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
npm ci
npm run dev
```

Проверки и production-сборка:

```bash
npm run check && npm run cap:check && npm audit
```

## Правило сопровождения документации

При любом изменении механик, баланса, визуальных эффектов, безопасности, архитектуры или версии необходимо обновлять соответствующие файлы в `docs/`, `README.md`, `AGENTS.md` и добавлять запись в [CHANGELOG.md](CHANGELOG.md) в формате «было → стало».
