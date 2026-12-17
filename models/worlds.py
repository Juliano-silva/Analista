import secrets
import uuid
from datetime import datetime, timezone

from models.supabase_client import supabase

MAX_SHARE_HISTORY = 500
EDIT_HISTORY_THROTTLE_SECONDS = 60
MAX_WORLD_HISTORY = 40
HISTORY_THROTTLE_SECONDS = 300


def _normalize(row):
    data = row.get("data")
    return data if isinstance(data, dict) else None


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _history(world):
    history = world.get("history")
    return history if isinstance(history, list) else []


def _push_history(world, force=False):
    history = _history(world)
    now = datetime.now(timezone.utc)
    if not force and history:
        try:
            last = datetime.fromisoformat(history[-1].get("at"))
            if (now - last).total_seconds() < HISTORY_THROTTLE_SECONDS:
                return history
        except (TypeError, ValueError, AttributeError):
            pass
    snapshot = {key: value for key, value in world.items() if key != "history"}
    history.append({
        "id": uuid.uuid4().hex,
        "at": now.isoformat(timespec="seconds"),
        "data": snapshot,
    })
    return history[-MAX_WORLD_HISTORY:]


def list_all(owner_id, trashed=False):
    response = (
        supabase.table("worlds")
        .select("data")
        .eq("owner_id", owner_id)
        .order("created_at")
        .execute()
    )
    return [
        item
        for item in (_normalize(row) for row in response.data)
        if item and bool(item.get("trashed")) == trashed
    ]


def get(owner_id, world_id):
    response = (
        supabase.table("worlds")
        .select("data")
        .eq("id", world_id)
        .eq("owner_id", owner_id)
        .execute()
    )
    return _normalize(response.data[0]) if response.data else None


def create(owner_id, data):
    world = {
        "id": uuid.uuid4().hex,
        "owner_id": owner_id,
        "name": str(data.get("name", "")).strip(),
        "icon": str(data.get("icon", "🌍")),
        "description": str(data.get("description", "")).strip(),
        "notes": data.get("notes", []) if isinstance(data.get("notes"), list) else [],
        "folders": data.get("folders", []) if isinstance(data.get("folders", []), list) else [],
        "nodes": data.get("nodes", []) if isinstance(data.get("nodes"), list) else [],
        "links": data.get("links", []) if isinstance(data.get("links"), list) else [],
        "palette": data.get("palette", []) if isinstance(data.get("palette"), list) else [],
    }
    response = supabase.table("worlds").insert({
        "id": world["id"],
        "owner_id": owner_id,
        "data": world,
    }).execute()
    if not response.data:
        return None
    return world


def update(owner_id, world_id, data):
    world = get(owner_id, world_id)
    if not world:
        return None

    updated = {
        **world,
        "name": str(data.get("name", world["name"])).strip() or world["name"],
        "icon": str(data.get("icon", world.get("icon", "🌍"))),
        "description": str(data.get("description", world.get("description", ""))).strip(),
        "notes": data.get("notes", world.get("notes", [])),
        "folders": data.get("folders", world.get("folders", [])),
        "nodes": data.get("nodes", world.get("nodes", [])),
        "links": data.get("links", world.get("links", [])),
        "palette": data.get("palette", world.get("palette", [])),
    }
    updated["history"] = _push_history(world)
    response = (
        supabase.table("worlds")
        .update({"data": updated})
        .eq("id", world_id)
        .eq("owner_id", owner_id)
        .execute()
    )
    return updated if response.data else None


def delete(owner_id, world_id):
    world = get(owner_id, world_id)
    if not world:
        return False
    world["trashed"] = True
    world["trashed_at"] = _now()
    return _save(owner_id, world_id, world)


def restore(owner_id, world_id):
    world = get(owner_id, world_id)
    if not world:
        return None
    world.pop("trashed", None)
    world.pop("trashed_at", None)
    return world if _save(owner_id, world_id, world) else None


