import re
import secrets
import uuid
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.utils.crypto import salted_hmac
from .catalog import MAX_PRICE
from .http import Problem, body, endpoint, field, integer, paginate
from .models import Order, Product

def validate_contact(data):
    kind = data.get("contact_type")
    contact = field(data, "contact", "Контакт", 254)
    if kind == "email":
        try:
            validate_email(contact)
        except ValidationError:
            raise Problem("Введите корректный email.")
    elif kind == "telegram":
        if not re.fullmatch(r"@?[A-Za-z][A-Za-z0-9_]{3,30}[A-Za-z0-9_]", contact):
            raise Problem("Введите имя в Telegram, например @buyer_demo.")
    elif kind == "phone":
        if not re.fullmatch(r"\+?[\d\s()-]+", contact) or not 7 <= len(re.sub(r"\D","",contact)) <= 15:
            raise Problem("Введите номер телефона с кодом страны или города.")
    else:
        raise Problem("Выберите способ связи.")
    return kind, contact


def serialize(order, staff=False, confirmation=False):
    data = {"id":order.pk, "number":str(order.pk).zfill(5), "total":order.total, "status":order.status,
            "created_at":order.created_at.isoformat(), "items":order.items}
    if staff:
        data.update(name=order.name, contact=order.contact, contact_type=order.contact_type)
    if confirmation:
        data["tracking_url"] = f"/track/{order.token}/"
    return data


def replay(order, fingerprint):
    if order.session_fingerprint != fingerprint:
        raise Problem("Обновите страницу и повторите оформление.", 409)
    return serialize(order, confirmation=True)


@endpoint("POST")
def checkout(request):
    data = body(request)
    name = field(data, "name", "Имя", 120)
    kind, contact = validate_contact(data)
    try:
        request_id = uuid.UUID(str(data.get("request_id")))
    except ValueError:
        raise Problem("Обновите страницу оформления.")
    # A retry returns the original private link only to its browser.
    fingerprint = salted_hmac("checkout-cookie", request.META.get("CSRF_COOKIE") or secrets.token_hex(32)).hexdigest()
    lines = data.get("items")
    if not isinstance(lines, list) or not 1 <= len(lines) <= 100:
        raise Problem("В заказе может быть от 1 до 100 разных товаров.")
    items = {}
    for line in lines:
        if not isinstance(line, dict):
            raise Problem("Проверьте позиции корзины.")
        pk = integer(line.get("id"), "Товар", 2**53-1)
        if pk in items:
            raise Problem("Позиции корзины повторяются.")
        qty = integer(line.get("quantity"), "Количество", 999)
        price = integer(line.get("price"), "Цена", MAX_PRICE)
        items[pk] = (qty, price)

    try:
        with transaction.atomic():
            existing = Order.objects.filter(request_id=request_id).first()
            if existing:
                return replay(existing, fingerprint)
            products = Product.objects.select_for_update().filter(pk__in=items).order_by("pk")
            by_id = {p.pk:p for p in products}
            missing = [pk for pk in items if pk not in by_id or not by_id[pk].published]
            if missing:
                raise Problem("Некоторые товары сняты с витрины. Удалите их из корзины.", 409,
                              code="unavailable", ids=missing)
            snapshots = [{"id":pk,"sku":by_id[pk].sku,"name":by_id[pk].name,"quantity":qty,"price":by_id[pk].price}
                         for pk, (qty, _) in items.items()]
            total = sum(x["price"]*x["quantity"] for x in snapshots)
            if any(by_id[pk].price != price for pk, (_, price) in items.items()):
                raise Problem("Цена изменилась. Подтвердите новый итог.", 409,
                              code="price_changed", items=snapshots, total=total)
            order = Order.objects.create(request_id=request_id, token=secrets.token_urlsafe(32),
                                         session_fingerprint=fingerprint, name=name, contact_type=kind,
                                         contact=contact, total=total, items=snapshots)
    except IntegrityError:
        existing = Order.objects.filter(request_id=request_id).first()
        if existing:
            return replay(existing, fingerprint)
        raise
    return serialize(order, confirmation=True)


@endpoint("GET")
def track(request, token):
    obj = Order.objects.filter(token=token).first()
    if not obj:
        raise Problem("Заказ по этой ссылке не найден.", 404)
    return serialize(obj)


@endpoint("GET POST", staff=True)
def buyer_orders(request, pk=None):
    if pk is None and request.method == "GET":
        orders = Order.objects.order_by("-pk")
        return {**paginate(orders, request, lambda obj:serialize(obj, staff=True), size=12),
                "new_count":orders.filter(status=Order.Status.NEW).count()}
    with transaction.atomic():
        obj = Order.objects.select_for_update().filter(pk=pk).first()
        if not obj:
            raise Problem("Заказ не найден.", 404)
        if request.method == "POST":
            status = body(request).get("status")
            next_status = {Order.Status.NEW:Order.Status.ACTIVE, Order.Status.ACTIVE:Order.Status.DONE}.get(obj.status)
            if not isinstance(status, str) or status not in (obj.status, next_status):
                raise Problem("Статус можно менять только по порядку.", 409)
            obj.status = status
            obj.save(update_fields=["status"])
        return serialize(obj, staff=True)
