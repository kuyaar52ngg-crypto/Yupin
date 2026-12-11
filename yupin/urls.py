from django.urls import path, re_path
from shop import catalog, imports, orders

urlpatterns = [
    path("api/session/", catalog.session),
    path("api/login/", catalog.sign_in),
    path("api/logout/", catalog.sign_out),
    path("api/products/", catalog.products),
    path("api/products/<int:pk>/", catalog.products),
    path("media/<uuid:key>/<str:variant>/", catalog.media),
    path("api/orders/", orders.checkout),
    path("api/track/<str:token>/", orders.track),
    path("api/buyer/products/", catalog.buyer_products),
    path("api/buyer/products/<int:pk>/", catalog.buyer_products),
    path("api/buyer/orders/", orders.buyer_orders),
    path("api/buyer/orders/<int:pk>/", orders.buyer_orders),
    path("api/buyer/photos/", catalog.upload),
    path("api/buyer/import/template/", imports.template),
    path("api/buyer/import/preview/", imports.preview),
    path("api/buyer/import/confirm/", imports.confirm),
    path("", catalog.shell),
    path("cart/", catalog.shell),
    path("track/<str:token>/", catalog.shell),
    path("product/<int:pk>/", catalog.shell),
    re_path(r"^buyer/(?:[\w-]+/)*$", catalog.shell),
]
