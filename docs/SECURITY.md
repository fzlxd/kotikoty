# Безопасность и целостность данных (`v1.7.1`)

## 1. HTTP-заголовки и CSP (`vercel.json`)

- `Content-Security-Policy`:
  `default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests`
- В собранном `dist/index.html` нет ни одного inline-скрипта, inline-обработчика событий или inline-атрибута `style="..."`.
- `/sw.js` и `/version.json` отдаются с `Cache-Control: no-cache, no-store, must-revalidate`, чтобы исключить зависание старых политик обновления.
- Дополнительно включены `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()`.
- В `capacitor.config.ts` для Android отключён mixed content (`allowMixedContent: false`), для iOS ограничена навигация (`limitsNavigationsToAppBoundDomains: true`).
- `.gitignore` и `.vercelignore` исключают локальные файлы окружения. `.vercelignore` дополнительно исключает тесты, инструкции и документацию из загрузки через CLI. Документация и тесты хранятся в Git.
- Автоматическая проверка CI (`.github/workflows/ci.yml`) контролирует типы, тесты, отсутствие inline-кода, наличие `dist/sw.js` + `dist/version.json` и отсутствие тестовых/seeded констант в продакшене.
- Для 1.7.1 `npm audit` и `npm audit --omit=dev` прошли без замечаний. [GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp) относится к разбору бинарного plist. npm помечает всю ветку 3.x, хотя в установленной 3.1.1 не было функции parseBinary. Для инструментов `@capacitor/cli@9.2.0` выбрана исправленная стабильная ветка `plist@5.2.2` через узкое правило npm overrides. Это за пределами заявленного диапазона `^3.1.0`. При замене CLI правило перестанет действовать. Перед обновлением проверить аудит, чтение и запись Info.plist, временный cap sync и нативные сборки. В браузер и серверный обработчик эта зависимость не входит.

## 2. Защита от XSS

- Вся динамическая отрисовка в `src/ui/renderer.ts` (строки «Таблицы лидеров», empty state, плитки котиков, попапы очков, верхние баннеры) выполняется строго через `document.createElement` + `textContent` / `replaceChildren` — `innerHTML` отсутствует полностью.
- Функция `sanitizePlayerName` в `src/core/playerName.ts` очищает ник от управляющих символов, zero-width/bidi-символов подмены (сохраняя `ZWJ \u200d` для эмодзи), одиночных суррогатов, Zalgo-диакритики, `< > " ' \`` и ограничивает длину до `18` графемных кластеров (`Intl.Segmenter`).

## 3. Защита локального рейтинга, чистота данных и счёта (`src/core/integrity.ts`)

- Записи `kotikoty_leaderboard_v2` и `kotikoty_best_v2` оборачиваются в подписанный конверт `{ v: 2, data, sig }` с солёной двунаправленной контрольной суммой по каноническому JSON.
- При загрузке проверяются версия, подпись и инварианты диапазонов (`0 <= score <= 500000`, `0 <= maxCombo <= 200`, допустимое имя и индекс аватара). Подделанные данные автоматически сбрасываются в **пустой** список `[]` (без фейковых записей).
- **Гигиена продакшен-данных:** тестовые, моковые и предзаполненные игроки полностью запрещены в `src/`, `public/` и `dist/`; устаревшие `seeded: true` записи автоматически вырезаются при загрузке с сохранением реальных игроков.
- Внутри `src/core/match.ts` работает авторитетный журнал партии `createRunLedger()`, независимо пересчитывающий очки по формулам `src/core/rules.ts`.
- Проверки Vitest находятся в `tests/` (84 теста в 15 файлах при установленном Redis).
- Одноразовый сброс пользовательских данных (`USER_RESET_EPOCH` в `src/core/constants.ts`) выполняется только по явному запросу владельца проекта и сохраняет настройки звука/вибрации.
- **Безопасность онлайн-лидерборда (`api/leaderboard.ts`):**
  - Авторизация владения профилем по `playerId` (UUID v4) + SHA-256 `playerToken` с `timingSafeEqual` (чужой токен → `403`).
  - Rate limiting в Redis по хешу IP (`120 GET/мин`, `30 POST/мин` → `429`), лимит тела запроса `4 KB` (`413`), строгая проверка диапазонов очков/комбо/аватара, запрет на 0-очковые «пустые» записи и монотонный рост рекорда.
  - Серверная повторная санитизация и **фильтр матов/непотребств** (`src/core/profanity.ts`: RU/EN/транслит + защита от обходов `х.у.й`, `f*u*c*k`, `п1зд@`, `cyka`).
  - Строгий CORS allowlist (`https://kotikoty.vercel.app`, `capacitor://localhost`, `https://localhost`, `http://localhost:*`), `Cache-Control: no-store` на `/api/*`.
- Глобальные переменные в `window` отсутствуют.

## 4. Запись результатов

`api/_leaderboardStore.ts` передаёт значения аргументами Redis-скрипта. Если профиль уже существует, сервер проверяет идентификатор и токен и вычисляет независимые максимумы очков и серии. Скрипт обновляет ZSET и Hash только при совпадении ожидаемого исходного профиля. При конфликте повторяется проверка актуальной записи, максимум пять вызовов. Повреждённая или исчезнувшая во время записи строка не перезаписывается. Чужой токен отклоняется. Новый профиль с нулевым результатом не создаётся.

Для счётчика запросов INCR и EXPIRE с NX выполняются вместе. Срок действующего окна не продлевается. Тело POST ограничено 4 096 байтами и при отсутствии Content-Length. Имя должно быть строкой. Вместо сырых исключений хранилища обработчик регистрирует категорию исхода и время. В [GitHub Actions](https://docs.github.com/en/actions/reference/security/secure-use) используются SHA действий, чтение репозитория и checkout без сохранения учётных данных.

## 5. Границы защиты

Текущая гибридная модель (клиент + Node.js Vercel Function `/api/leaderboard` + Upstash Redis) защищает от случайных сбоев, XSS, подмены чужого профиля (`403` по SHA-256 `playerToken`), флуда (`429` IP rate limiting), мата/оскорблений (`400` RU/EN фильтр) и очевидных подделок диапазона (`score > 500000` → `400`).

Так как расчёт ходов выполняется в браузере игрока, клиентский `runLedger` и подпись `localStorage` **не могут** полностью исключить целенаправленную модификацию JS-кода в DevTools для отправки правдоподобного поддельного счёта. Если в будущем потребуется строгий античит для соревновательных сезонов, понадобится серверная проверка журнала ходов (replay) и/или интеграция с Apple Game Center / Google Play Games Services.
