# kotikoty

Уютный пазл `8×8` в стиле Block Blast с разноцветными спящими котятами, комбо-баннерами, прозрачными мыльными пузыриками, выровненным звуком, общей онлайн-таблицей лидеров (Топ-10) и фильтром матов (RU/EN).

- **Версия:** `v1.5.0` (единый стандарт [SemVer](docs/VERSIONING.md))
- **Живая версия:** [https://kotikoty.vercel.app](https://kotikoty.vercel.app)
- **Релизы:** [GitHub Releases](https://github.com/fzlxd/kotikoty/releases)

## Возможности
- **Общая онлайн-таблица лидеров (Топ-10):** единый рейтинг для всех устройств через Vercel Functions (`/api/leaderboard`) и **Upstash Redis** (`fra1`), с уникальным ID/токеном владельца, показом вашего места ниже `•••`, если вы `#11+`, и мягким офлайн-fallback на локальный рейтинг.
- **Фильтр матов и непотребств (RU/EN + транслит):** единый модуль `src/core/profanity.ts` проверяет имена и на клиенте, и на сервере (ловит пробелы/точки, повторы букв, leetspeak и подмену похожих букв, сохраняя обычные слова и клички котиков).
- Пять спящих котят различаются по позе и цвету. Каждый помещается внутри квадратной рамки Garden Cozy на поле, в лотке и в профиле. Пастельный фон медленно движется вправо и остаётся неподвижным при включённом уменьшении движения. [Источники оформления](docs/ARTWORK.md).
- Тап по полю ставит фигуру только на выбранную клетку. При ошибке выбор сохраняется. В горизонтальном режиме перетаскиванием можно достать до нижнего ряда.
- Поле `8×8`, 37 невращающихся фигур, адаптивный баланс и спасение на плотных досках (`src/core/balance.ts`).
- Глянцевый диагональный блеск на **только** очищаемых плитках, схождение от краёв к центру с прозрачными мыльными пузыриками (предрендеренный спрайт `96×96` без лишней нагрузки на GPU) и всплывающими очками `+N` в центре фигуры.
- Большие верхние баннеры (`Круто!`, `Мурр-классно!`, `Мяутильно!`, `Пушисто круто!`, `Мяувосхитительно!`, `Котолегенда!`, `Идеальная очистка!`, `Новый рекорд!`).
- **Профиль с выбором котика и честный рейтинг:** выбор аватарки из 5 спящих котят и имени при старте и при редактировании. При смене имени сохраняются рекорд и лучшее комбо. В конце партии при недоступности сервера место подписано «Локально». В игре доступен глобальный Топ-10 без фейковых/тестовых записей (автоматическая очистка старых `seeded` строк и офлайн fallback).
- **Бесшовные обновления (Web/PWA + основа для Mobile OTA):** `sw.js` кеширует файлы с `{ cache: 'reload' }`; при обновлении сайта или в простое новая версия **устанавливается автоматически**. Если обновление вышло прямо во время активной партии, игра не прерывается — на шестерёнке появляется точка `#settings-update-dot` и кнопка обновления внутри «Настроек» (плюс авто-применение по «Новая игра» / «Играть снова»).
- **Выровненный звук:** единая перцептивная кривая громкости `pow(v, 1.5)` для музыки и всех SFX (`0% = тишина`, `1% = -60 dB`, `50% = -9.03 dB`, `100% = 0 dB`) + DSP-нормализация `place.wav`, шина с `DynamicsCompressorNode`, автопауза в фоне и единое кроссплатформенное восстановление на всех устройствах и браузерах (`navigator.audioSession = 'playback'` по feature-detection, отложенный `suspend() → resume()`, watchdog по `currentTime` и синхронное пересоздание зависшего/прерванного/закрытого контекста).
- **Вибрация (переключатель Вкл/Выкл):** компактный 3D-тумблер без ползунка — чёткие паттерны `navigator.vibrate` на Android, `@capacitor/haptics` Taptic Engine в нативных приложениях iOS/Android и встроенный вьюпорт-прокси `<input type="checkbox" switch>` для iOS 17.4–18+ Safari (системная веб-вибрация `navigator.vibrate` на iOS Safari заблокирована на уровне ОС).
- **Кроссбраузерность, PWA и готовность к App Store / Google Play:** `manifest.webmanifest` с раздельными `any`/`maskable` иконками `192/512`, `apple-touch-icon`, `vh`/`dvh`-фолбеки, `16px` инпут без автозума на iOS, `-webkit-*` и Firefox-префиксы, `safe-area-inset-*`, адаптация под iPhone SE, iPhone 15/16, Pro Max, Android, iPad, landscape и desktop, а также мост **Capacitor 9** (`@capacitor/haptics`, `@capacitor/status-bar`, `@capacitor/splash-screen`).
- **Безопасность и CI:** строгий `Content-Security-Policy` (`worker-src 'self'`, `manifest-src 'self'`, `upgrade-insecure-requests`), `COOP`/`CORP`, расширенная `Permissions-Policy`, нулевой `innerHTML`, санитизация имён, подписанный конверт `localStorage`, авторитетный `runLedger` и GitHub Actions CI-проверка (`.github/workflows/ci.yml`).

## Почему такой стек
- **TypeScript 7 (`strict`)** — ловит ошибки логики и типов до сборки, упрощает рефакторинг и развитие игры.
- **Vite 8** — мгновенный dev-сервер и компактный бандл (`base: './'` одинаково работает на Vercel и внутри iOS/Android WebView).
- **Vitest 5** — быстрые модульные тесты правил, баланса, кривой громкости, вибрации, фильтра матов, API-валидации, хранилища, обновлений и защиты целостности.
- **Capacitor 9** — позволяет упаковать тот же `dist/` в нативные приложения iOS (Swift Package Manager) и Android с тактильной отдачей, нативным splash-экраном и статус-баром без переписывания игры.

## Команды
```bash
npm install          # установить зависимости
npm run dev          # локальный сервер разработки
npm run typecheck    # проверка типов TypeScript
npm run test:ci      # автотесты Vitest
npm run build        # production-сборка в dist/
npm run preview      # локальный предпросмотр dist/
npm run cap:sync     # сборка + синхронизация с Capacitor (после cap add ios/android)
```

## Структура проекта
- `index.html` — точка входа с PWA/Apple мета-тегами и разметкой экранов.
- `public/` — статические ресурсы (`assets/audio`, `assets/images/cats`, `icons`, `manifest.webmanifest`).
- `api/` — серверные функции Vercel (`leaderboard.ts`, `_leaderboardLogic.ts`) с Upstash Redis.
- `src/types/` — общие TypeScript-типы.
- `src/core/` — чистая игровая логика (`constants`, `rules`, `balance`, `integrity`, `profanity`).
- `src/platform/` — платформенный слой (`storage`, `nativeBridge`, `updater`, `leaderboardApi`).
- `src/engine/` — аудио, частицы/мыльные пузырики и загрузчик (`audio`, `fx`, `gardenSky`, `preloader`).
- `src/ui/` — чистый DOM-рендерер (`renderer`).
- `src/styles/` — модульные стили, токены, анимации и responsive-адаптация под Apple/Android/Desktop.
- `tests/` — Vitest unit-тесты (`rules`, `balance`, `integrity`, `profanity`, `leaderboardApi`, `storage`, `updater`, `audio`, `haptics`).
- `.github/workflows/ci.yml` — CI-проверка типов, тестов, сборки, ESM-импортов и гигиены продакшена.
- `AGENTS.md` — компактный стандарт инструкций для ИИ-агентов (AAIF).
- `docs/` — подробная документация: [README](docs/README.md), [GAME_DESIGN](docs/GAME_DESIGN.md), [ARCHITECTURE](docs/ARCHITECTURE.md), [SECURITY](docs/SECURITY.md), [VERSIONING](docs/VERSIONING.md), [MOBILE_ROADMAP](docs/MOBILE_ROADMAP.md), [CHANGELOG](docs/CHANGELOG.md).
