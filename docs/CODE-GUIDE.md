# Как читать исходный код

Начните с пути одного жеста, затем переходите к обучению:

| Файл | Ответственность |
| --- | --- |
| apps/web/src/components/Camera.tsx | Включает камеру, обрабатывает кадры, останавливает ресурсы |
| apps/web/src/lib/tracking.ts | Управляет фоновыми обработчиками и рисует точки |
| apps/web/src/lib/tracking.worker.ts | Загружает модели MediaPipe и извлекает координаты |
| apps/api/src/ws/recognition.ts | Получает координаты, вызывает модель, выдаёт подтверждённые слова |
| apps/api/src/services/gesture-window.ts | Собирает последовательность движения |
| apps/api/src/services/stabilizer.ts | Подтверждает повторяющиеся уверенные ответы |
| services/ml/preprocessing.py | Превращает координаты в 32 × 328 признаков |
| services/ml/architectures.py | Описывает слои нейросетей |
| services/ml/app.py | Загружает веса и обслуживает запросы распознавания |
| apps/web/src/lib/live-sentence.ts | Накапливает слова и сохраняет границы предложений |
| apps/web/src/lib/sentence.ts | Согласует предусмотренные русские фразы |
| services/ml/dataset.py | Загружает данные и проверяет разделение исполнителей |
| services/ml/training.py | Обучает модель, сохраняет веса и метрики |

Интерфейс, сервер, скрипты, тесты и Python-модули приведены к единому форматированию. Сгенерированные сборки, сторонние библиотеки, веса и обучающие данные не являются редактируемыми исходниками.

## Поддержание оформления

Из корня проекта:

```powershell
npm.cmd run format
npm.cmd run format:check
```

Для Python инструменты установлены отдельно от окружения модели:

```powershell
.runtime/code-tools/Scripts/python.exe -m isort services/ml scripts create_stipend.py
.runtime/code-tools/Scripts/python.exe -m black services/ml scripts create_stipend.py
```

При новой установке: `python -m venv .runtime/code-tools`, затем `.runtime/code-tools/Scripts/python.exe -m pip install -r requirements-dev.txt`.

Правила — `.prettierrc.json`, `.editorconfig`, `pyproject.toml`. После логических изменений запускайте тесты. Архив исходников перед массовым форматированием: `.runtime/source-before-readability.zip` (снимок до форматирования, уже после первых правок этого запроса).
