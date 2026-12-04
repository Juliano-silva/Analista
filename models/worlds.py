import uuid

from models.supabase_client import supabase


def _normalize(row):
    data = row.get("data")
    return data if isinstance(data, dict) else None


def list_all(owner_id):
    response = (
        supabase.table("worlds")
        .select("data")
        .eq("owner_id", owner_id)
        .order("created_at")
        .execute()
    )
    return [item for item in (_normalize(row) for row in response.data) if item]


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
    }
    response = (
        supabase.table("worlds")
        .update({"data": updated})
        .eq("id", world_id)
        .eq("owner_id", owner_id)
        .execute()
    )
    return updated if response.data else None


def delete(owner_id, world_id):
    response = (
        supabase.table("worlds")
        .delete()
        .eq("id", world_id)
        .eq("owner_id", owner_id)
        .execute()
    )
    return bool(response.data)
