"""One Tokyo billing day. Reuse settled receipts, including catch-up of older dates."""
import calendar
import datetime as dt
from decimal import Decimal as D, ROUND_DOWN
from zoneinfo import ZoneInfo

JST = ZoneInfo("Asia/Tokyo")

def cap(day):
    value = dt.date.fromisoformat(day)
    days = calendar.monthrange(value.year, value.month)[1]
    return (D("100") / days).quantize(D("0.0000001"), rounding=ROUND_DOWN)

def tokyo(timestamp):
    at = dt.datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
    if at.tzinfo is None:
        raise ValueError("Missing timezone on API reservation")
    return at.astimezone(JST).date().isoformat()

def exposure(rows, day):
    cost = held = D(0)
    for row in rows:
        started = tokyo(row["started"])
        maximum = D(row["reservedUSD"])
        if not maximum.is_finite() or maximum <= 0 or started > day:
            raise ValueError("Invalid API reservation")
        if row["status"] not in ("completed", "complete", "incomplete") or "costUSD" not in row:
            # An unresolved call never frees headroom by crossing midnight.
            held += maximum
        elif started == day:
            price = D(row["costUSD"])
            if not D(0) <= price <= maximum:
                raise ValueError("Charge outside reservation")
            cost += price
    return cost, held

def n1_spend(books, day, totals):
    value = held = D(0)
    for date, book in books.items():
        rows = book["calls"]
        if (book["context"]["date"] != date or book["budgetUSD"] != "3"
            or len({r["stage"] for r in rows}) != len(rows) or totals(rows) != book["summary"]):
            raise ValueError("N1 usage does not match its ledger")
        paid, outstanding = exposure(rows, day)
        value += paid
        held += outstanding
    return value, held
