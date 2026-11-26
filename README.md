# RoadMap v2.2.2

Дорожные карты на холсте: карточки-вехи, связи, чек-листы, импорт и экспорт JSON. Работает в браузере и как программа для Windows.

## Запуск в браузере

```
npm install
npm run dev
```

## Запуск как программы (без установщика)

```
npm run desktop
```

## Установщик для Windows

Проще всего: двойной клик по `build-installer.bat` (установит зависимости и соберёт установщик сам).
Без сборки на своём компьютере: загрузите проект на GitHub, вкладка Actions → Build Windows installer → Run workflow, готовый `.exe` будет в разделе Artifacts.

Вручную:

```
npm run dist
```

Готовый установщик появится в папке `release` (при запуске через build-installer.bat, в папке `INSTALLER`) (файл `RoadMap-Setup-<версия>.exe`).

Журнал версий: CHANGELOG.md. Пример карты: examples/sample.json.