def purge(owner_id, world_id):
    response = (
        supabase.table("worlds")
        .delete()
        .eq("id", world_id)
        .eq("owner_id", owner_id)
        .execute()
    )
    return bool(response.data)


def list_history(owner_id, world_id):
    world = get(owner_id, world_id)
    if not world:
        return None
    entries = []
    for version in reversed(_history(world)):
        data = version.get("data") if isinstance(version.get("data"), dict) else {}
        entries.append({
            "id": version.get("id"),
            "at": version.get("at"),
            "name": data.get("name", ""),
            "nodes": len(data.get("nodes") or []),
            "links": len(data.get("links") or []),
        })
    return entries


def restore_history(owner_id, world_id, version_id):
    world = get(owner_id, world_id)
    if not world:
        return None
    version = next((item for item in _history(world) if item.get("id") == version_id), None)
    if not version or not isinstance(version.get("data"), dict):
        return None
    history = _push_history(world, force=True)
    restored = {**world}
    for key in ("name", "icon", "description", "notes", "folders", "nodes", "links", "palette"):
        if key in version["data"]:
            restored[key] = version["data"][key]
    restored["history"] = history
    return restored if _save(owner_id, world_id, restored) else None


def _save(owner_id, world_id, world):
    response = (
        supabase.table("worlds")
        .update({"data": world})
        .eq("id", world_id)
        .eq("owner_id", owner_id)
        .execute()
    )
    return bool(response.data)


def find_by_share_token(token):
    if not token:
        return None
    response = (
        supabase.table("worlds")
        .select("owner_id,data")
        .contains("data", {"share": {"token": token}})
        .execute()
    )
    for row in response.data or []:
        world = _normalize(row)
        share = world.get("share") if world else None
        if isinstance(share, dict) and share.get("token") == token and not world.get("trashed"):
            return {"owner_id": row.get("owner_id"), "world": world}
    return None


def share_summary(share):
    share = share if isinstance(share, dict) else {}
    visits = share.get("visits") if isinstance(share.get("visits"), list) else []
    people = len({visit.get("visitor") for visit in visits if visit.get("visitor")})
    return {
        "share": {
            "token": share.get("token"),
            "mode": share.get("mode", "view"),
            "created_at": share.get("created_at"),
        } if share.get("token") else None,
        "people": people,
        "visits": visits,
    }


def update_share(owner_id, world_id, mode=None, regenerate=False):
    world = get(owner_id, world_id)
    if not world:
        return None
    share = world.get("share") if isinstance(world.get("share"), dict) else {}
    if regenerate or not share.get("token"):
        share["token"] = secrets.token_urlsafe(9)
        share["created_at"] = _now()
        share["visits"] = share.get("visits") if isinstance(share.get("visits"), list) else []
    if mode in ("view", "edit"):
        share["mode"] = mode
    share.setdefault("mode", "view")
    world["share"] = share
    if not _save(owner_id, world_id, world):
        return None
    return share


def clear_share(owner_id, world_id):
    world = get(owner_id, world_id)
    if not world:
        return False
    world.pop("share", None)
    return _save(owner_id, world_id, world)


def record_share_visit(token, visitor, action="view"):
    found = find_by_share_token(token)
    if not found:
        return None
    world = found["world"]
    share = world.get("share") if isinstance(world.get("share"), dict) else {}
    visits = share.get("visits") if isinstance(share.get("visits"), list) else []
    if action == "edit":
        recent = next((visit for visit in reversed(visits) if visit.get("visitor") == visitor), None)
        if recent and recent.get("action") == "edit":
            try:
                last = datetime.fromisoformat(recent.get("at"))
                age = (datetime.now(timezone.utc) - last).total_seconds()
                if age < EDIT_HISTORY_THROTTLE_SECONDS:
                    return share
            except (TypeError, ValueError):
                pass
    visits.append({"at": _now(), "visitor": visitor, "action": action})
    share["visits"] = visits[-MAX_SHARE_HISTORY:]
    world["share"] = share
    _save(found["owner_id"], world.get("id"), world)
    return share
