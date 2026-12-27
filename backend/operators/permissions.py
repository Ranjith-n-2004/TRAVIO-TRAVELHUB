from rest_framework.permissions import BasePermission

from accounts.models import User


class IsTravioAdmin(BasePermission):
    # Marketplace administrators are separate from Django staff users.
    message = "A TRAVIO administrator account is required."

    def has_permission(self, request, view):
        user = request.user
        return user.is_authenticated and user.is_active and user.role == User.Role.ADMIN
