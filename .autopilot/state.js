window.STATE =
{
  "version": 2,
  "slug": "yupin-flow",
  "dir": "2026-12-12-yupin-flow--wip",
  "title": "Yupin · от ссылки до согласования",
  "mode": "full",
  "depth": "normal",
  "tier": "T0",
  "briefFile": "2026-12-12-brief.md",
  "memoryFile": "AGENTS.md",
  "memoryOwner": "autopilot",
  "skillDir": "/home/mac1/.codex/skills/autopilot",
  "baseCommit": null,
  "startedAt": "2026-12-12T16:40:17+09:00",
  "updatedAt": "2026-12-12T16:41:58+09:00",
  "finishedAt": null,
  "stages": [
    {
      "id": "preflight",
      "status": "done",
      "startedAt": "2026-12-12T16:40:17+09:00",
      "finishedAt": "2026-12-12T16:40:40+09:00"
    },
    {
      "id": "manifest",
      "status": "done",
      "startedAt": "2026-12-12T16:40:40+09:00",
      "finishedAt": "2026-12-12T16:40:41+09:00"
    },
    {
      "id": "briefing",
      "status": "done",
      "startedAt": "2026-12-12T16:40:41+09:00",
      "finishedAt": "2026-12-12T16:40:41+09:00"
    },
    {
      "id": "spec",
      "status": "done",
      "startedAt": "2026-12-12T16:40:41+09:00",
      "finishedAt": "2026-12-12T16:41:45+09:00"
    },
    {
      "id": "plan",
      "status": "active",
      "startedAt": "2026-12-12T16:41:45+09:00"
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
    "total": 3,
    "done": 0,
    "inTicket": 3,
    "inSpec": 0,
    "placeholder": 0,
    "deferred": 0,
    "dropped": 0
  },
  "tickets": [
    {
      "id": "01",
      "title": "От главной до согласования заявки",
      "requirements": [
        "R01",
        "R02",
        "R03"
      ],
      "blockedBy": [],
      "wave": 1,
      "zone": [
        "src/app/",
        "src/lib/market*.ts",
        "tests/",
        "docs/marketplaces.md"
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
    "assumptions": [
      "Два пути сразу под слайдером, автозаполнение после явного поиска, автообновление открытой заявки."
    ],
    "emptyEnv": []
  },
  "additions": [],
  "coverage": {
    "found": 1,
    "fixed": 1,
    "deferred": 0,
    "items": []
  },
  "concerns": [],
  "blind": null,
  "beats": [
    "2026-12-12T16:40:17+09:00",
    "2026-12-12T16:40:40+09:00",
    "2026-12-12T16:40:41+09:00",
    "2026-12-12T16:41:37+09:00",
    "2026-12-12T16:41:45+09:00",
    "2026-12-12T16:41:57+09:00",
    "2026-12-12T16:41:58+09:00"
  ],
  "rev": 12,
  "waiting": null,
  "waits": [],
  "log": [
    {
      "t": "2026-12-12T16:40:17+09:00",
      "k": "init"
    },
    {
      "t": "2026-12-12T16:40:40+09:00",
      "k": "stage",
      "id": "manifest",
      "act": "start"
    },
    {
      "t": "2026-12-12T16:40:41+09:00",
      "k": "stage",
      "id": "briefing",
      "act": "start"
    },
    {
      "t": "2026-12-12T16:40:41+09:00",
      "k": "gate",
      "g": "G1",
      "ok": true,
      "open": 0,
      "total": 3
    },
    {
      "t": "2026-12-12T16:40:41+09:00",
      "k": "stage",
      "id": "spec",
      "act": "start"
    },
    {
      "t": "2026-12-12T16:41:37+09:00",
      "k": "add",
      "key": "debt.assumptions",
      "n": 1
    },
    {
      "t": "2026-12-12T16:41:45+09:00",
      "k": "gate",
      "g": "G2",
      "ok": true,
      "found": 1,
      "fixed": 1,
      "deferred": 0
    },
    {
      "t": "2026-12-12T16:41:45+09:00",
      "k": "stage",
      "id": "plan",
      "act": "start"
    },
    {
      "t": "2026-12-12T16:41:45+09:00",
      "k": "tier",
      "v": "T0"
    },
    {
      "t": "2026-12-12T16:41:57+09:00",
      "k": "tickets",
      "n": 1
    },
    {
      "t": "2026-12-12T16:41:58+09:00",
      "k": "gate",
      "g": "G3",
      "ok": true,
      "problems": 0
    }
  ],
  "reqList": [
    {
      "id": "R01",
      "text": "«LIGGO Hub — структура главной страницы и сочетание каталога с индивидуальными заказами.»",
      "status": "in-ticket"
    },
    {
      "id": "R02",
      "text": "«OX Delivery — оформление заявки и взаимодействие покупателя с байером.»",
      "status": "in-ticket"
    },
    {
      "id": "R03",
      "text": "«WorkTao — автоматическое получение информации о товаре по китайской ссылке.»",
      "status": "in-ticket"
    }
  ],
  "gates": {
    "G1": {
      "ok": true,
      "at": "2026-12-12T16:40:41+09:00",
      "open": 0,
      "total": 3
    },
    "G2": {
      "ok": true,
      "at": "2026-12-12T16:41:45+09:00",
      "found": 1,
      "fixed": 1,
      "deferred": 0
    },
    "G3": {
      "ok": true,
      "at": "2026-12-12T16:41:58+09:00",
      "problems": 0
    }
  },
  "result": null
}
