"""Django checks these URL patterns in order and calls the first matching view."""

from django.contrib import admin
from django.urls import include, path

from accounts.management_api import change_status, directory
from accounts.views import me, register
from bookings.admin_api import all_bookings, overview
from operators.views import admin_applications, apply, my_application, review_application

# The leading dot means views.py is in the same Python package as this file.
from .views import health

urlpatterns = [
    path('api/', include('bookings.urls')),
    path('api/', include('trips.urls')),
    path('admin/', admin.site.urls),
    path('api/auth/register/', register, name='register'),
    path('api/auth/me/', me, name='me'),
    path('api/operators/application/', my_application, name='my-application'),
    path('api/operators/apply/', apply, name='operator-apply'),
    path('api/admin/overview/', overview, name='admin-overview'),
    path('api/admin/bookings/', all_bookings, name='admin-bookings'),
    path('api/admin/accounts/', directory, name='admin-accounts'),
    path('api/admin/accounts/<int:pk>/status/', change_status, name='admin-account-status'),
    path('api/admin/operators/applications/', admin_applications, name='admin-applications'),
    path('api/admin/operators/applications/<int:pk>/approve/', review_application,
         {'approve': True}, name='operator-approve'),
    path('api/admin/operators/applications/<int:pk>/reject/', review_application,
         {'approve': False}, name='operator-reject'),
    # Pass health without parentheses so Django can call it when a request arrives.
    # Other code can use reverse("health") to look up this URL by name.
    path('api/health/', health, name='health'),
]
