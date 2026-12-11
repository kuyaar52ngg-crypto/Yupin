# F1 — Ошибка предварительного просмотра XLSX

**Требования:** G03, G05
**Зависит от:** —
**Зона:** `shop/imports.py, shop/tests.py`
**Волна:** 2
**Ревью:** да — ремонт ветки
**Модель:** сильная

`shop/imports.py:102–109` imports `workbook.active` as a worksheet without checking. Reproduced using a valid XLSX whose active/only sheet is a chart: `AttributeError: 'Chartsheet' object has no attribute 'iter_rows'` escapes. Preview should return 400 with the template hint if it cannot read any worksheet. A workbook with a chart active and a normal matching worksheet should be readable.

Существующий табличный импорт и правила публикации сохраняются.
