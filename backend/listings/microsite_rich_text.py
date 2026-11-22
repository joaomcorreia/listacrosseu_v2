"""Small, attribute-free About formatting subset for the claimed MicroSite."""
from html import escape, unescape
from html.parser import HTMLParser
import re
from urllib.parse import urlsplit

ALLOWED = {'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'p', 'h2', 'h3', 'br', 'a'}
DROP_CONTENT = {'script', 'style', 'iframe', 'svg', 'object', 'template'}


def safe_about_href(value):
    """Only ordinary absolute web links survive rich About HTML."""
    value = str(value or '').strip()
    if not value or len(value) > 2048 or '\\' in value or any(char.isspace() or ord(char) < 32 or ord(char) == 127 for char in value):
        return ''
    try:
        parsed = urlsplit(value)
        return value if parsed.scheme.lower() in {'http', 'https'} and parsed.hostname and not parsed.username and not parsed.password else ''
    except ValueError:
        return ''


def safe_about_alignment(attrs):
    for declaration in reversed(dict(attrs).get('style', '').split(';')):
        property_name, separator, value = declaration.partition(':')
        if separator and property_name.strip().lower() == 'text-align' and value.strip().lower() in {'left', 'center', 'right'}:
            return value.strip().lower()
    return ''


class _AboutParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.output = []
        self.plain = []
        self.open_tags = []
        self.drop_depth = 0

    def handle_starttag(self, tag, attrs):
        if tag in DROP_CONTENT:
            self.drop_depth += 1
            return
        if self.drop_depth:
            return
        if tag in ALLOWED:
            if tag == 'a':
                href = safe_about_href(dict(attrs).get('href'))
                if not href:
                    return
                self.output.append(f'<a href="{escape(href, quote=True)}" rel="noopener noreferrer">')
            elif tag in {'p', 'h2', 'h3'}:
                # The About editor stores only these three alignment values.
                # Ignore every other pasted CSS declaration and HTML attribute.
                align = safe_about_alignment(attrs)
                self.output.append(f'<{tag} style="text-align: {align}">' if align else f'<{tag}>')
            else:
                self.output.append(f'<{tag}>')
            if tag == 'br':
                self.plain.append('\n')
            else:
                self.open_tags.append(tag)
                if tag in {'p', 'li', 'h2', 'h3'}:
                    self.plain.append('\n')

    def handle_endtag(self, tag):
        if tag in DROP_CONTENT:
            self.drop_depth = max(0, self.drop_depth - 1)
            return
        if self.drop_depth or tag not in self.open_tags:
            return
        while self.open_tags:
            closing = self.open_tags.pop()
            self.output.append(f'</{closing}>')
            if closing == tag:
                break

    def handle_data(self, data):
        if not self.drop_depth:
            self.output.append(escape(data))
            self.plain.append(data)


def sanitize_about_rich(value):
    parser = _AboutParser()
    parser.feed(str(value or '')[:20000])
    parser.close()
    while parser.open_tags:
        parser.output.append(f'</{parser.open_tags.pop()}>')
    plain = unescape(''.join(parser.plain)).strip()
    return ''.join(parser.output) if plain else '', plain


def comparable_text(value):
    return re.sub(r'\s+', ' ', str(value or '')).strip()


class _HeroTitleParser(HTMLParser):
    """Only a hex-coloured span may survive in a website Hero headline."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.output = []
        self.plain = []
        self.open_spans = []
        self.drop_depth = 0

    def handle_starttag(self, tag, attrs):
        if tag in DROP_CONTENT:
            self.drop_depth += 1
        elif not self.drop_depth and tag == 'span':
            style = dict(attrs).get('style', '')
            match = re.fullmatch(r'\s*color:\s*(#[0-9a-fA-F]{6})\s*;?\s*', style)
            color = match.group(1).lower() if match else ''
            self.open_spans.append(bool(color))
            if color:
                self.output.append(f'<span style="color: {color}">')

    def handle_endtag(self, tag):
        if tag in DROP_CONTENT:
            self.drop_depth = max(0, self.drop_depth - 1)
        elif tag == 'span' and self.open_spans and not self.drop_depth:
            if self.open_spans.pop():
                self.output.append('</span>')

    def handle_data(self, data):
        if not self.drop_depth:
            self.plain.append(data)
            self.output.append(escape(data))


def sanitize_hero_title(value):
    parser = _HeroTitleParser()
    parser.feed(str(value or '')[:10000])
    parser.close()
    while parser.open_spans:
        if parser.open_spans.pop():
            parser.output.append('</span>')
    plain = ''.join(parser.plain).strip()
    return ''.join(parser.output) if plain else '', plain
