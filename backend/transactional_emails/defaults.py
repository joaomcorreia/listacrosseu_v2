"""Code-owned keys, English defaults and per-flow placeholder allowlists."""
DEFAULTS = {
    'account_verification': {
        'name': 'Account verification', 'sender_setting': 'ACCOUNT_FROM_EMAIL',
        'subject': 'Confirm your ListAcross EU account',
        'text_body': 'Confirm your account by opening this link:\n\n{{verification_url}}\n\nThis link expires in 24 hours.',
        'variables': {'first_name': 'Account first name; may be empty.', 'verification_url': 'Verification link for this account.'},
    },
    'password_reset': {
        'name': 'Password reset', 'sender_setting': 'ACCOUNT_FROM_EMAIL',
        'subject': 'Reset your ListAcross EU password',
        'text_body': 'Reset your password by opening this link:\n\n{{reset_url}}\n\nThis link expires in 1 hour.',
        'variables': {'first_name': 'Account first name; may be empty.', 'reset_url': 'Password reset link for this account.'},
    },
    'listing_submission': {
        'name': 'Listing is live', 'sender_setting': 'LISTING_FROM_EMAIL',
        'subject': 'Your ListAcross EU listing is now live',
        'text_body': (
            'Thank you for listing your business, {{business_name}}, on ListAcross EU.\n\n'
            'Your listing is now live, and you can log in at any time to update and improve your free business microsite.\n\n'
            'We recommend adding or reviewing your business categories, images, description, contact details, opening hours, services, and any other information that may be useful to potential customers.\n\n'
            'Keeping your listing complete and up to date helps customers understand your business and makes your ListAcross EU presence more useful.\n\n'
            'Kind regards,\nThe ListAcross EU Team'
        ),
        'variables': {'business_name': 'Submitted business name.'},
    },
    'listing_approval': {
        'name': 'Listing approval', 'sender_setting': 'LISTING_FROM_EMAIL',
        'subject': 'Your ListAcross EU claim was approved',
        'text_body': 'Your claim for {{business_name}} has been approved and is now publicly claimed on ListAcross EU.{{listing_link}}',
        'variables': {'business_name': 'Business name.', 'listing_url': 'Public listing URL; empty unless published.', 'listing_link': 'Two line breaks + View your listing: + URL; empty unless published.'},
    },
    'category_approval': {
        'name': 'Category approval / applied', 'sender_setting': 'LISTING_FROM_EMAIL',
        'subject': 'Your ListAcross EU category suggestion was approved',
        'text_body': 'Your category suggestion "{{category_name}}" has been approved on ListAcross EU.{{category_applied_text}}{{listing_link}}',
        'variables': {'category_name': 'Submitted category name.', 'category_applied_text': 'The existing applied-to-listing sentence, only when the category was applied.', 'listing_url': 'Public listing URL; empty unless published.', 'listing_link': 'Two line breaks + View your listing: + URL; empty unless published.'},
    },
    'category_suggestion_received': {
        'name': 'Category suggestion received / thank you', 'sender_setting': 'LISTING_FROM_EMAIL',
        'subject': 'Thank you for your category suggestion',
        'text_body': 'Thank you for suggesting {{category_name}} for ListAcross EU.\n\nWe\u2019ve received your suggestion and will review it.\n\nIf approved, the category may be added to your listing and made available to other businesses on ListAcross EU.\n\nThank you for helping us improve the directory.',
        'variables': {'first_name': 'Account first name; may be empty.', 'category_name': 'Submitted category name.', 'business_name': 'Business name; may be empty.'},
    },
}


def sample_context(key):
    values = {'first_name': 'Alex', 'business_name': 'Example Business',
              'verification_url': 'https://example.invalid/verify?token=sample-not-valid',
              'reset_url': 'https://example.invalid/reset-password?token=sample-not-valid',
              'listing_url': 'https://example.invalid/example-business',
              'listing_link': '\n\nView your listing: https://example.invalid/example-business',
              'category_name': 'Example Category',
              'category_applied_text': ' It has been applied to your listing.'}
    return {name: values[name] for name in DEFAULTS[key]['variables']}
