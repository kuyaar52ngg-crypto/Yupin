import json
import os
import secrets
from pathlib import Path
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from shop.images import create_photo
from shop.models import Product


class Command(BaseCommand):
    help = "Добавить учебный ассортимент; существующие товары сохраняют изменения."

    @transaction.atomic
    def handle(self, *args, **options):
        catalog = settings.BASE_DIR / "demo" / "catalog.json"
        if not catalog.is_file():
            raise CommandError("Демонстрационный каталог отсутствует.")
        added = 0
        # The catalog JSON is curated in display order. Highest id is shown first.
        for item in reversed(json.loads(catalog.read_text())):
            sku = item["sku"].upper()
            if Product.objects.filter(sku=sku).exists():
                continue
            product = Product.objects.create(sku=sku, name=item["name"], price=item["price"],
                        description=item["description"], category=item.get("category",""), published=True)
            sources = item.get("photos") or [item["image"]]
            for position, source in enumerate(sources):
                data = (settings.BASE_DIR / source).read_bytes()
                create_photo(data, product=product, position=position)
            added += 1
        self.stdout.write(f"Добавлено демонстрационных товаров: {added}")
        if settings.PRODUCTION:
            return
        user_model = get_user_model()
        if user_model.objects.filter(username="buyer").exists():
            return
        password_file = settings.BASE_DIR / ".local" / "buyer-password"
        if password_file.exists():
            password = password_file.read_text().strip()
        else:
            password = secrets.token_urlsafe(18)
            fd = os.open(password_file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            with os.fdopen(fd,"w") as handle:
                handle.write(password+"\n")
        user_model.objects.create_user(username="buyer", password=password, is_staff=True)
        self.stdout.write("Локальный логин buyer; пароль находится в .local/buyer-password.")
