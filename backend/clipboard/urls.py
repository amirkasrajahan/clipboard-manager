from django.urls import path

from . import views

urlpatterns = [
    path('', views.history),
    path('/<int:item_id>', views.item),
]
