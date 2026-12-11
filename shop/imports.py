import http.client
import ipaddress
import re
import socket
import ssl
import time
import uuid
from datetime import timedelta
from io import BytesIO
from urllib.parse import urlsplit, urlunsplit
from zipfile import ZipFile, BadZipFile
from xml.etree.ElementTree import ParseError
from defusedxml.common import DefusedXmlException
from django.db import IntegrityError, transaction
from django.http import HttpResponse
from django.utils import timezone
from openpyxl import Workbook, load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from .catalog import MAX_PRICE, sku_value
from .http import Problem, body, endpoint, field, integer
from .images import MAX_BYTES, create_photo
from .models import ImportBatch, Photo, Product

HEADERS = ("Артикул", "Название", "Цена", "Описание", "Ссылки на фото")


class PinnedHTTPS(http.client.HTTPSConnection):
    """Connect to the validated IP, retaining hostname verification and TLS SNI."""
    def __init__(self, host, ip, timeout):
        super().__init__(host, timeout=timeout, context=ssl.create_default_context())
        self.ip = ip

    def connect(self):
        raw = socket.create_connection((self.ip, 443), timeout=self.timeout)
        try:
            self.sock = self._context.wrap_socket(raw, server_hostname=self.host)
        except Exception:
            raw.close()
            raise


def fetch_image(url, deadline):
    try:
        parts = urlsplit(url)
        host = parts.hostname
        if parts.scheme != "https" or not host or parts.port not in (443,None) or parts.username or parts.password:
            raise Problem("Для фото нужна публичная HTTPS-ссылка.")
        addresses = [a[4][0] for a in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)]
        if not addresses or any(not ipaddress.ip_address(a).is_global for a in addresses):
            raise Problem("Для фото нужна публичная HTTPS-ссылка.")
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise Problem("Время загрузки фото истекло. Попробуйте меньший файл.")
        conn = PinnedHTTPS(host, addresses[0], min(4,remaining))
        try:
            conn.request("GET", urlunsplit(("", "", parts.path or "/", parts.query, "")), headers={"Accept":"image/*"})
            response = conn.getresponse()
            if response.status != 200:
                raise Problem("Ссылка должна вести прямо на доступное изображение.")
            data = bytearray()
            while len(data) <= MAX_BYTES:
                if time.monotonic() >= deadline:
                    raise Problem("Загрузка фото заняла слишком много времени.")
                chunk = response.read1(min(65536, MAX_BYTES+1-len(data)))
                if not chunk:
                    break
                data.extend(chunk)
            return bytes(data)
        finally:
            conn.close()
    except (ValueError, OSError, UnicodeError, http.client.HTTPException):
        raise Problem("Не удалось загрузить фото по ссылке.")


