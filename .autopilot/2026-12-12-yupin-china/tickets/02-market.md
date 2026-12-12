# 02 — Разбор по ссылке и скриншоту

**Требования:** R09, G02, G03, G08
**Зависит от:** —
**Зона:** `market modules, api/market, tests/market, docs/marketplaces`
**Волна:** 1
**Ревью:** да — ключи
**Модель:** обычная

## Что должно заработать
02 Разбор владеет src/lib/market*, src/app/api/market/route.ts, tests/market*, docs/marketplaces.md. POST /api/market multipart FormData поля url и опциональный screenshot. Ответ JSON {title?:string,description?:string,image?:string,price?:string,attributes?:string[],warning?:string}, все поля недоверенные. Ошибки {error:string}. src/lib/market-url.ts экспорт validateMarketUrl(value:string):string (возвращает проверенный URL или бросает Error). Для потребителя безопасно импортировать на сервере. Ключ OPENROUTER_API_KEY. Только существующие зависимости.
## Из брифа, дословно
R09 «Может ли наш сайт полностью парсить сайты Китайских маркетплейсов?» 
G02 «Все» 
G03 «подключим Ai-агента для парсинга (модель **Meta: Muse Ember 1.1 (free) из OpenRouter**)» 
G08 «давай» 
## Разделы спецификации
§4
## Критерии приёмки
- [ ] Проверка 5 площадок, доступны публичные данные и настраиваемый API каждой
- [ ] OpenRouter извлекает данные из текста и изображения в тестах
- [ ] При отказе понятное сообщение и ручной путь, лимиты и проверка URL
