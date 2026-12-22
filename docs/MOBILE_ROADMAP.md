# Мобильная сборка (Capacitor 9: App Store и Google Play)

Проект `kotikoty` построен на `TypeScript 7 + Vite 8 (base: './') + Capacitor 9`, поэтому вся сборка `dist/` напрямую переиспользуется в нативных контейнерах **iOS (WKWebView)** и **Android (WebView)** без переписывания кода игры.

## Что уже подготовлено в v1.7.1

- `npm ci` устанавливает ядро, CLI, Android и iOS одной версии 9.2.0. После `npm run check` команда `npm run cap:check` создаёт временные платформы, синхронизирует плагины, сверяет appId и файлы сборки, проверяет чтение и запись Info.plist, затем удаляет временные проекты. Для выпуска нужны отдельные подписанные сборки и тесты на устройствах.
- По [требованиям Capacitor 9](https://capacitorjs.com/docs/updating/9-0) нужны Node.js 24+, Xcode 27+, iOS 16+, Android minSdk 26 и compile/target SDK 37. Проект использует Node.js 26 LTS. Перед каждой отправкой сверить [требования Apple](https://developer.apple.com/support/upcoming-requirements/) и [Google Play](https://developer.android.com/google/play/requirements/target-sdk).
- `capacitor.config.ts` (`appId: app.kotikoty.game`, `webDir: dist`, `contentInset: 'never'`, `overlaysWebView: true`, `backgroundColor: '#f2ebff'`).
- `src/platform/nativeBridge.ts` — единый фасад для `@capacitor/haptics` (тумблер Вкл/Выкл + анти-усталостный троттлинг), `@capacitor/status-bar`, `@capacitor/splash-screen` с безопасным fallback для браузера.
- `src/platform/updater.ts` — готовый интерфейс `OtaAdapter` (`notifyAppReady`, `checkForUpdate`, `applyPendingUpdate`) и проверка совместимости `minNativeVersion` (браузерный SW автоматически отключается внутри Capacitor).
- `public/icons/` (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`) и `public/manifest.webmanifest`.
- `safe-area-inset-*`, блокировка rubber-band скролла/выделения/touch-callout, адаптация под iPhone SE, iPhone 15/16, iPhone Pro Max, iPad и landscape.
- Чистая модульная граница: `src/core/` полностью не зависит от DOM и платформы.
- В манифесте `minNativeVersion` равна `1.7.0`. Публичный номер в магазине и совместимость нативного контейнера описаны в [VERSIONING.md](VERSIONING.md).

## До отправки в магазины

Подтвердить [права на ресурсы](ASSETS.md), подготовить адаптивные Android-иконки, нативные экраны запуска, проверить библиотечные privacy manifests и фактическую обработку данных. На устройстве проверить системные панели, safe areas, AVAudioSession, возврат после звонка, тактильный отклик и холодный офлайн-старт. Временная синхронизация не проверяет сборку Gradle, подпись, архивирование, TestFlight или Play Console. Список сценариев — в [TESTING.md](TESTING.md).

## Шаги для публикации в App Store (iOS)
1. Установите **Xcode 27+** (актуальную версию с iOS SDK) и войдите в **Apple Developer Program**.
2. В корне проекта выполните:
   ```bash
   npm ci
   npx cap add ios
   npm run cap:sync
   npx cap open ios
   ```
   Capacitor 9 использует **Swift Package Manager (SPM)** по умолчанию — CocoaPods больше не требуется.
3. В Xcode:
   - Укажите Team, Signing & Capabilities и проверьте `Bundle Identifier` (`app.kotikoty.game`).
   - Проверьте необходимость `PrivacyInfo.xcprivacy` для приложения и SDK по [документации Apple](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files). Заявления о сборе данных должны совпадать с поведением приложения.
   - Настройте ориентацию `Portrait` для iPhone и проверьте `iPad` layout.
   - Убедитесь, что используются нативные иконки и `LaunchScreen` (`#f2ebff`), чтобы приложение соответствовало **App Store Review Guideline 4.2** (используются нативный splash, haptics, оффлайн-работа и безопасные зоны).
4. Архивация и отправка: `Product -> Archive -> Distribute App -> App Store Connect`.

## Шаги для публикации в Google Play (Android)
1. Установите **Android Studio** и настройте Android SDK 37 и совместимый JDK из поставки Android Studio.
2. В корне проекта выполните:
   ```bash
   npm ci
   npx cap add android
   npm run cap:sync
   npx cap open android
   ```
3. В Android Studio:
   - Настройте `versionCode`/`versionName` и ключ подписи (Upload Key / Play App Signing).
   - Заблокируйте ориентацию при желании через `AndroidManifest.xml` (`android:screenOrientation="portrait"`).
   - Соберите подписанный **AAB** (`Build -> Generate Signed Bundle / APK`) и загрузите в **Google Play Console**.

## Рекомендации для будущих релизов
- **Глобальный онлайн-лидерборд и фильтр матов (подключены в `v1.4.0–v1.4.3`):** нативные сборки Capacitor автоматически обращаются к `https://kotikoty.vercel.app/api/leaderboard` (`CORS` разрешает `capacitor://localhost` и `https://localhost`); общий модуль `src/core/profanity.ts` проверяет имена на клиенте и сервере, а одноразовый сброс базы управляется через `USER_RESET_EPOCH`. При желании позже можно дополнительно связать рекорды с Game Center / Play Games Services.
- **Оплата и реклама (если понадобятся):** использовать только нативные SDK-плагины сторов (например, RevenueCat / официальный AdMob Capacitor plugin), никогда не использовать веб-чекаут для цифровых товаров.
- **Бесшовные OTA-обновления (рекомендуемая схема):** подключить `@capgo/capacitor-updater` (или Capawesome Live Update) через готовый интерфейс `OtaAdapter` в `src/platform/updater.ts`:
  1. При старте обязательно вызывать `notifyAppReady()` — если новый бандл упадёт при запуске, плагин автоматически откатит игру на предыдущую рабочую версию.
  2. Новые веб-бандлы (`dist/`) скачиваются тихо в фоне: в простое/при запуске ставятся автоматически, а во время активной партии ждут завершения — игрок видит точку на шестерёнке и кнопку внутри «Настроек» (плюс авто-применение по «Играть снова» / «Новая игра»).
  3. Сверять `version.json → minNativeVersion` с версией бинарника: JS/CSS/баланс/ассеты обновляются по OTA, а любые изменения нативных Capacitor-плагинов идут через App Store Phased Release и Google Play Staged Rollout.
  4. Соблюдать **Apple App Store Review Guideline 2.5.2** и правила Google Play: OTA меняет только HTML/JS/CSS-слой без изменения основного назначения приложения и без обхода биллинга сторов.
- **Звук в iOS:** перед выпуском протестировать на физическом iPhone переключатель бесшумного режима (Silent Switch) и возврат из фона. При переключении приложений и блокировке экрана игра должна оставаться без звука до «Продолжить». Проверить музыку, режим только эффектов и оба выключенных канала.
