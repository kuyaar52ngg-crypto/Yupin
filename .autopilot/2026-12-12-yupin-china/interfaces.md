# Границы, решённые в спецификации
01 Витрина владеет shop-shell, shop-public, hero, стилями, общей навигацией и фотографиями. Устанавливает lucide-react. Ссылки /request/ и /buyer/requests/ (active requests). Хранит 8 локальных фотографий /collections/<slug>.webp, отображение в src/lib/collections.ts export const collections: Record<string,string> (название → URL). Реалистичные тематические фото из разрешенных источников, проверить кадрирование и источники, никаких логотипов. 
02 Разбор владеет src/lib/market*, src/app/api/market/route.ts, tests/market*, docs/marketplaces.md. POST /api/market multipart FormData поля url и опциональный screenshot. Ответ JSON {title?:string,description?:string,image?:string,price?:string,attributes?:string[],warning?:string}, все поля недоверенные. Ошибки {error:string}. src/lib/market-url.ts экспорт validateMarketUrl(value:string):string (возвращает проверенный URL или бросает Error). Для потребителя безопасно импортировать на сервере. Ключ OPENROUTER_API_KEY. Только существующие зависимости.
03 Заявки владеют src/lib/requests*, src/lib/db.ts, src/app/api/requests/**, shop-requests*, shop-account, [[...page]]/page.tsx, tests/requests*, docs/adr/0003*. Страницы /request/, /request/<token>/, /buyer/requests/, /buyer/requests/<id>/. Использовать контракт 02. Общее меню меняет 01. Собственный CSS в requests.css. Не отправлять содержимое заявки в разбор. Не загружать внешние URL на сервере вне 02. 
04 Категории после 01 и 03. Владеет изменениями каталога, схемы и seed, использует collections. Сохранить URL и режимы существующих данных. Отдельный API /api/categories при необходимости.
## Правила проекта
Next.js 16, TypeScript, Tailwind 4, Node 24, pnpm 11.25.0 install --frozen-lockfile, ./start.sh, проверка pnpm check && pnpm test, отдельно node_modules/.bin/tsx --test tests/имя.test.ts. Локальные бинарники допустимы. Не трогать секреты, пользовательские базы, не публиковать. Согласованные границы доступа из ADR 0001, 0002. Не коммитить одновременно чужие файлы.
- «На хостинге Vercel. Но сейчас локально» (G01).
- Покупатель оставляет имя и один контакт на выбор. Заказ можно отслеживать по личной ссылке, контакт виден байеру (G04, G05).
- Excel сначала показывает предпросмотр. Новые товары скрыты, существующие сохраняют видимость (G03, G05).

03 также владеет экспортом insertOrder в src/lib/orders.ts и защитой приватных путей в next.config.ts.
02 Контракт подтвержден, screenshot JPEG/PNG/WebP 2 МиБ. Настройки ONEBOUND_API_KEY, ONEBOUND_API_SECRET, OPENROUTER_API_KEY.
01 collections Record<string,string>, useCart(): CartItem[]|null, readCart(): CartItem[], writeCart(rows: CartItem[]): void, yupin.cart и yupin:cart. Lucide также на страницах персонала и заказов.
02 Бюджет ONEBOUND_MAX_CALLS атомарно резервируется в общей базе.
03 Страницы и API заявок по контракту, подтверждение создаёт заказ через insertOrder.
04 Новые рубрики создаёт байер, каталог фильтрует по строке категории. Поддерживаются старые записи.
03 /api/requests, /api/requests/account, /api/requests/buyer[/<id>[/discussion|offer]], /api/requests/<token>[/discussion|confirm]. Подтверждение принимает offer_version.
04 GET /api/categories → string[], POST /api/buyer/categories {name} → {name}, сохранение товара принимает необязательное category.
F1 Цена берётся только из API или метаданных карточки.
