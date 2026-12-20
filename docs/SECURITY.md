# Безопасность и целостность данных (`v1.1.0`)

## 1. HTTP-заголовки и CSP (`vercel.json`)

- `Content-Security-Policy`:
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests`
- В собранном `dist/index.html` нет ни одного inline-скрипта, inline-обработчика событий или inline-атрибута `style="..."`.
- Дополнительно включены `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()`.
- В `capacitor.config.ts` для Android отключён mixed content (`allowMixedContent: false`), для iOS ограничена навигация (`limitsNavigationsToAppBoundDomains: true`).
- В `.gitignore` и `.vercelignore` исключены `.env`, `.env.*`, `AGENTS.md`, `docs/`, `tests/`, `README.md`.
- Зависимости проверены через `npm audit`: **0 уязвимостей** (`info/low/moderate/high/critical = 0`).

## 2. Защита от XSS

- Вся динамическая отрисовка в `src/ui/renderer.ts` (строки «Таблицы лидеров», плитки котиков, попапы очков, верхние баннеры) выполняется строго через `document.createElement` + `textContent` / `replaceChildren` — `innerHTML` отсутствует полностью.
- Функция `sanitizePlayerName` в `src/platform/storage.ts` очищает ник от управляющих символов, zero-width/bidi-символов подмены, `< > " ' \`` и ограничивает длину до `18` символов.

## 3. Защита локального рейтинга и счёта (`src/core/integrity.ts`)

- Записи `kotikoty_leaderboard_v2` и `kotikoty_best_v2` оборачиваются в подписанный конверт `{ v: 2, data, sig }` с солёной двунаправленной контрольной суммой по каноническому JSON.
- При загрузке проверяются версия, подпись и инварианты диапазонов (`0 <= score <= 500000`, `0 <= maxCombo <= 200`, допустимое имя и индекс аватара). Подделанные данные автоматически сбрасываются.
- Внутри `src/main.ts` работает авторитетный журнал партии `createRunLedger()`, независимо пересчитывающий очки по формулам `src/core/rules.ts`.
- Все 18 ключевых инвариантов покрыты автотестами Vitest (`tests/`).
- Глобальные переменные в `window` отсутствуют.

## 4. Честные границы клиентской безопасности

Так как игра работает полностью локально без бэкенда, клиентская подпись и `runLedger` защищают от случайных сбоев, XSS, инъекций и простых правок `localStorage`, но **не могут** гарантировать абсолютную защиту от целенаправленной модификации JS-кода в DevTools.

Для будущей глобальной онлайн-таблицы лидеров потребуется серверная валидация ходов и сохранение рекордов на стороне сервера (например, Vercel Functions + Postgres, Supabase или Game Center / Play Games Services).
