import io
import mimetypes
import uuid
import zipfile

from models.supabase_client import STORAGE_BUCKET, supabase

storage = supabase.storage.from_(STORAGE_BUCKET)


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

    library = {"id": library_id, "files": stored_files, "links": []}
    response = supabase.table("libraries").insert({
        "id": library_id,
        "owner_id": owner_id,
        "data": library,
    }).execute()
    return library if response.data else None


def update_library(owner_id, library_id, data):
    library = get_library(owner_id, library_id)
    if not library:
        return None

    known_files = {
        item.get("relative") for item in library.get("files", []) if item.get("relative")
    }
    links = []
    raw_links = data.get("links", library.get("links", []))
    if not isinstance(raw_links, list):
        raw_links = library.get("links", [])
    for link in raw_links:
        if not isinstance(link, (list, tuple)) or len(link) != 2:
            continue
        a, b = link
        if a not in known_files or b not in known_files or a == b:
            continue
        if [b, a] in links or [a, b] in links:
            continue
        links.append([a, b])

    updated = {**library, "links": links}
    updated.pop("name", None)
    response = (
        supabase.table("libraries")
        .update({"data": updated})
        .eq("id", library_id)
        .eq("owner_id", owner_id)
        .execute()
    )
    return updated if response.data else None


def delete_library(owner_id, library_id):
    library = get_library(owner_id, library_id)
    if not library:
        return False
    paths = [item["path"] for item in library.get("files", []) if item.get("path")]
    if paths:
        storage.remove(paths)
    (
        supabase.table("libraries")
        .delete()
        .eq("id", library_id)
        .eq("owner_id", owner_id)
        .execute()
    )
    return True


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


IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".ico", ".avif", ".tif", ".tiff")


def _is_image(item):
    name = str(item.get("name") or item.get("relative") or item.get("path") or "")
    return name.lower().endswith(IMAGE_EXTENSIONS)


def export_archive(owner_id):
    libraries = list_libraries(owner_id)
    if not libraries:
        return None
    buffer = io.BytesIO()
    written = 0
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for library in libraries:
            for item in library.get("files", []):
                path = item.get("path")
                if not path or not _is_image(item):
                    continue
                try:
                    content = storage.download(path)
                except Exception:
                    continue
                name = item.get("relative") or item.get("name") or path.rsplit("/", 1)[-1]
                entry = name
                index = 1
                while entry in archive.namelist():
                    base, _, ext = name.rpartition(".")
                    entry = f"{base or name} ({index}){'.' + ext if base else ''}"
                    index += 1
                archive.writestr(entry, content)
                written += 1
    if not written:
        return None
    return buffer.getvalue()
