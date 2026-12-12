window.STATE =
{
  "version": 2,
  "slug": "yupin-china",
  "dir": "2026-12-12-yupin-china--wip",
  "title": "Yupin · товары из Китая и заказ по ссылке",
  "mode": "interview",
  "depth": "deep",
  "tier": "T2",
  "briefFile": "2026-12-12-brief.md",
  "memoryFile": "AGENTS.md",
  "memoryOwner": "autopilot",
  "skillDir": "/home/mac1/.codex/skills/autopilot",
  "baseCommit": null,
  "startedAt": "2026-12-12T15:49:48+09:00",
  "updatedAt": "2026-12-12T15:59:13+09:00",
  "finishedAt": null,
  "stages": [
    {
      "id": "preflight",
      "status": "done",
      "startedAt": "2026-12-12T15:49:48+09:00",
      "finishedAt": "2026-12-12T15:50:03+09:00"
    },
    {
      "id": "manifest",
      "status": "done",
      "startedAt": "2026-12-12T15:50:03+09:00",
      "finishedAt": "2026-12-12T15:50:23+09:00"
    },
    {
      "id": "briefing",
      "status": "done",
      "startedAt": "2026-12-12T15:50:23+09:00",
      "finishedAt": "2026-12-12T15:57:09+09:00"
    },
    {
      "id": "spec",
      "status": "done",
      "startedAt": "2026-12-12T15:57:09+09:00",
      "finishedAt": "2026-12-12T15:58:44+09:00"
    },
    {
      "id": "plan",
      "status": "active",
      "startedAt": "2026-12-12T15:58:44+09:00"
    },
    {
      "id": "build",
      "status": "pending"
    },
    {
      "id": "review",
      "status": "pending"
    },
    {
      "id": "final",
      "status": "pending"
    }
  ],
  "requirements": {
    "total": 22,
    "done": 0,
    "inTicket": 22,
    "inSpec": 0,
    "placeholder": 0,
    "deferred": 0,
    "dropped": 0
  },
  "tickets": [
    {
      "id": "01",
      "title": "Витрина, фото и корзина",
      "requirements": [
        "R01",
        "R02",
        "R03",
        "R04",
        "R05",
        "R06",
        "R07",
        "R11",
        "R12",
        "R13",
        "G05",
        "G06"
      ],
      "blockedBy": [],
      "wave": 1,
      "zone": [
        "shop-public, shop-shell, hero, styles, collections, package"
      ],
      "review": "нет",
      "model": "обычная",
      "status": "pending",
      "retries": 0,
      "repairs": 0
    },
    {
      "id": "02",
      "title": "Разбор по ссылке и скриншоту",
      "requirements": [
        "R09",
        "G02",
        "G03",
        "G08"
      ],
      "blockedBy": [],
      "wave": 1,
      "zone": [
        "market modules, api/market, tests/market, docs/marketplaces"
      ],
      "review": "да — ключи",
      "model": "обычная",
      "status": "pending",
      "retries": 0,
      "repairs": 0
    },
    {
      "id": "03",
      "title": "Заявка и согласование",
      "requirements": [
        "R10",
        "R14i",
        "G01",
        "G07"
      ],
      "blockedBy": [],
      "wave": 1,
      "zone": [
        "requests modules, db, page, shop-account, api/requests, tests/requests, ADR"
      ],
      "review": "да — деньги",
      "model": "обычная",
      "status": "pending",
      "retries": 0,
      "repairs": 0
    },
    {
      "id": "04",
      "title": "Управляемые категории и демотовары",
      "requirements": [
        "R08",
        "G04"
      ],
      "blockedBy": [
        "01",
        "03"
      ],
      "wave": 2,
      "zone": [
        "catalog, db, seed, shop-public, shop-staff, categories"
      ],
      "review": "нет",
      "model": "обычная",
      "status": "pending",
      "retries": 0,
      "repairs": 0
    }
  ],
  "tests": null,
  "debt": {
    "placeholders": [],
    "assumptions": [],
    "emptyEnv": []
  },
  "additions": [],
  "coverage": {
    "found": 6,
    "fixed": 6,
    "deferred": 0,
    "items": []
  },
  "concerns": [],
  "blind": null,
  "beats": [
    "2026-12-12T15:49:48+09:00",
    "2026-12-12T15:50:03+09:00",
    "2026-12-12T15:50:22+09:00",
    "2026-12-12T15:50:23+09:00",
    "2026-12-12T15:50:40+09:00",
    "2026-12-12T15:55:28+09:00",
    "2026-12-12T15:57:09+09:00",
    "2026-12-12T15:58:44+09:00",
    "2026-12-12T15:59:08+09:00",
    "2026-12-12T15:59:13+09:00"
  ],
  "rev": 17,
  "waiting": null,
  "waits": [
    {
      "kind": "briefing",
      "from": "2026-12-12T15:50:40+09:00",
      "to": "2026-12-12T15:55:28+09:00"
    },
    {
      "kind": "briefing",
      "from": "2026-12-12T15:55:28+09:00",
      "to": "2026-12-12T15:57:09+09:00"
    }
  ],
  "log": [
    {
      "t": "2026-12-12T15:49:48+09:00",
      "k": "init"
    },
    {
      "t": "2026-12-12T15:50:03+09:00",
      "k": "stage",
      "id": "manifest",
      "act": "start"
    },
    {
      "t": "2026-12-12T15:50:23+09:00",
      "k": "stage",
      "id": "briefing",
      "act": "start"
    },
    {
      "t": "2026-12-12T15:50:40+09:00",
      "k": "ask",
      "kind": "briefing",
      "note": "Заказ по ссылке, данные маркетплейсов, ассортимент и размещение"
    },
    {
      "t": "2026-12-12T15:55:28+09:00",
      "k": "answered",
      "kind": "briefing"
    },
    {
      "t": "2026-12-12T15:55:28+09:00",
      "k": "ask",
      "kind": "briefing",
      "note": "Витрина, корзина, доступ к заявкам, источники данных и OpenRouter"
    },
    {
      "t": "2026-12-12T15:57:09+09:00",
      "k": "answered",
      "kind": "briefing"
    },
    {
      "t": "2026-12-12T15:57:09+09:00",
      "k": "gate",
      "g": "G1",
      "ok": true,
      "open": 0,
      "total": 22
    },
    {
      "t": "2026-12-12T15:57:09+09:00",
      "k": "stage",
      "id": "spec",
      "act": "start"
    },
    {
      "t": "2026-12-12T15:58:44+09:00",
      "k": "gate",
      "g": "G2",
      "ok": true,
      "found": 6,
      "fixed": 6,
      "deferred": 0
    },
    {
      "t": "2026-12-12T15:58:44+09:00",
      "k": "stage",
      "id": "plan",
      "act": "start"
    },
    {
      "t": "2026-12-12T15:58:44+09:00",
      "k": "tier",
      "v": "T2"
    },
    {
      "t": "2026-12-12T15:59:08+09:00",
      "k": "tickets",
      "n": 4
    },
    {
      "t": "2026-12-12T15:59:08+09:00",
      "k": "gate",
      "g": "G3",
      "ok": false,
      "problems": 4
    },
    {
      "t": "2026-12-12T15:59:13+09:00",
      "k": "tickets",
      "n": 4
    },
    {
      "t": "2026-12-12T15:59:13+09:00",
      "k": "gate",
      "g": "G3",
      "ok": true,
      "problems": 0
    }
  ],
  "reqList": [
    {
      "id": "R01",
      "text": "«поменяй кнопки на нормальные»",
      "status": "in-ticket"
    },
    {
      "id": "R02",
      "text": "«используй для icon Lucide»",
      "status": "in-ticket"
    },
    {
      "id": "R03",
      "text": "«при добавлении товара в корзину можно было выбрать количество»",
      "status": "in-ticket"
    },
    {
      "id": "R04",
      "text": "«или убрать»",
      "status": "in-ticket"
    },
    {
      "id": "R05",
      "text": "«убери кнопки»",
      "status": "in-ticket"
    },
    {
      "id": "R06",
      "text": "«сделай фотона фулл экран как в nike.com»",
      "status": "in-ticket"
    },
    {
      "id": "R07",
      "text": "«Слайдер автоматом скролилось»",
      "status": "in-ticket"
    },
    {
      "id": "R08",
      "text": "«Это же сайт для продажи товаров из Китая.»",
      "status": "in-ticket"
    },
    {
      "id": "R09",
      "text": "«Может ли наш сайт полностью парсить сайты Китайских маркетплейсов?»",
      "status": "in-ticket"
    },
    {
      "id": "R10",
      "text": "«добавь возможность чтобы покупатель давал ссылку на товар который он хочет»",
      "status": "in-ticket"
    },
    {
      "id": "R11",
      "text": "«дизайн не нравится сделай как у nike.com»",
      "status": "in-ticket"
    },
    {
      "id": "R12",
      "text": "«используя скилл [$visual-design](/home/mac1/.agents/skills/visual-design/SKILL.md)»",
      "status": "in-ticket"
    },
    {
      "id": "R13",
      "text": "«Аркестрируй субагентоми GPT-6.2-Sol-Легком»",
      "status": "in-ticket"
    },
    {
      "id": "R14i",
      "text": "Байер видит заявку и отвечает покупателю",
      "status": "in-ticket"
    },
    {
      "id": "G01",
      "text": "«Добавь все функции как дополнительную»",
      "status": "in-ticket"
    },
    {
      "id": "G02",
      "text": "«Все»",
      "status": "in-ticket"
    },
    {
      "id": "G03",
      "text": "«подключим Ai-агента для парсинга (модель Meta: Muse Ember 1.1 (free) из OpenRouter)»",
      "status": "in-ticket"
    },
    {
      "id": "G04",
      "text": "«Добавьляй все»",
      "status": "in-ticket"
    },
    {
      "id": "G05",
      "text": "«Да»",
      "status": "in-ticket"
    },
    {
      "id": "G06",
      "text": "«Да»",
      "status": "in-ticket"
    },
    {
      "id": "G07",
      "text": "«A»",
      "status": "in-ticket"
    },
    {
      "id": "G08",
      "text": "«давай»",
      "status": "in-ticket"
    }
  ],
  "gates": {
    "G1": {
      "ok": true,
      "at": "2026-12-12T15:57:09+09:00",
      "open": 0,
      "total": 22
    },
    "G2": {
      "ok": true,
      "at": "2026-12-12T15:58:44+09:00",
      "found": 6,
      "fixed": 6,
      "deferred": 0
    },
    "G3": {
      "ok": true,
      "at": "2026-12-12T15:59:13+09:00",
      "problems": 0
    }
  },
  "result": null
}
