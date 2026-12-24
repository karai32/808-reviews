# Отзывы клиник

Сервис при запуске и каждый день в 02:00 МСК обходит площадки, складывает отзывы в SQLite (`data/reviews.db`) и отдаёт их по API.

## Новый проект

Добавить блок в `projects.json` и пересобрать: `docker compose up -d --build`. Площадки, которых у проекта нет, не указываются.

```json
{
  "profendoclinic": {
    "yandex": {"org": "125763787782"},
    "2gis": {"branch": "70000001099692142"},
    "sberzdorovie": {"clinic": "275252"},
    "prodoctorov": {"lpu": "106547", "address": "Андреевская набережная, д. 1, корп. 1"}
  }
}
```

Значения — ID клиники на площадке. `address` у ПроДокторов — адрес филиала в том виде, как его отдаёт площадка: по нему отбираются отзывы врачей.

## API

`GET /reviews/<project>/<source>` — все собранные отзывы площадки (`yandex`, `2gis`, `sberzdorovie`, `prodoctorov`). `total` — сколько отзывов заявляет сама площадка.

```json
{
  "source": "yandex",
  "total": 136,
  "reviews": [
    {
      "id": "ya-123",
      "author": "Анна",
      "text": "На приём пригласили вовремя.",
      "rating": 5.0,
      "date": "2026-07-14T09:20:39+00:00"
    }
  ]
}
```

`GET /reviews/<project>/stats` — сколько отзывов собрано, средний рейтинг, дата последнего отзыва и последнего обхода. `error` — ошибка последнего обхода площадки или `null`.

```json
{
  "project": "profendoclinic",
  "reviews": 240,
  "last_sync": "2026-12-22T02:00:31+03:00",
  "sources": {
    "yandex": {
      "reviews": 136,
      "rating": 4.9,
      "last_review": "2026-12-18T13:28:11+00:00",
      "last_sync": "2026-12-22T02:00:00+03:00",
      "error": null
    },
    "2gis": {
      "reviews": 6,
      "rating": 5.0,
      "last_review": "2026-07-01T15:06:31+07:00",
      "last_sync": "2026-12-22T02:00:08+03:00",
      "error": "Источник вернул HTTP 403"
    }
  }
}
```

`GET /reviews/<project>/logs` — последние 100 обходов, сначала новые. `new` — отзывы, впервые собранные в этом обходе.

```json
{
  "project": "profendoclinic",
  "logs": [
    {
      "date": "2026-12-22T02:00:00+03:00",
      "source": "yandex",
      "error": null,
      "total": 136,
      "new": [
        {
          "id": "ya-123",
          "author": "Анна",
          "text": "На приём пригласили вовремя.",
          "rating": 5.0,
          "date": "2026-07-14T09:20:39+00:00"
        }
      ]
    }
  ]
}
```
