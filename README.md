# kotikoty · «Коробка» 1.9.0

[Играть в браузере](https://kotikoty.vercel.app). В версии 1.9.0 доступны «Классика» и «Уровни». Для сравнения версия с четырьмя режимами и исходными портретами сохранена в ветке `archive/v1.8.0` и под тегом `v1.8.0` (`5c1f40c`).

## Как играть

Загрузка автоматически открывает тихое меню. Выбери «Классика» для партии на очки или «Уровни» для сбора фигур. Перетащи фигуру из лотка на поле 8×8 или выбери её и коснись клетки. Полные строки и столбцы исчезают. В заданиях нужно очистить все указанные типы фигур в нужном количестве.

Шестерёнка ставит игру на паузу. В настройках можно изменить громкость, включить вибрацию, начать заново или перейти в меню. Стрелка в задании возвращает к сетке уровней. Выбор начатого уровня восстанавливает последний завершённый ход. Классика начинается с пустой коробки.

## Профиль и рейтинг

Имя и один из пяти аватаров можно выбрать в настройках или в таблице лидеров. Классика учитывает очки и максимальное комбо. В уровнях сравнивается последний пройденный этап. При равном результате тот, кто прошёл его позже, стоит выше с тем же номером места. Повторный проход и смена имени порядок не меняют.

Оба рейтинга используют `/api/leaderboard`. Для общего Топ-10 нужен сервер Vercel с Redis. Обычный Vite preview показывает локальные результаты. Для сравнения версий используй разные порты, чтобы разделить хранилища и Service Worker.

[Правила](docs/GAME_DESIGN.md) · [Оформление](docs/DESIGN_SYSTEM.md) · [Ресурсы и лицензии](docs/ASSETS.md) · [Тестирование](docs/TESTING.md) · [Замеры](docs/PERFORMANCE.md)

## Почему такой стек
- **TypeScript 7 (`strict`)** — ловит ошибки логики и типов до сборки, упрощает рефакторинг и развитие игры.
- **Vite 8** — мгновенный dev-сервер и компактный бандл (`base: './'` одинаково работает на Vercel и внутри iOS/Android WebView).
- **Vitest 5** — быстрые модульные тесты правил, баланса, кривой громкости, вибрации, фильтра матов, API-валидации, хранилища, обновлений и защиты целостности.
- **Capacitor 9** — позволяет упаковать тот же `dist/` в нативные приложения iOS (Swift Package Manager) и Android с тактильной отдачей, нативным splash-экраном и статус-баром без переписывания игры.

## Команды
```bash
nvm use              # Node.js 26 LTS из .nvmrc
npm ci               # точные версии из package-lock.json
npm run dev          # локальный сервер разработки
npm run typecheck    # проверка типов TypeScript
npm run test:ci      # автотесты Vitest
npm run build        # production-сборка в dist/
npm run preview      # локальный предпросмотр dist/
npm run check        # тесты, сборка, зависимости модулей, бюджет JS и манифест
npm run cap:check    # временные проекты iOS и Android после сборки
npm run test:browser # Chrome с обычными и ограниченными возможностями
npm run test:layout  # Chrome, Firefox и WebKit, 20 размеров экрана
npm run test:audio   # проверка выходного сигнала при отключённых динамиках
npm run test:perf    # отдельный терминал при запущенном preview, нужен Chrome
npm run cap:sync     # сборка + синхронизация с Capacitor (после cap add ios/android)
```

## Структура проекта
- `index.html` — точка входа с PWA/Apple мета-тегами и разметкой экранов.
- `public/` — статические ресурсы (`assets/audio`, `assets/fonts`, `icons`, `manifest.webmanifest`).
- `api/` — серверные функции Vercel (`leaderboard.ts`, `_leaderboardLogic.ts`, `_leaderboardStore.ts`) с Upstash Redis.
- `src/types/` — общие TypeScript-типы.
- `src/core/` — чистая игровая логика (`match`, `journey`, `leaderboard`, `constants`, `rules`, `balance`, `integrity`, `playerName`, `profanity`).
- `src/platform/` — платформенный слой (`player`, `storage`, `nativeBridge`, `updater`, `leaderboardApi`).
- `src/engine/` — аудио, таймеры и загрузчик (`audio`, `soundEffects`, `gameTimers`, `preloader`).
- `src/ui/` — поле и ввод (`board/`), окна и рейтинг (`dialogs/`), настройки, пауза, счёт, обновления и DOM-рендерер.
- `src/styles/` — модульные стили, токены, анимации и responsive-адаптация под Apple/Android/Desktop.
- `tests/` — модульные тесты Vitest и сценарии Playwright в `browser/`.
- `.github/workflows/ci.yml` — CI-проверка типов, тестов, сборки, ESM-импортов и гигиены продакшена.
- `AGENTS.md` — компактный стандарт инструкций для ИИ-агентов (AAIF).
- `docs/` — подробная документация: [README](docs/README.md), [GAME_DESIGN](docs/GAME_DESIGN.md), [ARCHITECTURE](docs/ARCHITECTURE.md), [SECURITY](docs/SECURITY.md), [VERSIONING](docs/VERSIONING.md), [MOBILE_ROADMAP](docs/MOBILE_ROADMAP.md), [CHANGELOG](docs/CHANGELOG.md).
