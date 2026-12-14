import io
import ipaddress
import mimetypes
import socket
import urllib.parse
import urllib.request
import uuid

from models.supabase_client import STORAGE_BUCKET, supabase

storage = supabase.storage.from_(STORAGE_BUCKET)
MAX_IMAGE_BYTES = 20 * 1024 * 1024


def _safe_path(value):
    return "".join(
        char if char.isalnum() or char in "-_." else "_"
        for char in str(value).strip()
    )[:120]


def _owner_prefix(owner_id):
    return _safe_path(owner_id)


def list_libraries(owner_id):
    response = (
        supabase.table("libraries")
        .select("data")
        .eq("owner_id", owner_id)
        .order("created_at")
        .execute()
    )
    return [row["data"] for row in response.data if isinstance(row.get("data"), dict)]


def get_library(owner_id, library_id):
    response = (
        supabase.table("libraries")
        .select("data")
        .eq("id", library_id)
        .eq("owner_id", owner_id)
        .execute()
    )
    return response.data[0]["data"] if response.data else None


def create_library(owner_id, files):
    library_id = uuid.uuid4().hex
    prefix = f"{_owner_prefix(owner_id)}/{library_id}"
    stored_files = []
    for file in files:
        relative_path = getattr(file, "webkit_relative_path", None) or file.filename
        parts = [_safe_path(part) for part in str(relative_path).split("/") if part]
        if not parts:
            continue
        parts = parts[1:] if len(parts) > 1 else parts
        relative = "/".join(parts)
        path = f"{prefix}/{relative}"
        file.seek(0)
        content_type = mimetypes.guess_type(relative)[0] or "application/octet-stream"
        storage.upload(
            path,
            file.read(),
            {"upsert": "true", "content-type": content_type},
        )
        stored_files.append({"path": path, "relative": relative, "name": parts[-1]})

    if not stored_files:
        return None

    library = {"id": library_id, "files": stored_files}
    response = supabase.table("libraries").insert({
        "id": library_id,
        "owner_id": owner_id,
        "data": library,
    }).execute()
    return library if response.data else None


def read_file(owner_id, library_id, file_path):
    library = get_library(owner_id, library_id)
    if not library:
        return None, None
    match = next(
        (item for item in library.get("files", [])
         if item.get("relative") == file_path or item.get("path") == file_path),
        None,
    )
    if not match:
        return None, None
    try:
        content = storage.download(match["path"])
    except Exception:
        return None, None
    return match["name"], content


def delete_file(owner_id, library_id, file_path):
    library = get_library(owner_id, library_id)
    if not library:
        return None
    files = library.get("files") if isinstance(library.get("files"), list) else []
    match = next(
        (item for item in files
         if item.get("relative") == file_path or item.get("path") == file_path),
        None,
    )
    if not match:
        return None
    try:
        storage.remove([match["path"]])
    except Exception:
        pass
    remaining = [item for item in files if item is not match]
    if remaining:
        library["files"] = remaining
        supabase.table("libraries").update({"data": library}).eq("id", library_id).eq("owner_id", owner_id).execute()
    else:
        supabase.table("libraries").delete().eq("id", library_id).eq("owner_id", owner_id).execute()
    return library_id


class _DownloadedFile:
    def __init__(self, name, content):
        self.filename = name
        self.webkit_relative_path = name
        self._buffer = io.BytesIO(content)

    def seek(self, position):
        return self._buffer.seek(position)

    def read(self):
        return self._buffer.read()


def _ensure_public_host(hostname):
    try:
        addresses = {info[4][0] for info in socket.getaddrinfo(hostname, None)}
    except OSError as error:
        raise ValueError("Não foi possível acessar esse link.") from error
    for address in addresses:
        if not ipaddress.ip_address(address.split("%", 1)[0]).is_global:
            raise ValueError("Esse link não é permitido.")


def _download_image(url):
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Informe um link http(s) válido.")
    _ensure_public_host(parsed.hostname)
    request = urllib.request.Request(url, headers={"User-Agent": "MiniMundinhos/1.0"})
    with urllib.request.urlopen(request, timeout=20) as response:
        content_type = (response.headers.get_content_type() or "").lower()
        if not content_type.startswith("image/"):
            raise ValueError("O link não aponta para uma imagem.")
        content = response.read(MAX_IMAGE_BYTES + 1)
    if len(content) > MAX_IMAGE_BYTES:
        raise ValueError("A imagem passa do limite de 20 MB.")
    if not content:
        raise ValueError("A imagem está vazia.")
    name = _safe_path(urllib.parse.unquote(parsed.path.rsplit("/", 1)[-1])) or "imagem"
    stem = name.rsplit(".", 1)[0] if "." in name else name
    extension = mimetypes.guess_extension(content_type) or ""
    return f"{stem}{extension}", content


def create_from_url(owner_id, url):
    name, content = _download_image(url)
    return create_library(owner_id, [_DownloadedFile(name, content)])
