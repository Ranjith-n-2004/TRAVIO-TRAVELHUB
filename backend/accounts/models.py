from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models


class UserManager(BaseUserManager):
    def create_user(self, firebase_uid, email, **profile):
        """Call this only after the backend verifies the Firebase ID token."""
        if not firebase_uid or not firebase_uid.strip() or not email:
            raise ValueError("A Firebase UID and contact email are required.")

        # Registration accepts profile details only. Approval and staff access
        # are separate operations, so a client cannot choose its own privileges.
        user = self.model(
            firebase_uid=firebase_uid,
            email=self.normalize_email(email),
            name=profile.get("name", ""),
            phone=profile.get("phone", ""),
        )
        user.set_unusable_password()
        user.save(using=self._db)
        return user


class User(AbstractBaseUser, PermissionsMixin):
    # AbstractBaseUser supplies Django's authentication interface.
    # PermissionsMixin adds groups and permissions for Django administration.
    class Role(models.TextChoices):
        TRAVELLER = "traveller", "Traveller"
        OPERATOR = "operator", "Operator"
        ADMIN = "admin", "Administrator"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        PENDING = "pending", "Pending"
        SUSPENDED = "suspended", "Suspended"

    # Keep Django's numeric primary key for relationships. Firebase UIDs are
    # case-sensitive, unlike ordinary text in our MySQL database.
    firebase_uid = models.CharField(max_length=128, unique=True, db_collation="utf8mb4_bin")
    email = models.EmailField()
    name = models.CharField(max_length=150, blank=True)
    phone = models.CharField(max_length=32, blank=True)
    # Signup intent only controls who may apply. Approval still sets the role.
    operator_signup = models.BooleanField(default=False, editable=False)
    role = models.CharField(max_length=16, choices=Role, default=Role.TRAVELLER)
    account_status = models.CharField(max_length=16, choices=Status, default=Status.ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)

    # A marketplace administrator does not automatically get Django admin access.
    is_staff = models.BooleanField(default=False)

    USERNAME_FIELD = "firebase_uid"
    REQUIRED_FIELDS = ["email"]
    objects = UserManager()

    @property
    def is_active(self):
        # Derive this from one status field so the two values cannot disagree.
        return self.account_status == self.Status.ACTIVE


class AccountStatusChange(models.Model):
    """Keep an admin-only history without overwriting earlier decisions."""

    account = models.ForeignKey(User, on_delete=models.PROTECT, related_name="status_changes")
    actor = models.ForeignKey(User, on_delete=models.PROTECT, related_name="admin_actions")
    status = models.CharField(max_length=16, choices=User.Status)
    reason = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
