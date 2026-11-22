"""Read-only discovery and filename mapping for Generated Website references."""

from dataclasses import dataclass
import argparse
from pathlib import Path
import re
from typing import Iterable, Optional

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
SUPPORTED_SECTIONS = {"header", "hero", "about", "services", "cta", "gallery", "why_choose_us", "opening_hours", "faq", "contact", "location", "footer"}
REFERENCE_ONLY_SECTIONS = {"team", "reviews", "pricing", "brands", "blog", "newsletter", "counters", "achievements", "appointment", "service_area", "work_process", "intro", "quote"}
SECTION_ALIASES = {
    "opening-times": "opening_hours", "opening-hours": "opening_hours", "portfolio": "gallery", "projects": "gallery",
    "contact-us": "contact", "contacts": "contact", "why-us": "why_choose_us", "why-choose-us": "why_choose_us",
    "blog-cards": "blog", "brands-slider": "brands", "statistics": "counters", "counter": "counters", "map": "location",
}
_SELF_DESCRIBING = re.compile(r"^(?P<family>.+?)-(?P<design>.+)-variant-(?P<variant>\d+)$", re.IGNORECASE)
_RAW_FULL_PAGE = re.compile(r"^(?P<family>.+?)-variant-(?P<variant>\d+)$", re.IGNORECASE)
_RAW_VARIATION = re.compile(r"^(?P<family>.+?)-variation-(?P<variant>\d+)$", re.IGNORECASE)
_BARE_VARIATION = re.compile(r"^variation-(?P<variant>\d+)$", re.IGNORECASE)
_BARE_VARIANT = re.compile(r"^variant-(?P<variant>\d+)$", re.IGNORECASE)
_VARIANT_FOLDER = re.compile(r"^variant-(?P<variant>\d+)$", re.IGNORECASE)


@dataclass(frozen=True)
class DesignReference:
    path: Path
    family: str
    variant: Optional[int]
    design_name: Optional[str]
    semantic_section: Optional[str]
    supported: bool
    kind: str
    ambiguous: bool = False
    reason: Optional[str] = None
    section_design: str = "1"
    design_qualifier: Optional[str] = None
    status: str = "ambiguous"


def _normalize_section(design_name: str) -> tuple[str, str]:
    parts = design_name.lower().split("-")
    for size in range(len(parts), 0, -1):
        candidate = "-".join(parts[:size])
        canonical = SECTION_ALIASES.get(candidate, candidate.replace("-", "_"))
        if candidate in SECTION_ALIASES or canonical in SUPPORTED_SECTIONS or canonical in REFERENCE_ONLY_SECTIONS:
            return canonical, "-".join(parts[size:])
    return design_name.lower().replace("-", "_"), ""


def _section_metadata(design_name: str) -> tuple[str, str, Optional[str]]:
    semantic, remainder = _normalize_section(design_name)
    parts = remainder.split("-") if remainder else []
    section_design = parts.pop(0) if parts and parts[0].isdigit() else "1"
    return semantic, section_design, "-".join(parts) or None


def _section_reference(path: Path, family: str, variant: int, design_name: str) -> DesignReference:
    semantic, section_design, qualifier = _section_metadata(design_name)
    status = "supported" if semantic in SUPPORTED_SECTIONS else "reference_only" if semantic in REFERENCE_ONLY_SECTIONS else "ambiguous"
    return DesignReference(path, family, variant, design_name, semantic, status == "supported", "section", status == "ambiguous", "semantic section is not recognized" if status == "ambiguous" else None, section_design, qualifier, status)


def _split_self_describing(stem: str, folder_family: str) -> tuple[str, str, int]:
    match = re.search(r"-variant-(?P<variant>\d+)$", stem, re.IGNORECASE)
    if not match:
        raise ValueError("missing variant suffix")
    prefix = stem[: match.start()]
    parts = prefix.split("-")
    for split in range(len(parts) - 1, 0, -1):
        design = "-".join(parts[split:])
        semantic, _ = _normalize_section(design)
        if semantic in SUPPORTED_SECTIONS or semantic in REFERENCE_ONLY_SECTIONS:
            return "-".join(parts[:split]), design, int(match.group("variant"))
    if prefix.lower().startswith(folder_family.lower() + "-"):
        return folder_family, prefix[len(folder_family) + 1 :], int(match.group("variant"))
    return parts[0], "-".join(parts[1:]), int(match.group("variant"))


def parse_design_reference(path: Path, *, family_hint: Optional[str] = None) -> DesignReference:
    """Parse one image path using the self-describing convention."""
    stem = path.stem
    variant_folder = _VARIANT_FOLDER.match(path.parent.name)
    parent_family = family_hint or (path.parent.parent.name if variant_folder else path.parent.name)
    match = _SELF_DESCRIBING.match(stem)
    if match:
        family, design, variant = _split_self_describing(stem, parent_family)
        return _section_reference(path, family, variant, design)
    match = _RAW_FULL_PAGE.match(stem)
    if match:
        return DesignReference(path, parent_family, int(match.group("variant")), None, None, False, "full_page", status="raw_full_page")
    match = _RAW_VARIATION.match(stem) or _BARE_VARIATION.match(stem)
    if match:
        return DesignReference(path, parent_family, int(match.group("variant")), None, None, False, "full_page", True, "variation is a raw full-page reference, but its legacy name is not self-describing", status="raw_full_page")
    match = _BARE_VARIANT.match(stem)
    if match:
        return DesignReference(path, parent_family, int(match.group("variant")), None, None, False, "full_page", status="raw_full_page")
    if variant_folder and stem.lower() == path.parent.name.lower():
        return DesignReference(path, parent_family, int(variant_folder.group("variant")), None, None, False, "full_page", status="raw_full_page")
    return DesignReference(path, parent_family, None, None, None, False, "unclassified", True, "does not match a supported filename convention", status="ambiguous")


def discover_design_references(root: Path) -> list[DesignReference]:
    """Discover image references below ``root`` without requiring complete folders."""
    paths: Iterable[Path] = (path for path in root.rglob("*") if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS)
    return sorted((parse_design_reference(path) for path in paths), key=lambda item: (item.family.lower(), item.variant or 0, str(item.path).lower()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Audit Generated Website design references.")
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    references = discover_design_references(args.root)
    print(f"total: {len(references)}")
    print(f"self_describing: {sum(item.kind == 'section' for item in references)}")
    print(f"raw_full_page: {sum(item.status == 'raw_full_page' for item in references)}")
    print(f"ambiguous: {sum(item.ambiguous for item in references)}")
    print("ambiguous_filenames:")
    for item in references:
        if item.ambiguous:
            print(f"- {item.path}")
    print("parse_failures:")
    for item in references:
        if item.kind == "unclassified":
            print(f"- {item.path}")
