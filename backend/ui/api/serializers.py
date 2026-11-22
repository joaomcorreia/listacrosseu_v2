from rest_framework import serializers
import math
import re
from hero_settings.models import HeroEffectSettings, UiTextTranslation
from ui.models import SidebarItem


class HeroEffectSettingsSerializer(serializers.ModelSerializer):
    def validate_flag_positions(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("Flag positions must be an object.")
        for code, position in value.items():
            if not isinstance(code, str) or len(code) != 2 or not code.isascii() or not code.islower() or not code.isalpha():
                raise serializers.ValidationError("Use two-letter lowercase country codes.")
            if not isinstance(position, dict):
                raise serializers.ValidationError("Each flag needs X/Y coordinates.")
            for key in ("x", "y"):
                number = position.get(key)
                if type(number) not in (int, float) or not math.isfinite(number) or not 0 <= number <= 100:
                    raise serializers.ValidationError("X/Y coordinates must be numbers from 0 to 100.")
        return value

    def validate_scene_settings(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("Scene settings must be an object.")
        ranges = {"dayOpacity": (0, 1), "nightOpacity": (0, 1), "starCount": (0, 120), "starOpacity": (0, 1), "starSize": (.5, 4), "twinkleIntensity": (0, 1), "nightOverlayIntensity": (0, .8)}
        for key, number in value.items():
            if key == "nightOverlayColor":
                if not isinstance(number, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", number):
                    raise serializers.ValidationError("Night overlay color must be a six-digit hex color.")
            elif key == "starDensity":
                if number not in ("low", "medium", "high"):
                    raise serializers.ValidationError("Star density must be low, medium or high.")
            elif key in ("starsEnabled", "twinkleEnabled", "celestialEnabled"):
                if type(number) is not bool:
                    raise serializers.ValidationError(f"{key} must be a boolean.")
            elif key in ranges:
                low, high = ranges[key]
                if type(number) not in (int, float) or not math.isfinite(number) or not low <= number <= high:
                    raise serializers.ValidationError(f"{key} must be a number between {low} and {high}.")
                if key == "starCount" and number != int(number):
                    raise serializers.ValidationError("Star count must be a whole number.")
            else:
                raise serializers.ValidationError(f"Unknown scene setting: {key}.")
        return value

    def update(self, instance, validated_data):
        if "scene_settings" in validated_data:
            validated_data["scene_settings"] = {**instance.scene_settings, **validated_data["scene_settings"]}
        for key, value in validated_data.items():
            setattr(instance, key, value)
        # A scene-only save must never write back a stale flag-position snapshot.
        instance.save(update_fields=[*validated_data, "updated_at"])
        return instance

    class Meta:
        model = HeroEffectSettings
        fields = ["enabled", "opacity", "intensity", "flag_positions", "scene_settings", "updated_at"]


class UiTextTranslationSerializer(serializers.ModelSerializer):
    class Meta:
        model = UiTextTranslation
        fields = ["group", "language", "data", "updated_at"]


class SidebarItemSerializer(serializers.ModelSerializer):
    slot = serializers.SlugRelatedField(slug_field="key", read_only=True)

    class Meta:
        model = SidebarItem
        fields = [
            "id",
            "slot",
            "title",
            "item_type",
            "content_html",
            "content_text",
            "image_url",
            "link_url",
            "link_text",
            "order",
            "is_active",
            "css_classes",
        ]
