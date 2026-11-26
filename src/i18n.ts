export type Lang = 'ru' | 'en';
type Dict = Record<string, string>;

export const T: Record<Lang, Dict> = {
  ru: {
    newMap: 'Новая карта', name: 'Название карты', import: 'Импорт JSON', export: 'Экспорт JSON',
    folder: 'Папка автосохранения', folderOn: 'Автосохранение: ', folderFail: 'Нет доступа к папке',
    drop: 'Перетащите .json в окно, чтобы открыть карту', empty: 'Создайте карту или перетащите сюда .json-файл',
    undo: 'Отменить', redo: 'Повторить', tree: 'Дерево', board: 'Доска', addRoot: 'Добавить этап',
    addChild: 'Добавить подзадачу', del: 'Удалить', delMap: 'Удалить карту', delMapAsk: 'Удалить карту безвозвратно?',
    untitled: 'Новый пункт', title: 'Название', description: 'Описание', status: 'Статус', priority: 'Приоритет',
    start: 'Начало', end: 'Конец', progress: 'Прогресс', tags: 'Теги (через запятую)', links: 'Ссылки (по одной в строке)',
    color: 'Цвет', icon: 'Иконка', depends: 'Зависит от', close: 'Закрыть', errors: 'Файл не принят',
    todo: 'К выполнению', in_progress: 'В работе', done: 'Готово', blocked: 'Заблокировано',
    low: 'Низкий', medium: 'Средний', high: 'Высокий', clear: 'Сбросить', dark: 'Тёмная тема', light: 'Светлая тема',
    autoProgress: 'считается по подзадачам', drag: 'Потяните, чтобы переместить', appearance: 'Оформление', accent: 'Акцентный цвет', background: 'Фон (для текущей темы)', reset: 'Сбросить цвета', delSure: 'Нажмите ещё раз', connect: 'Потяните к другому этапу, чтобы связать', edgeSolid: 'Сплошная', edgeDashed: 'Пунктир', edgeLabel: 'Подпись', canvas: 'Холст', all: 'Все', active: 'Активные', of: 'из', until: 'до', prioWord: 'приоритет', stages: 'Этапы карты', search: 'Поиск по этапам', fit: 'Показать всё', solid: 'Однотонный', gradient: 'Градиент', angle: 'Угол', swap: 'Поменять цвета местами',
  },
  en: {
    newMap: 'New map', name: 'Map name', import: 'Import JSON', export: 'Export JSON',
    folder: 'Autosave folder', folderOn: 'Autosaving to: ', folderFail: 'Folder access denied',
    drop: 'Drop a .json file anywhere to open a map', empty: 'Create a map or drop a .json file here',
    undo: 'Undo', redo: 'Redo', tree: 'Tree', board: 'Board', addRoot: 'Add stage',
    addChild: 'Add subtask', del: 'Delete', delMap: 'Delete map', delMapAsk: 'Delete this map permanently?',
    untitled: 'New item', title: 'Title', description: 'Description', status: 'Status', priority: 'Priority',
    start: 'Start', end: 'End', progress: 'Progress', tags: 'Tags (comma-separated)', links: 'Links (one per line)',
    color: 'Color', icon: 'Icon', depends: 'Depends on', close: 'Close', errors: 'File rejected',
    todo: 'To do', in_progress: 'In progress', done: 'Done', blocked: 'Blocked',
    low: 'Low', medium: 'Medium', high: 'High', clear: 'Clear', dark: 'Dark theme', light: 'Light theme',
    autoProgress: 'calculated from subtasks', drag: 'Drag to move', appearance: 'Appearance', accent: 'Accent color', background: 'Background (current theme)', reset: 'Reset colors', delSure: 'Click again', connect: 'Drag to another stage to link', edgeSolid: 'Solid', edgeDashed: 'Dashed', edgeLabel: 'Label', canvas: 'Canvas', all: 'All', active: 'Active', of: 'of', until: 'until', prioWord: 'priority', stages: 'Map stages', search: 'Search stages', fit: 'Fit to screen', solid: 'Solid', gradient: 'Gradient', angle: 'Angle', swap: 'Swap colors',
  },
};
