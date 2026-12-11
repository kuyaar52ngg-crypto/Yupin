import json
import secrets
import uuid
from io import BytesIO
from unittest.mock import patch
from PIL import Image
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase
from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from .models import Order, Product

def picture():
    out = BytesIO()
    Image.new("RGB",(800,600),"blue").save(out,format="PNG")
    return out.getvalue()


class ShopFlowTests(TestCase):
    def setUp(self):
        self.buyer = get_user_model().objects.create_user("test-buyer", password=secrets.token_urlsafe(24), is_staff=True)
        self.staff = Client()
        self.staff.force_login(self.buyer)
        self.guest = Client(enforce_csrf_checks=True)
        self.guest.get("/api/session/")
        self.csrf = self.guest.cookies["csrftoken"].value

    def post(self, url, data, client=None):
        return (client or self.staff).post(url, data, content_type="application/json", HTTP_X_CSRFTOKEN=self.csrf)

    def upload(self):
        response = self.staff.post("/api/buyer/photos/",{"file":SimpleUploadedFile("cup.png", picture())})
        self.assertEqual(response.status_code,200)
        return response.json()

    def cup(self):
        photo = self.upload()
        payload = {"name":"Термокружка 350 мл","sku":"CUP","price":790,"description":"Кружка для дороги",
                   "published":True,"photo_ids":[photo["id"]]}
        response = self.post("/api/buyer/products/", payload)
        self.assertEqual(response.status_code,200)
        return response.json()["id"],payload

    def order(self, pk, price=790):
        return {"request_id":str(uuid.uuid4()),"name":"Демо","contact_type":"email","contact":"buyer@example.com",
                "items":[{"id":pk,"quantity":2,"price":price}]}

    def test_guest_visibility_and_image_validation(self):
        pk,payload = self.cup()
        p = self.guest.get(f"/api/products/{pk}/").json()
        self.assertEqual(p["name"],"Термокружка 350 мл")
        thumb = self.guest.get(p["thumbnail"])
        self.assertLessEqual(max(Image.open(BytesIO(thumb.content)).size),420)
        self.assertEqual(self.guest.get("/api/buyer/orders/").status_code,403)
        self.assertEqual(self.guest.get("/buyer/products/").status_code,302)
        self.assertEqual(self.staff.post("/api/buyer/photos/",{"file":SimpleUploadedFile("x.png",b"data")}).status_code,400)
        self.assertEqual(self.post(f"/api/buyer/products/{pk}/",{**payload,"published":False}).status_code,200)
        self.assertEqual(self.guest.get(f"/api/products/{pk}/").status_code,404)
        self.assertEqual(self.guest.get(p["thumbnail"]).status_code,404)
        self.assertEqual(self.post("/api/orders/",self.order(pk),self.guest).json()["code"],"unavailable")

    def test_order_history_price_confirmation_and_status(self):
        pk,payload = self.cup()
        cart = self.order(pk)
        order = self.post("/api/orders/",cart,self.guest).json()
        self.assertEqual(order["total"],1580)
        self.assertEqual(self.post("/api/orders/",cart,self.guest).json()["id"],order["id"])
        self.assertEqual(Order.objects.count(),1)
        api = f"/api/buyer/orders/{order['id']}/"
        self.assertEqual(self.staff.get("/api/buyer/orders/").json()["new_count"],1)
        self.assertEqual(self.post(api,{"status":"Выполнен"}).status_code,409)
        for status in ("В работе","Выполнен"):
            self.assertEqual(self.post(api,{"status":status}).json()["status"],status)
        self.assertEqual(self.staff.get(api).json()["contact"],"buyer@example.com")
        self.assertEqual(self.post(f"/api/buyer/products/{pk}/",{**payload,"price":890}).status_code,200)
        cart = self.order(pk)
        conflict = self.post("/api/orders/",cart,self.guest)
        self.assertEqual(conflict.status_code,409)
        self.assertEqual(conflict.json()["total"],1780)
        self.assertEqual(Order.objects.count(),1)
        cart["items"][0]["price"] = 890
        self.assertEqual(self.post("/api/orders/",cart,self.guest).json()["total"],1780)
        public = self.guest.get("/api"+order["tracking_url"]).json()
        self.assertEqual((public["total"],public["status"]),(1580,"Выполнен"))
        self.assertNotIn("contact",public)
        self.assertNotIn("name",public)

    def test_checkout_validation_and_csrf(self):
        pk,_ = self.cup()
        cart = self.order(pk)
        self.assertEqual(self.guest.post("/api/orders/",cart,content_type="application/json").status_code,403)
        for val in (0,-1,1.5,True,"2"):
            cart["items"][0]["quantity"] = val
            self.assertEqual(self.post("/api/orders/",cart,self.guest).status_code,400)
        cart["items"][0]["quantity"] = 1
        self.assertEqual(self.post("/api/orders/",{**cart,"contact":""},self.guest).status_code,400)
        self.assertEqual(Order.objects.count(),0)

    def test_preview_commit_and_repeat(self):
        pk,_ = self.cup()
        wb = Workbook()
        ws = wb.active
        for line in [
                ("Артикул","Название","Цена","Описание","Ссылки на фото"),
                ("NEW","Новый",100,"Описание",""),
                ("CUP","Изменена",820,"Описание",""),
                ("BAD","Ошибка",-5,"Описание","")]:
            ws.append(line)
        out=BytesIO()
        wb.save(out)
        response=self.staff.post("/api/buyer/import/preview/",{"file":SimpleUploadedFile("demo.xlsx",out.getvalue())})
        self.assertEqual(response.status_code,200)
        data = response.json()
        self.assertEqual([r["action"] for r in data["rows"]],["create","update","error"])
        self.assertEqual(data["rows"][2]["row"],4)
        self.assertEqual(Product.objects.count(),1)
        for i in range(2):
            self.assertEqual(self.post("/api/buyer/import/confirm/",{"token":data["token"]}).json(),
                             {"created":1,"updated":1,"errors":1})
        self.assertFalse(Product.objects.get(sku="NEW").published)
        existing = Product.objects.get(pk=pk)
        self.assertTrue(existing.published)
        self.assertEqual(existing.price,820)
        self.assertEqual(existing.photos.count(),1)

    def test_import_preview_rejects_workbook_with_only_chart_sheet(self):
        workbook = Workbook()
        data = workbook.active
        data.append([1])
        chart = BarChart()
        chart.add_data(Reference(data, min_col=1, min_row=1, max_row=1))
        workbook.create_chartsheet("График").add_chart(chart)
        workbook.remove(data)
        out = BytesIO()
        workbook.save(out)

        response = self.staff.post("/api/buyer/import/preview/", {
            "file": SimpleUploadedFile("chart.xlsx", out.getvalue()),
        })

        self.assertEqual(response.status_code, 400)
        self.assertIn("шаблон XLSX", response.json()["error"])

    def test_import_preview_uses_product_worksheet_when_chart_is_active(self):
        workbook = Workbook()
        workbook.active.append(["Примечания"])
        products = workbook.create_sheet("Товары")
        products.append(["Артикул", "Название", "Цена", "Описание", "Ссылки на фото"])
        products.append(["CUP-CHART", "Кружка", 790, "Кружка для дороги"])
        chart = BarChart()
        chart.add_data(Reference(products, min_col=3, min_row=2, max_row=2))
        chart_sheet = workbook.create_chartsheet("График")
        chart_sheet.add_chart(chart)
        workbook.active = chart_sheet
        out = BytesIO()
        workbook.save(out)

        response = self.staff.post("/api/buyer/import/preview/", {
            "file": SimpleUploadedFile("chart-and-products.xlsx", out.getvalue()),
        })

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["rows"], [{
            "row": 2, "sku": "CUP-CHART", "name": "Кружка",
            "price": 790, "action": "create", "error": "",
        }])