@endpoint("GET", staff=True)
def template(request):
    wb = Workbook()
    sheet = wb.active
    sheet.title = "Товары"
    sheet.append(HEADERS)
    for col, width in zip("ABCDE", [22,36,14,55,60]):
        sheet.column_dimensions[col].width = width
    sheet.freeze_panes = "A2"
    out = BytesIO()
    wb.save(out)
    response = HttpResponse(out.getvalue(), content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    response["Content-Disposition"] = 'attachment; filename="yupin-template.xlsx"'
    return response


def read_rows(file):
    if not file or file.size > 2 * 1024 * 1024:
        raise Problem("Выберите XLSX-файл до 2 МБ.")
    raw = file.read()
    try:
        with ZipFile(BytesIO(raw)) as archive:
            members = archive.infolist()
            if len(members) > 160 or sum(m.file_size for m in members) > 12*1024*1024:
                raise Problem("Книга Excel слишком большая.")
        workbook = load_workbook(BytesIO(raw), read_only=True, data_only=True, keep_links=False)
        try:
            worksheets = workbook.worksheets
            if not worksheets:
                raise Problem("В книге Excel нет листа с таблицей. Используйте шаблон XLSX.")
            active_sheet = workbook.active
            candidates = [active_sheet] if active_sheet in worksheets else worksheets
            for sheet in candidates:
                stream = sheet.iter_rows(values_only=True, max_col=5, max_row=202)
                headers = tuple(str(value or "").strip() for value in next(stream, ()))
                if headers == HEADERS:
                    break
                stream.close()
            else:
                raise Problem("Заголовки столбцов должны совпадать с шаблоном.")
            rows = [(i, values) for i, values in enumerate(stream,2) if any(v is not None for v in values)]
            if (sheet.max_row or 0) > 201 or any(i>201 for i,_ in rows):
                raise Problem("В одном файле может быть до 200 строк с товарами.")
        finally:
            workbook.close()
    except (BadZipFile, InvalidFileException, ValueError, TypeError, KeyError, OSError, ParseError, DefusedXmlException, IndexError):
        raise Problem("Не удалось прочитать книгу Excel. Используйте шаблон XLSX.")
    if not rows:
        raise Problem("В файле нет товаров.")
    return rows


def public_row(row):
    return {k:row.get(k) for k in ("row","sku","name","price","action","error")}


@endpoint("POST", staff=True)
def preview(request):
    rows = read_rows(request.FILES.get("file"))
    seen = set()
    prepared = []
    deadline = time.monotonic() + 18
    downloaded = 0
    ImportBatch.objects.filter(created_at__lt=timezone.now()-timedelta(days=2)).delete()
    for number, (sku,name,price,description,links) in rows:
        row = {"row":number, "sku":str(sku or "").strip(), "name":str(name or "").strip(),
               "price":price if type(price) in (float,int) else str(price or ""), "error":""}
        try:
            row["sku"] = sku_value(row)
            field(row,"name","Название",160)
            row["description"] = field({"d":description},"d","Описание",5000)
            if isinstance(price,float) and price.is_integer():
                price = int(price)
            if isinstance(price,str) and re.fullmatch(r"[0-9]{1,8}",price.strip()):
                price = int(price)
            row["price"] = integer(price,"Цена",MAX_PRICE)
            if row["sku"] in seen:
                raise Problem("Артикул повторяется в файле.")
            seen.add(row["sku"])
            existing = Product.objects.filter(sku=row["sku"]).first()
            row["action"] = "update" if existing else "create"
            row["version"] = existing.updated_at.isoformat() if existing else None
            urls = [s.strip() for s in re.split(r"[,;\n]+",str(links or "")) if s.strip()]
            if len(urls)>12 or downloaded+len(urls)>24:
                raise Problem("В одной карточке допустимо до 12 ссылок, в книге до 24.")
            downloaded += len(urls)
            row["photo_ids"] = []
            for url in urls:
                photo = create_photo(fetch_image(url, deadline),owner=request.user)
                row["photo_ids"].append(str(photo.pk))
        except Problem as exc:
            row.update(action="error",error=exc.body["error"])
        prepared.append(row)
    batch = ImportBatch.objects.create(owner=request.user,rows=prepared)
    return {"token":str(batch.pk),"rows":[public_row(row) for row in prepared]}


@endpoint("POST", staff=True)
def confirm(request):
    try:
        key = uuid.UUID(str(body(request).get("token")))
    except ValueError:
        raise Problem("Предпросмотр не найден.",404)
    with transaction.atomic():
        batch = ImportBatch.objects.select_for_update().filter(pk=key, owner=request.user).first()
        if not batch or batch.created_at < timezone.now()-timedelta(hours=1):
            raise Problem("Предпросмотр устарел. Загрузите файл ещё раз.", 409)
        if batch.result is not None:
            return batch.result
        result = {"created":0,"updated":0,"errors":0}
        for row in batch.rows:
            if row["action"] == "error":
                result["errors"] += 1
                continue
            product = Product.objects.select_for_update().filter(sku=row["sku"]).first()
            version = product.updated_at.isoformat() if product else None
            if row["version"] != version:
                raise Problem("Каталог изменился после предпросмотра. Загрузите файл ещё раз.",409)
            product = product or Product(sku=row["sku"])
            product.name, product.description, product.price = row["name"], row["description"], row["price"]
            try:
                with transaction.atomic():
                    product.save()
            except IntegrityError:
                raise Problem("Каталог изменился. Обновите предпросмотр.", 409)
            if row["photo_ids"]:
                product.photos.all().delete()
                for pos, photo_id in enumerate(row["photo_ids"]):
                    count = Photo.objects.filter(pk=photo_id, owner=request.user, product__isnull=True).update(product=product,position=pos)
                    if count != 1:
                        raise Problem("Фото изменились. Обновите предпросмотр.",409)
            result["created" if row["action"]=="create" else "updated"] += 1
        batch.result = result
        batch.save(update_fields=["result"])
        return result
