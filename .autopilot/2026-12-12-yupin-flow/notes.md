# Точки входа Yupin

Срез до изменений 12 декабря 2026. Учитывать carried.md, docs/adr/0003*, docs/marketplaces.md.

## R01. Главная

- src/app/[[...page]]/page.tsx, ShopPage выбирает Shell, PublicShop или страницы заявок. В src/app/shop-shell.tsx ссылки /request/ уже есть в шапке и подвале.
- src/app/shop-public.tsx, Catalog показывает HeroCarousel и категории при showLanding (пустые q и category, отсутствует page). GET /api/categories и defaultCategories питают карточки. Поиск ведёт на /#catalog, «Все товары» на /?page=1#catalog. При фильтрах или странице работает /api/products. Индивидуальный заказ удобно разместить внутри showLanding отдельным блоком рядом с каталогом. Сохранить фотографии без надписей и кнопок, интервал 6 секунд.
- Для переноса URL на /request/ подойдёт одноразовый sessionStorage в текущей вкладке по образцу sessionGet/sessionSet корзины. При запрете хранилища оставить доступным обычный ввод. Не добавлять пользовательский URL в строку поиска, историю или серверные логи.

## R02. Заявка и переписка

- src/app/shop-requests.tsx, RequestForm.submit отправляет JSON POST /api/requests через api из ui.tsx и открывает request_url. В src/lib/requests.ts createRequest проверяет url до 2048, title до 160, quantity 1–999, name до 120, contact до 254 и contact_type phone/telegram/email. Необязательны description и notes до 2000 каждое, color и size до 120 каждое. Фото, справочная цена и характеристики предпросмотра в product_requests не сохраняются.
- src/app/api/requests/[[...parts]]/route.ts, handle проверяет ensureOrigin для POST. Гость получает /request/<token>/, токен из 43 символов даёт право обсуждать и подтверждать. Для покупателя с сессией сохраняется customer_id. RequestsList получает /api/requests/account либо /api/requests/buyer с пагинацией по 12. Байер открывает /buyer/requests/<id>/, контакт видит только он.
- RequestPage загружает requestDetail по /api/requests/<token> либо /api/requests/buyer/<id>. sendMessage вызывает act с POST /discussion относительно этого адреса. requestMessage принимает text до 2000 и UUID request_id, повтор распознаётся в пределах заявки и роли. Лимит 12 новых сообщений за минуту на роль в заявке. Последние 200 видны в хронологическом порядке. Обновление вручную либо через request.reload после действия или 409. Discussion в shop-orders.tsx относится к заказу, ChatImport в shop-chat.tsx к переносу внешнего чата.
- Только байер отправляет /offer с total 1–10 000 000 целых рублей с доставкой. offerRequest увеличивает offer_version при изменении суммы. Покупатель отправляет /confirm с увиденной offer_version. confirmRequest возвращает 409 offer_changed при расхождении, повтор той же версии открывает уже созданный заказ. Переписка остаётся в заявке.

## R03. Получение карточки

- RequestForm.readProduct сейчас вызывается кнопкой внутри закрытого details. POST /api/market принимает FormData с url и необязательным screenshot. src/app/api/market/route.ts проверяет origin, до 24 запросов за минуту и 3 одновременно на экземпляр, иначе 429. screenshotData принимает статичные JPEG/PNG/WebP до 2 МиБ и 16 млн пикселей, преобразует в WebP.
- В src/lib/market-url.ts validateMarketUrl разрешает HTTPS на доменах пяти площадок без учётных данных и нестандартного порта. publicListing строже, нужен единственный ID из 1–20 цифр на item.taobao.com/item.htm?id=, detail.tmall.com/item.htm?id=, detail.1688.com/offer/<id>.html, item.jd.com/<id>.html, item.jd.hk/<id>.html или mobile.yangkeduo.com/goods.html?goods_id=. Лишние параметры отбрасываются для внешнего запроса. Короткую ссылку допустимого домена можно отправить байеру вручную.
- В src/lib/market.ts inspectMarket параллельно вызывает oneBound и публичное чтение через readMarket, затем translate через OpenRouter (meta/muse-ember-1.1:free). Ключи остаются на сервере. OneBound требует ONEBOUND_API_KEY, ONEBOUND_API_SECRET и положительный ONEBOUND_MAX_CALLS. reserveOneBoundCall расходует общий накопительный лимит даже при неуспешном вызове. OPENROUTER_API_KEY нужен для перевода и скриншота. Ответ может содержать только warning при HTTP 200 либо часть title, description, attributes, image, price. Цена справочная.
- Рекомендация для автозаполнения. После паузы ввода вызвать разбор только для publicListing, передать только url. Исключить повтор для той же канонической ссылки, отменять таймер при правке, сверять поколение запроса и URL перед любым обновлением, включая сброс индикатора. Текущая проверка latest.current.url не различает переход A → B → A, а флаг parsing может пропустить B. Сохранять ручные правки, очищать устаревшие автозначения, не переводить фокус при автоответе. Показывать результат, предупреждение и повтор вне закрытого details. Сохранить явное действие для отправки скриншота в OpenRouter, не передавать контакт или пожелания. Уточнить правило явного запуска из ADR 0003 при реализации.

## Команды проверки

Node 24, pnpm 11.25.0. Из корня проекта:

```sh
pnpm install --frozen-lockfile
pnpm check
node_modules/.bin/tsx --test tests/market.test.ts tests/market-budget.test.ts tests/requests.test.ts
pnpm test
pnpm build
./start.sh
```

Проверить в браузере главную и каталог, гостя и профиль, быстрые смены ссылки, ручные правки во время запроса, неполную карточку, недоступность поставщика, явную отправку скриншота, переписку в двух сессиях, смену итога и повтор подтверждения. Фикстуры не подтверждают работу с действующими ключами владельца.
