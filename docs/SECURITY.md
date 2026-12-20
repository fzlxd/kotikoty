# Безопасность и целостность данных (`v1.4.0`)

## 1. HTTP-заголовки и CSP (`vercel.json`)

- `Content-Security-Policy`:
  `default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests`
- В собранном `dist/index.html` нет ни одного inline-скрипта, inline-обработчика событий или inline-атрибута `style="..."`.
- `/sw.js` и `/version.json` отдаются с `Cache-Control: no-cache, no-store, must-revalidate`, чтобы исключить зависание старых политик обновления.
- Дополнительно включены `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()`.
- В `capacitor.config.ts` для Android отключён mixed content (`allowMixedContent: false`), для iOS ограничена навигация (`limitsNavigationsToAppBoundDomains: true`).
- В `.gitignore` и `.vercelignore` исключены `.env`, `.env.*`, `AGENTS.md`, `docs/`, `tests/`, `README.md`.
- Автоматическая проверка CI (`.github/workflows/ci.yml`) контролирует типы, тесты, отсутствие inline-кода, наличие `dist/sw.js` + `dist/version.json` и отсутствие тестовых/seeded констант в продакшене.
- Зависимости проверены через `npm audit`: **0 уязвимостей** (`info/low/moderate/high/critical = 0`).

## 2. Защита от XSS

- Вся динамическая отрисовка в `src/ui/renderer.ts` (строки «Таблицы лидеров», empty state, плитки котиков, попапы очков, верхние баннеры) выполняется строго через `document.createElement` + `textContent` / `replaceChildren` — `innerHTML` отсутствует полностью.
- Функция `sanitizePlayerName` в `src/platform/storage.ts` очищает ник от управляющих символов, zero-width/bidi-символов подмены (сохраняя `ZWJ \u200d` для эмодзи), одиночных суррогатов, Zalgo-диакритики, `< > " ' \`` и ограничивает длину до `18` графемных кластеров (`Intl.Segmenter`).

## 3. Защита локального рейтинга, чистота данных и счёта (`src/core/integrity.ts`)

- Записи `kotikoty_leaderboard_v2` и `kotikoty_best_v2` оборачиваются в подписанный конверт `{ v: 2, data, sig }` с солёной двунаправленной контрольной суммой по каноническому JSON.
- При загрузке проверяются версия, подпись и инварианты диапазонов (`0 <= score <= 500000`, `0 <= maxCombo <= 200`, допустимое имя и индекс аватара). Подделанные данные автоматически сбрасываются в **пустой** список `[]` (без фейковых записей).
- **Гигиена продакшен-данных:** тестовые, моковые и предзаполненные игроки полностью запрещены в `src/`, `public/` и `dist/`; устаревшие `seeded: true` записи автоматически вырезаются при загрузке с сохранением реальных игроков.
- Внутри `src/main.ts` работает авторитетный журнал партии `createRunLedger()`, независимо пересчитывающий очки по формулам `src/core/rules.ts`.
- Все 40 ключевых инвариантов покрыты автотестами Vitest (`tests/`).
- **Безопасность онлайн-лидерборда (`api/leaderboard.ts`):**
  - Авторизация владения профилем по `playerId` (UUID v4) + SHA-256 `playerToken` с `timingSafeEqual` (чужой токен → `403`).
  - Rate limiting в Redis по хешу IP (`120 GET/мин`, `30 POST/мин` → `429`), лимит тела запроса `4 KB` (`413`), строгая проверка диапазонов очков/комбо/аватара, запрет на 0-очковые «пустые» записи и монотонный рост рекорда.
  - Серверная повторная санитизация и **фильтр матов/непотребств** (`src/core/profanity.ts`: RU/EN/транслит + защита от обходов `х.у.й`, `f*u*c*k`, `п1зд@`, `cyka`).
  - Строгий CORS allowlist (`https://kotikoty.vercel.app`, `capacitor://localhost`, `https://localhost`, `http://localhost:*`), `Cache-Control: no-store` на `/api/*`.
- Глобальные переменные в `window` отсутствуют.

## 4. Честные границы клиентской безопасности

Так как игра работает полностью локально без бэкенда, клиентская подпись и `runLedger` защищают от случайных сбоев, XSS, инъекций и простых правок `localStorage`, но **не могут** гарантировать абсолютную защиту от целенаправленной модификации JS-кода в DevTools.

Для будущей глобальной онлайн-таблицы лидеров потребуется серверная валидация ходов и сохранение рекордов на стороне сервера (например, Vercel Functions + Postgres, Supabase или Game Center / Play Games Services).
