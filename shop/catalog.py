import re
import uuid
from datetime import timedelta
from django.contrib.auth import authenticate, login, logout
from django.db import IntegrityError, transaction
from django.db.models import Prefetch, Q
from django.http import HttpResponse
from django.shortcuts import render, redirect
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.cache import never_cache
from .http import Problem, body, endpoint, field, integer, paginate
from .models import Product, Photo
from .images import MAX_BYTES, create_photo

MAX_PRICE = 10_000_000
MAX_PHOTOS = 12

@ensure_csrf_cookie
@never_cache
def shell(request, **kwargs):
    if request.path.startswith("/buyer/") and request.path != "/buyer/login/" and not request.user.is_staff:
        return redirect("/buyer/login/")
    return render(request, "shop.html")


@ensure_csrf_cookie
@endpoint("GET")
def session(request):
    return {"authenticated": bool(request.user.is_staff), "username": request.user.get_username()}


@endpoint("POST")
def sign_in(request):
    data = body(request)
    username = field(data, "username", "Логин", 150)
    password = field(data, "password", "Пароль", 1000)
    user = authenticate(request, username=username, password=password)
    if not user or not user.is_staff:
        raise Problem("Неверный логин или пароль.", 403)
    login(request, user)
    return {"authenticated": True, "username": user.get_username()}


@endpoint("POST", staff=True)
def sign_out(request):
    logout(request)
    return {"authenticated": False}


def photo_data(p):
    base = f"/media/{p.pk}/"
    return {"id": str(p.pk), "url": base+"full/", "thumbnail": base+"thumb/"}


def product_data(product, detail=True):
    photos = [photo_data(p) for p in product.photos.all()]
    return {"id": product.pk, "sku": product.sku, "name": product.name, "price": product.price,
            "description": product.description, "category": product.category, "published": product.published,
            "thumbnail": photos[0]["thumbnail"] if photos else "", "photos": photos if detail else []}


def products_with_photos():
    return Product.objects.prefetch_related(Prefetch("photos", queryset=Photo.objects.only("id", "product_id", "position")))


def browse(request, buyer=False, pk=None):
    qs = products_with_photos()
    if not buyer:
        qs = qs.filter(published=True)
    if pk is not None:
        obj = qs.filter(pk=pk).first()
        if not obj:
            raise Problem("Товар не найден.", 404)
        return product_data(obj)
    query = request.GET.get("q","").strip()
    if query:
        qs = qs.filter(Q(name__icontains=query) | Q(sku__icontains=query) | Q(category__icontains=query))
    category = request.GET.get("category", "")
    if category:
        qs = qs.filter(category=category)
    return paginate(qs.order_by("-id"), request, lambda p: product_data(p, detail=False))


@endpoint("GET")
def products(request, pk=None):
    return browse(request, pk=pk)


def sku_value(data):
    sku = field(data, "sku", "Артикул", 64).upper()
    if not re.fullmatch(r"[\w.-]+", sku):
        raise Problem("Артикул может содержать буквы, цифры, дефис, точку и подчёркивание.")
    return sku


@endpoint("GET POST", staff=True)
def buyer_products(request, pk=None):
    if request.method == "GET":
        return browse(request, buyer=True, pk=pk)
    data = body(request)
    sku = sku_value(data)
    name = field(data, "name", "Название", 160)
    price = integer(data.get("price"), "Цена", MAX_PRICE)
    description = field(data, "description", "Описание", 5000)
    published = data.get("published")
    if type(published) is not bool:
        raise Problem("Укажите видимость товара.")
    ids = data.get("photo_ids")
    if not isinstance(ids, list) or len(ids) > MAX_PHOTOS:
        raise Problem("Можно добавить до 12 фотографий.")
    try:
        ids = [uuid.UUID(str(item)) for item in ids]
    except ValueError:
        raise Problem("Проверьте выбранные фотографии.")
    if len(set(ids)) != len(ids):
        raise Problem("Фотография выбрана повторно.")
    if published and not ids:
        raise Problem("Для публикации добавьте фотографию.")
    try:
        with transaction.atomic():
            obj = Product.objects.select_for_update().filter(pk=pk).first() if pk else Product()
            if obj is None:
                raise Problem("Товар не найден.", 404)
            allowed = Q(product__isnull=True, owner=request.user)
            if pk:
                allowed |= Q(product_id=pk)
            selected = Photo.objects.select_for_update().filter(allowed, id__in=ids).only("id", "product_id")
            selected = {p.pk:p for p in selected}
            if len(selected) != len(ids):
                raise Problem("Фотографию нужно загрузить ещё раз.")
            obj.sku, obj.name, obj.price, obj.description, obj.published = sku, name, price, description, published
            obj.save()
            obj.photos.exclude(pk__in=ids).delete()
            for position, key in enumerate(ids):
                Photo.objects.filter(pk=key).update(product=obj, position=position)
    except IntegrityError:
        raise Problem("Товар с таким артикулом уже существует.", 409)
    return product_data(products_with_photos().get(pk=obj.pk))


@endpoint("POST", staff=True)
def upload(request):
    photo = request.FILES.get("file")
    if not photo or photo.size > MAX_BYTES:
        raise Problem("Выберите изображение до 3 МБ.")
    Photo.objects.filter(product__isnull=True, created_at__lt=timezone.now()-timedelta(days=2)).delete()
    return photo_data(create_photo(photo.read(), owner=request.user))


@endpoint("GET")
def media(request, key, variant):
    if variant not in ("thumb", "full"):
        raise Problem("Изображение не найдено.", 404)
    qs = Photo.objects.all()
    if not request.user.is_staff:
        qs = qs.filter(product__published=True)
    blob = qs.filter(pk=key).values_list(variant, flat=True).first()
    if blob is None:
        raise Problem("Изображение не найдено.", 404)
    return HttpResponse(bytes(blob), content_type="image/webp")
