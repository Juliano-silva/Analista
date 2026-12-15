import html.parser
import ssl
import urllib.parse
import urllib.request

from models.library import ensure_public_host

MAX_PAGES = 25
MAX_PAGE_BYTES = 2 * 1024 * 1024
TIMEOUT_SECONDS = 10
USER_AGENT = "Mozilla/5.0 (compatible; MiniMundinhosCrawler/1.0)"
HTML_TYPES = ("text/html", "application/xhtml+xml")


def _ssl_context():
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return None


class _PageParser(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title = ""
        self.hrefs = []
        self.base = None
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "title":
            self._in_title = True
        elif tag == "base" and self.base is None and attributes.get("href"):
            self.base = attributes["href"]
        elif tag == "a" and attributes.get("href"):
            self.hrefs.append(attributes["href"])

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title and len(self.title) < 200:
            self.title = (self.title + data).strip()


def normalize_url(url):
    value = str(url or "").strip()
    if not value:
        return None
    if "://" not in value:
        value = f"https://{value}"
    parsed = urllib.parse.urlsplit(value)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return None
    return urllib.parse.urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path or "/", parsed.query, "")
    )


def _fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS, context=_ssl_context()) as response:
        content_type = (response.headers.get_content_type() or "").lower()
        if content_type not in HTML_TYPES:
            raise ValueError("O link não aponta para uma página HTML.")
        charset = response.headers.get_content_charset() or "utf-8"
        raw = response.read(MAX_PAGE_BYTES)
        final_url = response.geturl() or url
    try:
        text = raw.decode(charset, errors="replace")
    except LookupError:
        text = raw.decode("utf-8", errors="replace")
    return final_url, text


def crawl(start_url, depth=1):
    start = normalize_url(start_url)
    if not start:
        raise ValueError("Informe um endereço http(s) válido.")
    host = urllib.parse.urlsplit(start).hostname
    ensure_public_host(host)

    pages = []
    seen = {start}
    queue = [(start, 0)]
    while queue and len(pages) < MAX_PAGES:
        url, level = queue.pop(0)
        try:
            final_url, markup = _fetch(url)
        except ValueError:
            if level == 0:
                raise
            continue
        except Exception as error:
            if level == 0:
                raise ValueError("Não foi possível acessar esse endereço.") from error
            continue

        parser = _PageParser()
        try:
            parser.feed(markup)
        except Exception:
            pass
        base = urllib.parse.urljoin(final_url, parser.base) if parser.base else final_url
        links = []
        for href in parser.hrefs:
            target = normalize_url(urllib.parse.urljoin(base, href))
            if not target or target in links:
                continue
            if urllib.parse.urlsplit(target).hostname != host:
                continue
            links.append(target)

        pages.append({
            "url": url,
            "title": parser.title or url,
            "level": level,
            "links": links,
        })
        if level < depth:
            for link in links:
                if link not in seen:
                    seen.add(link)
                    queue.append((link, level + 1))
    if not pages:
        raise ValueError("Nenhuma página encontrada nesse endereço.")
    return {"start": start, "pages": pages, "truncated": len(pages) >= MAX_PAGES}
