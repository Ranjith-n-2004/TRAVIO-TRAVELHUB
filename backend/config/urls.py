"""Django checks these URL patterns in order and calls the first matching view."""

from django.contrib import admin
from django.urls import path

from accounts.views import me, register
from operators.views import admin_applications, apply

# The leading dot means views.py is in the same Python package as this file.
from .views import health

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/auth/register/', register, name='register'),
    path('api/auth/me/', me, name='me'),
    path('api/operators/apply/', apply, name='operator-apply'),
    path('api/admin/operators/applications/', admin_applications, name='admin-applications'),
    # Pass health without parentheses so Django can call it when a request arrives.
    # Other code can use reverse("health") to look up this URL by name.
    path('api/health/', health, name='health'),
]
