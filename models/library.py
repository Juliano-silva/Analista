import uuid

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


def create_library(owner_id, name, files):
    name = str(name).strip()[:100]
    if not name:
        return None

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
        storage.upload(path, file.read(), {"upsert": True})
        stored_files.append({"path": path, "relative": relative, "name": parts[-1]})

    library = {"id": library_id, "name": name, "files": stored_files, "links": []}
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

    name = str(data.get("name", library.get("name", ""))).strip()[:100] or library.get("name", "")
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

    updated = {**library, "name": name, "links": links}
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
    file_path = match["path"]
    if not match:
        return None, None
    try:
        content = storage.download(file_path)
    except Exception:
        return None, None
    return match["name"], content
