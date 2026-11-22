"""Versioned normalization shared by URL generation and SQLite derived storage."""
from django.db.backends.signals import connection_created
from django.utils.text import slugify


def public_lookup_key_v1(name, stored_slug, business_id):
    return slugify(name or "") or slugify(stored_slug or "") or str(business_id)


def register_public_identity(connection, **kwargs):
    if connection.vendor == "sqlite":
        connection.connection.create_function(
            "listacross_public_key_v1", 3, public_lookup_key_v1, deterministic=True
        )


def install_public_identity_function():
    connection_created.connect(
        register_public_identity, dispatch_uid="listings.public_identity.v1", weak=False
    )
