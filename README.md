# AA Meta & Value Tracker (Anime Adventures — Roblox)

Веб-приложение и автономный пайплайн для отслеживания меты, честного расчёта DPS (с симулятором пати на 6 аккаунтов), трейд-цен и верификации фактов по YouTube-видео для **Anime Adventures**.

Проект спроектирован так, чтобы работать **100% бесплатно 24/7**:
- **Фронтенд:** Next.js (App Router) + TypeScript + Tailwind CSS + Recharts — статический деплой на **Vercel** (Hobby Free).
- **База данных (0 ₽/мес):** JSON-файлы в репозитории (`/data/*.json`).
- **Автообновление:** **GitHub Actions** каждые 12 часов запускает Python-пайплайн, обновляет `/data` и делает авто-коммит, что автоматически триггерит пересборку на Vercel.

---

## Ключевой принцип: ИИ НЕ считает математику

- **Вся математика** вынесена в строго типизированный TypeScript-модуль [`lib/calculator.ts`](lib/calculator.ts) и покрыта unit-тестами (`npm test`).
- Реализованы точные игровые капы и механики:
  - Трейты: `None`, `Unique` (`4x DMG`, `0.9x SPA` кроме `fixedSpa: true`, `+10% Range`, лимит постановки `= 1`), `Divine`, `Golden`, `Reaper`, `Celestial` (с сохранением лимита `N`).
  - Баффы и дебаффы команды: `Commander (+100% Phys)`, `Elfy (+100% Magic)`, `Griffith (+100% All)`, `Idol`, `Switchblade (+25% Phys debuff)`, `6x Chuuni (кап +300% Magic)`, `8x Zombie (кап +200% Summons)`, `Water Goddess (+50% Aqua)`, `Bloodcry (x5 Bleed)`, `Nezuko (копия 100% Bleed -> Burn)`, `Marco (+300% Burn)`, `Hakari (+50% Crit)`, `Pucci (-50% SPA окно)`.
  - Расчёт **1 слота на всех 6 аккаунтах** (например, `1 Unique + 5 None`).
  - Разделение на **Реальный DPS (первые 15 сек / волны)** и **Пиковый DPS на стоячем боссе (60+ сек)** — защищает от «ловушки долгого DoT» (как 60-секундный яд Flutter).
- **Gemini («Агент-скептик»)** занимается ТОЛЬКО извлечением сырых фактов из YouTube-видео (анализируя и UI на экране, и речь) и проверкой условий замера, а [`scripts/guardrails.py`](scripts/guardrails.py) блокирует любые поломанные или подозрительные изменения.

---

## Структура проекта

```text
.
├── data/
│   ├── units.json               # База юнитов (сырые статы, механики, видео-пруфы с таймкодами)
│   ├── values_history.json      # Ежедневные срезы Value & Demand + факторы потенциала роста
│   ├── processed_videos.json    # Кэш разобранных YouTube-видео (0 повторных трат API)
│   └── alerts.json              # Журнал расхождений Wiki/Видео и срабатываний Guardrails
├── lib/
│   ├── types.ts                 # Строгие TypeScript-типы
│   ├── calculator.ts            # Детерминированный движок DPS и 6-акк пати-симулятор
│   ├── calculator.test.ts       # Unit-тесты калькулятора (Vitest)
│   ├── valueIndex.ts            # Прозрачный расчёт Индекса потенциала роста (0–100)
│   ├── valueIndex.test.ts       # Тесты индекса роста
│   └── data.ts                  # Загрузка JSON-базы на сервере Next.js
├── src/
│   ├── app/
│   │   ├── page.tsx             # / — Мета-таблица и 6-Акк Пати-симулятор
│   │   ├── values/page.tsx      # /values — Трейд-радар, графики Recharts и Индекс роста
│   │   └── alerts/page.tsx      # /alerts — Журнал проверок, конфликтов и блокировок
│   └── components/              # UI-компоненты (тёмная тема, фильтры, модалка юнита)
├── scripts/
│   ├── schemas.py               # Pydantic-схемы строгой валидации
│   ├── fetch_values.py          # Парсер Google Sheet CSV -> values_history.json
│   ├── scan_youtube.py          # Бесплатный RSS-сканер YouTube (без yt-dlp и банов 429)
│   ├── analyze_video.py         # Gemini API (google-genai) + промпт «Агента-скептика»
│   ├── guardrails.py            # Защита базы от битых статов, баффов и скачков >40%
│   ├── update_pipeline.py       # Главный оркестратор пайплайна
│   ├── test_guardrails.py       # Pytest-тесты для Python-пайплайна
│   ├── channels.json            # Белый список YouTube-каналов и ключевых слов
│   └── requirements.txt
├── .github/workflows/
│   └── auto-update.yml          # Cron каждые 12 часов + ручной запуск + авто-коммит /data
└── .env.example
```

---

## Быстрый локальный запуск

### 1. Фронтенд и тесты математики
Требуется Node.js 20+.

```bash
npm install
npm test        # Запуск unit-тестов калькулятора (Vitest)
npm run dev     # Локальный сервер http://localhost:3000
npm run build   # Проверка production-сборки
```

