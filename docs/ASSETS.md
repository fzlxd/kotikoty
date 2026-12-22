# Ресурсы и происхождение

| Файлы | Источник и авторство | Условия и проверка |
| --- | --- | --- |
| `public/assets/fonts/fredoka-latin-700-normal.woff2` | [Fredoka](https://github.com/google/fonts/blob/main/ofl/fredoka/METADATA.pb), Milena Brandão и Hafontia, The Fredoka Project Authors. Готовый WOFF2 из `@fontsource/fredoka@5.3.1` | [OFL-Fredoka.txt](../public/assets/fonts/OFL-Fredoka.txt) |
| `public/assets/fonts/nunito-{latin,cyrillic}-wght-normal.woff2` | [Nunito](https://github.com/google/fonts/blob/main/ofl/nunito/METADATA.pb), The Nunito Project Authors. Файлы совпадают с `@fontsource-variable/nunito@5.3.1` | [OFL-Nunito.txt](../public/assets/fonts/OFL-Nunito.txt) |
| `public/assets/images/cats/cat-*.png` | Пять портретов из версии 1.4.13, возвращены коммитом `e53129b`. В 1.7.1 изменены только CSS-подложки и масштаб | В репозитории нет подтверждения автора и прав на распространение оригиналов |
| `public/icons/*.png`, SVG в `index.html` | Иконки приложения, бегущие котики и элементы управления из существующей игры | Сохранены. Отдельных лицензий и исходников художника в репозитории нет |
| `public/assets/audio/bgm.mp3`, `place.wav` | Файлы из истории проекта, первая версия в Git — `b39d11c` | Источник музыки и записи, автор и лицензия требуют подтверждения |
| `src/engine/soundEffects.ts`, `src/engine/fx.ts` | Синтез звуков и отрисовка эффектов в коде игры | Не требуют загрузки сторонних медиа |

[Лицензия SIL OFL 1.1](https://openfontlicense.org/open-font-license-official-text/) допускает включение шрифтов в коммерческое приложение с сохранением авторства и лицензии. Три файла шрифтов занимают 75 804 байта. Сборка включает обе лицензии и загружает шрифты с домена игры. Зависимостей Fontsource в npm-проекте нет.

Новых изображений, генерации графики и заимствований из других игр в 1.7.1 нет. История Git подтверждает присутствие прежних ресурсов, но сама по себе не подтверждает их происхождение. До отправки в магазины собрать договоры или разрешения на портреты, иконки и аудио, проверить требования к указанию авторов и условия использования на каждой платформе. Сохранять оригиналы вне production-сборки.
