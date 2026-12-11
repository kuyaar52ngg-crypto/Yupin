import json
from functools import wraps
from django.http import JsonResponse
from django.core.exceptions import RequestDataTooBig, ValidationError
from django.core.paginator import Paginator
from django.views.decorators.cache import never_cache

class Problem(Exception):
    def __init__(self, message, status=400, **extra):
        self.body = {"error": message, **extra}
        self.status = status


def csrf_error(request, reason=""):
    return JsonResponse({"error": "Сессия формы устарела. Обновите страницу."}, status=403)


def endpoint(methods, staff=False):
    def decorate(fn):
        @never_cache
        @wraps(fn)
        def wrapper(request, *args, **kwargs):
            if staff and not request.user.is_staff:
                return JsonResponse({"error": "Войдите в кабинет байера."}, status=403)
            if request.method not in methods.split():
                return JsonResponse({"error": "Метод не поддерживается."}, status=405)
            try:
                result = fn(request, *args, **kwargs)
                return JsonResponse(result) if isinstance(result, dict) else result
            except Problem as exc:
                return JsonResponse(exc.body, status=exc.status)
            except RequestDataTooBig:
                return JsonResponse({"error": "Файл слишком большой."}, status=413)
        return wrapper
    return decorate


def body(request):
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        raise Problem("Некорректный формат данных.")
    if not isinstance(data, dict):
        raise Problem("Проверьте содержимое формы.")
    return data


def field(data, key, label, maximum):
    val = data.get(key)
    if not isinstance(val, str) or not val.strip() or len(val.strip()) > maximum:
        raise Problem(f"Проверьте поле «{label}» (до {maximum} символов).")
    return val.strip()


def integer(value, label, upper):
    if type(value) != int or not 1 <= value <= upper:
        raise Problem(f"Поле «{label}» должно содержать целое число от 1 до {upper}.")
    return value


def paginate(qs, request, serializer, size=8):
    paginator = Paginator(qs, size)
    page = paginator.get_page(request.GET.get("page"))
    return {"items": [serializer(item) for item in page.object_list], "page": page.number,
            "pages": paginator.num_pages, "total": paginator.count}
