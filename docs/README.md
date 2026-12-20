# kotikoty — документация (`v1.2.0`)

Пазл-игра в стиле Block Blast (поле `8×8`) с пастельными 3D-котиками, глянцевым блеском очищаемых линий, схождением фигур от краёв к центру, прозрачными мыльными пузыриками, большими комбо-баннерами, выровненным звуком, бесшовными обновлениями, онбордингом игрока и локальной таблицей лидеров только для настоящих игроков.

## Структура проекта

```text
kotikoty/
├── index.html                  # Точка входа с PWA/Apple мета-тегами и разметкой
├── AGENTS.md                   # Инструкции и 3-уровневые правила для ИИ-агентов (AAIF)
├── .github/workflows/ci.yml    # CI-проверка (typecheck, test:ci, build, hygiene guard)
├── package.json                # Единый источник версии (1.2.0), скрипты и зависимости
├── tsconfig.json               # Строгий TypeScript 7-конфиг
├── vite.config.ts              # Vite 8 (base: './', __APP_VERSION__, генерация version.json & sw.js)
├── capacitor.config.ts         # Конфиг Capacitor 9 для iOS (SPM) и Android
├── vercel.json                 # Сборка Vite, CSP (worker-src 'self'), кеш SW/version.json
├── public/
│   ├── manifest.webmanifest    # Манифест PWA (portrait, standalone, #f2ebff)
│   ├── icons/                  # icon-192.png, icon-512.png, apple-touch-icon.png
│   └── assets/
│       ├── audio/
│       │   ├── bgm.mp3         # Фоновая музыка (-18.42 dBFS active RMS)
│       │   └── place.wav       # Нормализованный звук постановки (-18.29 dBFS active RMS)
│       └── images/cats/        # 5 спрайтов котиков (grey, orange, black, blue, lavender)
├── src/
│   ├── main.ts                 # Оркестратор, состояние партии, ввод, импорт CSS
│   ├── vite-env.d.ts           # Типы Vite и __APP_VERSION__
│   ├── types/game.ts           # Общие интерфейсы и типы
│   ├── core/                   # Чистая платформо-независимая логика
│   │   ├── constants.ts        # Константы, 37 фигур, палитры, тексты баннеров
│   │   ├── rules.ts            # Правила игры, очки, группировка очисток, баннеры
│   │   ├── balance.ts          # Адаптивный генератор троек и проверка проходимости
│   │   └── integrity.ts        # Подписанный конверт localStorage и runLedger
│   ├── platform/               # Граница Web ↔ Native
│   │   ├── storage.ts          # Санитизация имени, миграция, очистка legacy seeded, настройки
│   │   ├── nativeBridge.ts     # Фасад Capacitor 9 (Haptics, StatusBar, SplashScreen)
│   │   └── updater.ts          # Бесшовные обновления Web/PWA (SW) и OtaAdapter для Capacitor
│   ├── engine/                 # Движок эффектов, аудио и загрузки
│   │   ├── audio.ts            # Кривая pow(v, 1.5), SFX-шина с компрессором, BGM/SFX
│   │   ├── fx.ts               # Два canvas: искры поля и прозрачные мыльные пузырики
│   │   └── preloader.ts        # Взвешенная предзагрузка картинок, звука и шрифтов
│   ├── ui/renderer.ts          # Безопасный DOM-рендер (textContent), попапы, баннеры, empty state
│   └── styles/                 # tokens, board, tray, modals, loader, responsive
├── tests/                      # Vitest-тесты (rules, balance, integrity, storage, updater, audio, haptics)
└── docs/
    ├── README.md               # Навигация и соглашения проекта
    ├── GAME_DESIGN.md          # Правила, баланс, очки, комбо-баннеры и Game Over
    ├── ARCHITECTURE.md         # Слои модулей, CSS, safe-area, анимации и звук
    ├── SECURITY.md             # Модель угроз, CSP, защита от XSS и целостность данных
    ├── VERSIONING.md           # Правила SemVer, тегов, релизов Web/App Store/Google Play
    ├── MOBILE_ROADMAP.md       # Подготовка и публикация в App Store и Google Play
    └── CHANGELOG.md            # История изменений (было → стало)
```

## Соглашения по коду и именованию

- Папки и файлы кода: `kebab-case` для CSS (`responsive.css`) и `camelCase` для TS (`nativeBridge.ts`).
- Документация: `UPPER_SNAKE_CASE.md` в папке `docs/`.
- TypeScript: строгий режим (`strict: true`, `noUnusedLocals`, `noUnusedParameters`), никаких глобальных переменных в `window`, внутренние хелперы не экспортируются без нужды.
- Безопасность DOM: никаких шаблонных `innerHTML` с пользовательскими строками — только `createElement` + `textContent`.
- Чистота продакшен-данных: тестовые/мок/демо-записи (например, фейковые строки рейтинга) запрещены в `src/`, `public/`, `dist/` — все фикстуры живут строго в `tests/`.
- Бесшовность обновлений: активная партия никогда не перезагружается принудительно; скачанное обновление ждёт безопасного момента.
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

При любом изменении механик, баланса, визуальных эффектов, безопасности, архитектуры или версии необходимо обновлять соответствующие файлы в `docs/` и добавлять запись в [CHANGELOG.md](CHANGELOG.md) в формате «было → стало».
