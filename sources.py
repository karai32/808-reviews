import json
import re
import time
from datetime import datetime
from html import unescape
from html.parser import HTMLParser
from zoneinfo import ZoneInfo

import requests


USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/140.0 Safari/537.36"
)
MOSCOW = ZoneInfo("Europe/Moscow")
MONTHS = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split()


class ReviewText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)

    def handle_starttag(self, tag, attrs):
        if tag in ("br", "p"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag == "p":
            self.parts.append("\n")


def plain_text(text):
    parser = ReviewText()
    parser.feed(text or "")
    parser.close()
    return "".join(parser.parts).strip()


def fetch(url, params=None, *, accept="application/json"):
    response = requests.get(url, params=params, timeout=20, headers={
        "User-Agent": USER_AGENT,
        "Accept-Language": "ru",
        "Accept": accept,
    })
    response.raise_for_status()
    return response.content.decode("utf-8")


def review(id_, author, text, rating, date):
    if type(id_) not in (str, int) or not str(id_).strip():
        raise ValueError("Отсутствует ID отзыва")
    return {
        "id": str(id_),
        "author": (author or "").strip(),
        "text": text.strip(),
        "rating": rating,
        "date": date.isoformat(),
    }


def rating_or_none(value, minimum=0, maximum=5):
    if value is None:
        return None
    rating = float(value)
    return rating if minimum <= rating <= maximum else None


def yandex(org):
    url = f"https://yandex.ru/maps/org/{org}/reviews/"

    def page(number):
        html = fetch(url, {"page": number}, accept="text/html")
        match = re.search(r'<script[^>]*class="state-view"[^>]*>(.*?)</script>', html, re.DOTALL)
        if not match:
            raise ValueError("Нет данных отзывов на странице Яндекс Карт")
        state = json.loads(unescape(match[1]))
        return state["stack"][0]["results"]["items"][0]["reviewResults"]

    result = page(1)
    total = result["params"]["count"]
    pages = result["params"]["totalPages"]
    reviews = {}
    for number in range(1, pages + 1):
        if number > 1:
            time.sleep(2)
            result = page(number)
        if result["params"]["page"] != number:
            raise ValueError("Яндекс Карты вернули другую страницу отзывов")
        for item in result["reviews"]:
            entry = review(
                item["reviewId"], item.get("author", {}).get("name"), item.get("text") or "",
                rating_or_none(item["rating"]), datetime.fromisoformat(item["updatedTime"]),
            )
            reviews.setdefault(entry["id"], entry)
    return total, list(reviews.values())


def paginated(get_page):
    reviews = {}
    total = None
    offset = 0
    while True:
        count, batch = get_page(offset)
        if type(count) is not int or count < 0 or (total is not None and count != total):
            raise ValueError("Источник вернул неверное количество отзывов")
        total = count
        if not isinstance(batch, list) or offset + len(batch) > total:
            raise ValueError("Источник вернул неверную страницу отзывов")
        for item in batch:
            if item["id"] in reviews:
                raise ValueError("Источник вернул повторяющиеся ID отзывов")
            reviews[item["id"]] = item
        offset += len(batch)
        if offset == total:
            return total, list(reviews.values())
        if not batch:
            raise ValueError("Источник вернул неполный список отзывов")


def two_gis(branch):
    # Ключ публичного клиента 2ГИС из карточки клиники.
    key = "6e7e1929-4ea9-4a5d-8c05-d601860389bd"
    url = f"https://public-api.reviews.2gis.com/3.0/branches/{branch}/reviews"

    def page(offset):
        data = json.loads(fetch(url, {
            "key": key, "limit": 50, "offset": offset, "sort_by": "date_created",
            "locale": "ru_RU", "fields": "meta.total_count,reviews.hiding_reason",
        }))
        reviews = []
        for item in data["reviews"]:
            if item.get("is_hidden") or item.get("hiding_reason"):
                raise ValueError("2ГИС вернул скрытый отзыв")
            reviews.append(review(
                item["id"], item["user"]["name"], item["text"],
                rating_or_none(item.get("rating"), minimum=1), datetime.fromisoformat(item["date_created"]),
            ))
        return data["meta"]["total_count"], reviews

    return paginated(page)


def sberzdorovie(clinic):
    url = "https://docdoc.ru/clinics/moreReviews"

    def page(offset):
        data = json.loads(fetch(url, {
            "clinicId": clinic, "sectorId": 0, "isBranchGroup": 0,
            "offset": offset, "filter": 0, "sort": 0,
        }))
        reviews = []
        for item in data["reviews"]:
            rating = rating_or_none(item.get("ratingClinic"), minimum=2, maximum=10)
            if rating is None:
                rating = rating_or_none((item.get("rating") or {}).get("value"), minimum=2, maximum=10)
            date = datetime.strptime(item["created"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=MOSCOW)
            reviews.append(review(
                item["id"], item["publicName"], plain_text(item["text"]),
                None if rating is None else rating / 2, date,
            ))
        return data["total_count"], reviews

    return paginated(page)


def prodoctorov(lpu, address):
    widget = "https://prodoctorov.ru/api/share/widget"
    data = json.loads(fetch(f"{widget}/lpu/{lpu}/big/"))
    total = data["total_rates"]
    rates = data["rates"]
    if type(total) is not int or not isinstance(rates, list) or total < len(rates):
        raise ValueError("ПроДокторов вернул неверный счётчик отзывов")

    doctors = []
    number = 1
    while True:
        page = json.loads(fetch(f"{widget}/lpu/{lpu}/app/", {"page": number}))
        for doctor in page["doctors"]:
            doctors.append(re.search(r"/vrach/(\d+)-", doctor["general_info"]["url"])[1])
        if number >= page["total_pages"]:
            break
        number += 1

    for doctor in doctors:
        time.sleep(0.5)
        data = json.loads(fetch(f"{widget}/doctor/{doctor}/big/"))
        rates += [item for item in data["rates"] if item.get("address") == address]

    reviews = {}
    for item in rates:
        match = re.fullmatch(r"(\d{1,2})\s+(\S+)(?:\s+(\d{4}))?\s+в\s+(\d{1,2}):(\d{2})", item["dt_created"].strip())
        if not match:
            raise ValueError("ПроДокторов вернул неизвестный формат даты")
        day, month, year, hour, minute = match.groups()
        date = datetime(int(year or datetime.now(MOSCOW).year), MONTHS.index(month.lower()) + 1, int(day), int(hour), int(minute), tzinfo=MOSCOW)
        parts = [plain_text(item.get("comment"))]
        for field, label in (("comment_plus", "Понравилось: "), ("comment_minus", "Не понравилось: ")):
            text = plain_text(item.get(field))
            if text:
                parts.append(label + text)
        entry = review(
            item["id"], "Пациент", "\n\n".join(filter(None, parts)),
            rating_or_none(item.get("stars")), date,
        )
        reviews[entry["id"]] = entry
    return total, list(reviews.values())


SOURCES = {
    "yandex": yandex,
    "2gis": two_gis,
    "sberzdorovie": sberzdorovie,
    "prodoctorov": prodoctorov,
}
