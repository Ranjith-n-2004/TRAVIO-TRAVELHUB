from io import BytesIO
from uuid import uuid4

from django.core.files.base import ContentFile
from django.db import transaction
from django.http import FileResponse, Http404
from PIL import Image, ImageOps
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError


def prepare_cover(upload):
    # Decode actual pixels and write a fresh JPEG without the original GPS metadata.
    if upload.size > 5 * 1024 * 1024:
        raise ValidationError("Choose a photo no larger than 5 MB.")
    try:
        with Image.open(upload, formats=("JPEG", "PNG", "WEBP")) as image:
            if image.width * image.height > 24000000 or getattr(image, "is_animated", False):
                raise ValidationError("Choose a still photo up to 24 megapixels.")
            image.thumbnail((1600, 1600))
            rotated = ImageOps.exif_transpose(image).convert("RGBA")
            photo = Image.new("RGB", rotated.size, "white")
            photo.paste(rotated, mask=rotated.getchannel("A"))
            output = BytesIO()
            photo.save(output, "JPEG", quality=85)
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise ValidationError("Choose a valid JPEG, PNG or WebP photo.") from None
    return ContentFile(output.getvalue(), name=f"{uuid4().hex}.jpg")


def save_gallery(serializer, **values):
    # Only accept removals from this trip. The serializer validated them under the trip lock.
    photos = serializer.validated_data.pop("photos", [])
    removed = serializer.validated_data.pop("remove_photos", [])
    old = serializer.instance.gallery if serializer.instance else []
    storage = serializer.Meta.model._meta.get_field("cover").storage
    added = []
    try:
        for photo in photos:
            added.append(storage.save("trip-covers/" + photo.name, photo))
        gallery = [name for name in old if name not in removed] + added
        serializer.save(gallery=gallery, **values)
    except Exception:
        # File storage cannot roll back a failed database write on its own.
        for name in added:
            storage.delete(name)
        raise
    for name in removed:
        transaction.on_commit(lambda key=name: storage.delete(key), robust=True)


class CoverMixin:
    @action(detail=True, methods=["get"])
    def cover(self, request, pk=None):
        # The parent viewset checks approval, ownership or admin permissions.
        trip = self.get_object()
        key = request.query_params.get("v")
        if not key or (key != trip.cover.name and key not in trip.gallery):
            raise Http404
        try:
            response = FileResponse(trip.cover.storage.open(key, "rb"), content_type="image/jpeg")
        except FileNotFoundError:
            raise Http404 from None
        response["Cache-Control"] = "private, no-store"
        return response
