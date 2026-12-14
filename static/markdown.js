function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = String(value ?? "");
  return span.innerHTML;
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const MARKDOWN_INLINE_TAGS = "b|strong|i|em|u|s|del|code|mark|small|sub|sup|br";
const MARKDOWN_BLOCK_TAGS = "p|h1|h2|h3|h4|h5|h6|ul|ol|li|blockquote|pre|hr|span|div|a";
const ALLOWED_HTML_TAGS = new RegExp(`^(?:${MARKDOWN_INLINE_TAGS}|${MARKDOWN_BLOCK_TAGS})$`, "i");
const BLOCK_TAG_PATTERN = /<(?:p|h[1-6]|ul|ol|li|blockquote|pre|hr|span|div)\b[^>]*>/i;
const HTML_TOKEN_PATTERN = /(<\/?[a-z][^>]*>)/gi;

function sanitizeHtmlTag(match) {
  const nameMatch = match.match(/^<\/?\s*([a-z0-9]+)/i);
  if (!nameMatch) return "";
  const tag = nameMatch[1].toLowerCase();
  if (!ALLOWED_HTML_TAGS.test(tag)) return "";
  if (/^<\//.test(match)) return `</${tag}>`;
  if (tag === "br" || tag === "hr") return `<${tag}>`;
  if (tag === "a") {
    const hrefMatch = match.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const href = hrefMatch ? (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? "") : "";
    if (/^https?:\/\//i.test(href)) {
      return `<a href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer">`;
    }
    return "<a>";
  }
  return `<${tag}>`;
}

function markdownText(source) {
  let text = escapeHtml(source);
  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  text = text.replace(/(^|[^_])_([^_\s][^_]*)_/g, "$1<em>$2</em>");
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)"]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return text;
}

function inlineMarkdown(source) {
  return String(source)
    .split(HTML_TOKEN_PATTERN)
    .map((part) => (/^<\/?[a-z][^>]*>$/i.test(part) ? sanitizeHtmlTag(part) : markdownText(part)))
    .join("");
}

function renderMarkdown(source) {
  const text = String(source || "");
  if (!text.trim()) return "";
  const lines = text.split(/\r?\n/);
  const out = [];
  let inList = false;
  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };
  for (const line of lines) {
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    if (heading) {
      closeList();
      const level = Math.min(5, heading[1].length + 2);
      out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
    } else if (bullet) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inlineMarkdown(bullet[1])}</li>`);
    } else if (!line.trim()) {
      closeList();
    } else if (BLOCK_TAG_PATTERN.test(line)) {
      closeList();
      out.push(inlineMarkdown(line));
    } else {
      closeList();
      out.push(`<p>${inlineMarkdown(line)}</p>`);
    }
  }
  closeList();
  return out.join("");
}
