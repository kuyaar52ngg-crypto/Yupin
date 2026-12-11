import uuid
from django.db import models
from django.contrib.auth.models import User

class Product(models.Model):
    sku = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=160)
    price = models.PositiveIntegerField()
    description = models.TextField()
    category = models.CharField(max_length=80, blank=True)
    published = models.BooleanField(default=False, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)


class Photo(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(Product, null=True, on_delete=models.CASCADE, related_name="photos")
    owner = models.ForeignKey(User, null=True, on_delete=models.SET_NULL)
    position = models.PositiveSmallIntegerField(default=0)
    full = models.BinaryField()
    thumb = models.BinaryField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position", "id"]


class Order(models.Model):
    class Status(models.TextChoices):
        NEW = "Новый"
        ACTIVE = "В работе"
        DONE = "Выполнен"

    token = models.CharField(max_length=64, unique=True)
    request_id = models.UUIDField(unique=True)
    session_fingerprint = models.CharField(max_length=64)
    name = models.CharField(max_length=120)
    contact_type = models.CharField(max_length=12)
    contact = models.CharField(max_length=254)
    total = models.PositiveBigIntegerField()
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.NEW, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    items = models.JSONField()


class ImportBatch(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    owner = models.ForeignKey(User, on_delete=models.CASCADE)
    rows = models.JSONField()
    result = models.JSONField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)
