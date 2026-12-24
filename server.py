import json
import os
import threading
import time
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from requests import HTTPError, RequestException

import db
from sources import MOSCOW, SOURCES


PROJECTS = json.loads(Path(__file__).with_name("projects.json").read_text(encoding="utf-8"))


def sync(project, source):
    date = datetime.now(MOSCOW).isoformat(timespec="seconds")
    total, reviews, error = None, [], None
    try:
        total, reviews = SOURCES[source](**PROJECTS[project][source])
    except HTTPError as exception:
        error = f"Источник вернул HTTP {exception.response.status_code}"
    except RequestException:
        error = "Источник недоступен"
    except (KeyError, IndexError, TypeError, ValueError, AttributeError):
        error = "Не удалось разобрать ответ источника"
    db.save(project, source, date, error, total, reviews)


def sync_daily():
    while True:
        for project in PROJECTS:
            for source in PROJECTS[project]:
                sync(project, source)
        now = datetime.now(MOSCOW)
        time.sleep(((now + timedelta(days=1)).replace(hour=2, minute=0, second=0) - now).total_seconds())


class ReviewHandler(BaseHTTPRequestHandler):
    def send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parts = urlsplit(self.path).path.split("/")
        if len(parts) != 4 or parts[1] != "reviews" or parts[2] not in PROJECTS:
            self.send_json(404, {"error": "Маршрут не найден"})
            return

        project, name = parts[2:]
        if name == "stats":
            self.send_json(200, db.stats(project, PROJECTS[project]))
        elif name == "logs":
            self.send_json(200, db.logs(project))
        elif name in PROJECTS[project]:
            self.send_json(200, db.reviews(project, name))
        else:
            self.send_json(404, {"error": "Маршрут не найден"})


if __name__ == "__main__":
    address = os.getenv("HOST", "127.0.0.1"), int(os.getenv("PORT", "8080"))
    with ThreadingHTTPServer(address, ReviewHandler) as server:
        threading.Thread(target=sync_daily, daemon=True).start()
        server.serve_forever()