### 2. Python-пайплайн автообновления
Требуется Python 3.11+.

```bash
pip install -r scripts/requirements.txt
cp .env.example .env
# Заполните GEMINI_API_KEY и VALUE_SHEET_CSV_URL в .env

# Проверка тестов защиты (Guardrails, RSS, CSV)
pytest scripts/test_guardrails.py

# Тестовый запуск без перезаписи файлов /data
python scripts/update_pipeline.py --dry-run

# Полный боевой запуск
python scripts/update_pipeline.py
```

---

## Пошаговая настройка ключей и источников данных

### Шаг 1. Где взять `GEMINI_API_KEY`
1. Откройте [Google AI Studio](https://aistudio.google.com/apikey).
2. Нажмите **Create API Key** и скопируйте ключ.
3. Локально вставьте его в `.env`, а для автообновления 24/7 — в **GitHub Secrets** (см. ниже).

### Шаг 2. Как получить `VALUE_SHEET_CSV_URL` (Google Таблица Value List)
1. Откройте публичную Google Таблицу с актуальным Value List для Anime Adventures.
2. Посмотрите адресную строку браузера:
   `https://docs.google.com/spreadsheets/d/ВОТ_ЭТО_SHEET_ID/edit#gid=ВОТ_ЭТО_GID`
3. Соберите прямую CSV-ссылку в формате:
   ```text
   https://docs.google.com/spreadsheets/d/<SHEET_ID>/export?format=csv&gid=<GID>
   ```
4. Вставьте эту ссылку в `VALUE_SHEET_CSV_URL`. Парсер [`scripts/fetch_values.py`](scripts/fetch_values.py) автоматически распознаёт колонки `Unit / Name`, `Value / Price`, `Demand`.

### Шаг 3. Как добавить YouTube-каналы в `scripts/channels.json`
Пайплайн использует бесплатные официальные YouTube RSS-ленты (`youtube.com/feeds/videos.xml?channel_id=...`), поэтому GitHub Actions никогда не получает бан `429` от `yt-dlp`.

1. Откройте нужный YouTube-канал по Anime Adventures в браузере.
2. Нажмите **Показать исходный код страницы** (`Ctrl+U`) и найдите (`Ctrl+F`) слово `externalId` — рядом будет ID вида `UCxxxxxxxxxxxxxxxxxxxxxx`.
3. Откройте [`scripts/channels.json`](scripts/channels.json), замените `UC_REPLACE_WITH_REAL_AA_CHANNEL_ID_1` на реальный `UC...` ID и поменяйте `"enabled": false` на `"enabled": true`.
4. Если на каналах нет новых видео с ключевыми словами (`showcase`, `unique`, `tier list`, `update`, `nerf`, `buff`, `tournament`, `value`, `meta`), скрипт завершается **с 0 вызовов Gemini API**.

### Шаг 4. (Опционально) Discord-уведомления о блокировках
1. В вашем Discord-сервере: **Настройки канала → Интеграции → Вебхуки → Новый вебхук → Копировать URL**.
2. Вставьте URL в `DISCORD_WEBHOOK_URL`. При каждом срабатывании Guardrail (скачок урона >40% без патч-флага, битые статы, конфликт за один день) в Discord придёт подробная карточка.

---

## Деплой на Vercel и автообновление 24/7 за 5 минут

1. **Загрузите проект на GitHub:**
   Создайте новый репозиторий (Public или Private) и запушьте код:
   ```bash
   git init
   git add .
   git commit -m "feat: initial AA Meta & Value Tracker"
   git branch -M main
   git remote add origin https://github.com/<ВАШ_НИК>/<ВАШ_РЕПО>.git
   git push -u origin main
   ```

2. **Подключите Vercel (2 минуты):**
   - Зайдите на [vercel.com](https://vercel.com), войдите через GitHub.
   - Нажмите **Add New → Project** и выберите созданный репозиторий.
   - Framework Preset определится автоматически как **Next.js**. Никаких переменных окружения в Vercel добавлять **не нужно** (все секреты живут только в GitHub Actions, а фронтенд читает готовые `/data/*.json`).
   - Нажмите **Deploy**. Через ~1 минуту сайт будет доступен по HTTPS-ссылке.

3. **Включите автообновление в GitHub Actions (2 минуты):**
   - В репозитории GitHub откройте **Settings → Secrets and variables → Actions → New repository secret** и добавьте:
     - `GEMINI_API_KEY` — ваш ключ Google AI Studio.
     - `VALUE_SHEET_CSV_URL` — CSV-ссылка на Google Sheet Value List.
     - `DISCORD_WEBHOOK_URL` — (опционально) вебхук Discord.
   - Откройте вкладку **Settings → Actions → General → Workflow permissions** и убедитесь, что выбрано **Read and write permissions** (нужно для авто-коммита изменений в `/data`).
   - Перейдите во вкладку **Actions → Auto-Update AA Meta & Values → Run workflow**, чтобы сделать первый ручной прогон.

Готово! Теперь каждые 12 часов GitHub Actions будет обновлять цены и разбирать новые YouTube-видео, а каждый авто-коммит в `/data` автоматически пересоберёт и обновит ваш сайт на Vercel.
