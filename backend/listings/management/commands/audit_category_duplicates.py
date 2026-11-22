"""Read-only report of likely overlapping category identities."""
from difflib import SequenceMatcher

from django.core.management.base import BaseCommand

from listings.category_suggestions import normalize_category_term
from listings.models import Category
from listings.public_querysets import public_businesses


class Command(BaseCommand):
    help = "Report likely duplicate/overlapping categories without merging anything."

    def handle(self, *args, **options):
        categories = list(Category.objects.all().prefetch_related("aliases", "parent"))
        counts = {}
        for category in categories:
            qs = public_businesses().filter(category=category)
            counts[category.id] = (qs.count(), qs.filter(tier="claimed").count())
        for index, left in enumerate(categories):
            left_terms = {normalize_category_term(left.name), normalize_category_term(left.slug)}
            left_terms.update(normalize_category_term(alias.term) for alias in left.aliases.all())
            for right in categories[index + 1:]:
                if left.parent_id != right.parent_id:
                    continue
                right_terms = {normalize_category_term(right.name), normalize_category_term(right.slug)}
                right_terms.update(normalize_category_term(alias.term) for alias in right.aliases.all())
                score = max(SequenceMatcher(None, a, b).ratio() for a in left_terms for b in right_terms if a and b)
                if score < 0.78 and not any(a == b or a.rstrip("s") == b.rstrip("s") for a in left_terms for b in right_terms):
                    continue
                reasons = [f"text similarity {score:.2f}"]
                if any(a.rstrip("s") == b.rstrip("s") for a in left_terms for b in right_terms):
                    reasons.append("singular/plural similarity")
                self.stdout.write(
                    f"{left.id}\t{left.name}\t{left.slug}\t{counts[left.id][0]}\t{counts[left.id][1]}\t{left.visibility_mode}\t"
                    f"{right.id}\t{right.name}\t{right.slug}\t{counts[right.id][0]}\t{counts[right.id][1]}\t{right.visibility_mode}\t{'; '.join(reasons)}"
                )
