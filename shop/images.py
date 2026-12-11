from io import BytesIO
from PIL import Image, ImageOps, UnidentifiedImageError
from .http import Problem
from .models import Photo

MAX_BYTES = 3 * 1024 * 1024
MAX_PIXELS = 20_000_000


def normalize(data):
    if not data or len(data) > MAX_BYTES:
        raise Problem("Размер изображения должен быть не более 3 МБ.")
    try:
        with Image.open(BytesIO(data)) as original:
            if original.format not in {"JPEG", "PNG", "WEBP"}:
                raise Problem("Выберите изображение JPG, PNG или WebP.")
            if original.width * original.height > MAX_PIXELS:
                raise Problem("Разрешение изображения превышает 20 мегапикселей.")
            original.verify()
        with Image.open(BytesIO(data)) as original:
            image = ImageOps.exif_transpose(original).convert("RGB")
            sizes = []
            for bound in (1200, 420):
                image.thumbnail((bound, bound), Image.Resampling.LANCZOS)
                out = BytesIO()
                image.save(out, format="WEBP", quality=83)
                sizes.append(out.getvalue())
        return sizes
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, SyntaxError, ValueError):
        raise Problem("Не удалось прочитать изображение. Проверьте формат и содержимое.")


def create_photo(data, **fields):
    full, thumb = normalize(data)
    return Photo.objects.create(full=full, thumb=thumb, **fields)
