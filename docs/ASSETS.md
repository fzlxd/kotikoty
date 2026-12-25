# Ресурсы и происхождение

| Файлы | Источник и авторство | Условия и проверка |
| --- | --- | --- |
| `public/assets/fonts/fredoka-latin-700-normal.woff2` | [Fredoka](https://github.com/google/fonts/blob/main/ofl/fredoka/METADATA.pb), Milena Brandão и Hafontia, The Fredoka Project Authors. Готовый WOFF2 из `@fontsource/fredoka@5.3.1` | [OFL-Fredoka.txt](../public/assets/fonts/OFL-Fredoka.txt) |
| `public/assets/fonts/nunito-{latin,cyrillic}-wght-normal.woff2` | [Nunito](https://github.com/google/fonts/blob/main/ofl/nunito/METADATA.pb), The Nunito Project Authors. Файлы совпадают с `@fontsource-variable/nunito@5.3.1` | [OFL-Nunito.txt](../public/assets/fonts/OFL-Nunito.txt) |
| `public/icons/*.png`, SVG в `index.html` | Геометрические иконки и коробка построены в коде. Фотография и эскиз служат ориентирами для формы и палитры | Исходные фотографии в сборку не входят |
| `public/assets/audio/bgm.mp3`, `place.wav` | Файлы из истории проекта, первая версия в Git — `b39d11c` | Источник музыки и записи, автор и лицензия требуют подтверждения |
| `src/engine/soundEffects.ts`, `src/styles/board.css` | Синтез звуков и анимация квадратных частиц в коде игры | Не требуют загрузки сторонних медиа |

[Лицензия SIL OFL 1.1](https://openfontlicense.org/open-font-license-official-text/) допускает включение шрифтов в коммерческое приложение с сохранением авторства и лицензии. Три файла шрифтов занимают 75 804 байта. Сборка включает обе лицензии и загружает шрифты с домена игры. Зависимостей Fontsource в npm-проекте нет.

Пять [исходных портретов](artwork/v1.8.0/) сохранены в документации для сравнения и не попадают в веб-сборку. Портреты и прежние иконки в составе игры доступны под тегом `v1.8.0`. В версии 2.0.0 нет внешних изображений и генеративного арта. Права на исходные аудиозаписи требуют проверки перед публикацией.
