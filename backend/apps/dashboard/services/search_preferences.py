"""Build the n8n keywords object from saved user_info preference tags."""
import json

PREFERENCE_LABELS = {
    'work_style': 'Work Style',
    'blocked_industries': 'Blocked Industries',
    'blocked_companies': 'Blocked Companies',
    'blocked_titles': 'Blocked Titles',
    'blocked_details': 'Blocked Details',
}


def preference_keywords(profile):
    keywords = {}
    for field, label in PREFERENCE_LABELS.items():
        value = profile.get(field)
        # Older rows store JSON arrays as text; work_style also permits plain text.
        if isinstance(value, str):
            value = value.strip()
            try:
                value = json.loads(value)
            except (ValueError, TypeError):
                pass
        if isinstance(value, str):
            value = [value]
        if not isinstance(value, list):
            continue
        tags = list(dict.fromkeys(tag.strip() for tag in value if isinstance(tag, str) and tag.strip()))
        if tags:
            keywords[label] = tags
    return keywords
