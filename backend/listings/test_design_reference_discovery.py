from pathlib import Path
import unittest

from .services.design_reference_discovery import parse_design_reference


class DesignReferenceDiscoveryTests(unittest.TestCase):
    def test_optional_section_layout_defaults_to_one(self):
        reference = parse_design_reference(Path("barber-services-variant-1.jpg"))
        self.assertEqual((reference.family, reference.semantic_section, reference.section_design, reference.variant), ("barber", "services", "1", 1))

    def test_numbered_section_layout_is_preserved(self):
        reference = parse_design_reference(Path("barber-services-2-variant-1.jpg"))
        self.assertEqual(reference.section_design, "2")

    def test_qualifier_does_not_change_semantic_section(self):
        reference = parse_design_reference(Path("barber-header-transparent-1-variant-1.jpg"))
        self.assertEqual(reference.semantic_section, "header")
        self.assertEqual(reference.design_qualifier, "transparent-1")

    def test_aliases_and_reference_only_status(self):
        self.assertEqual(parse_design_reference(Path("barber-opening-times-variant-1.jpg")).semantic_section, "opening_hours")
        reference = parse_design_reference(Path("barber-reviews-variant-1.jpg"))
        self.assertEqual(reference.status, "reference_only")
        self.assertFalse(reference.supported)

    def test_malformed_and_raw_legacy_names_are_not_renamed(self):
        malformed = parse_design_reference(Path("classic-business-cta-2-variant1.jpg"))
        self.assertEqual(malformed.kind, "unclassified")
        raw = parse_design_reference(Path("service-pro/variation-1.jpg"))
        self.assertEqual(raw.kind, "full_page")
        self.assertTrue(raw.ambiguous)


if __name__ == "__main__":
    unittest.main()
