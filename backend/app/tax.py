"""Sales tax, the simple way: one rate per business, the areas it applies to, and taxable products.

Tax is worked out on what the customer pays for the goods or service after discounts. Tips,
delivery fees and gift card purchases aren't taxed, and paying with a gift card doesn't lower the tax
(it's just a way of paying). Each order keeps the tax it charged, inside its total.
"""

from decimal import ROUND_HALF_UP, Decimal

from app.models import Business

AREAS = ("products", "food", "rentals", "tickets")


def rate(business: Business | None, area: str) -> Decimal:
    """The percent for this area (0 if the business doesn't tax it)."""
    if business is None or area not in (business.tax_on or []):
        return Decimal(0)
    return Decimal(business.tax_rate or 0)


def of(amount_cents: int, percent: Decimal) -> int:
    """Tax on an amount, rounded to the nearest cent."""
    if amount_cents <= 0 or not percent:
        return 0
    return int((Decimal(amount_cents) * percent / 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
