import uuid

from models import worlds as worlds_table
from models.supabase_client import supabase

COLUMNS = "id,name,quantity,user_id"


def _rows(user_id):
    response = (
        supabase.table("sections")
        .select(COLUMNS)
        .eq("user_id", user_id)
        .order("name")
        .execute()
    )
    return response.data or []


def list_all(user_id):
    return _rows(user_id)


def find_by_name(user_id, name):
    name = str(name or "").strip()
    if not name:
        return None
    return next((row for row in _rows(user_id) if row.get("name") == name), None)


def create(user_id, name):
    name = str(name or "").strip()
    if not name:
        return None
    existing = find_by_name(user_id, name)
    if existing:
        return existing
    row = {"id": uuid.uuid4().hex, "name": name, "quantity": 0, "user_id": user_id}
    response = supabase.table("sections").insert(row).execute()
    return response.data[0] if response.data else None


def rename(user_id, section_id, name):
    name = str(name or "").strip()
    if not name:
        return None
    target = find_by_name(user_id, name)
    if target and target.get("id") != section_id:
        delete(user_id, section_id)
        return target
    response = (
        supabase.table("sections")
        .update({"name": name})
        .eq("id", section_id)
        .eq("user_id", user_id)
        .execute()
    )
    return response.data[0] if response.data else None


def delete(user_id, section_id):
    response = (
        supabase.table("sections")
        .delete()
        .eq("id", section_id)
        .eq("user_id", user_id)
        .execute()
    )
    return bool(response.data)


def world_section_counts(worlds):
    counts = {}
    for world in worlds:
        nodes = world.get("nodes") if isinstance(world.get("nodes"), list) else []
        for node in nodes:
            if not isinstance(node, dict):
                continue
            items = node.get("items") if isinstance(node.get("items"), list) else []
            for item in items:
                if not isinstance(item, dict):
                    continue
                name = str(item.get("section") or "").strip()
                if name:
                    counts[name] = counts.get(name, 0) + 1
    return counts


def sync(user_id):
    counts = world_section_counts(worlds_table.list_all(user_id))
    rows = {row.get("name"): row for row in _rows(user_id)}
    for name, quantity in counts.items():
        row = rows.get(name)
        if not row:
            supabase.table("sections").insert({
                "id": uuid.uuid4().hex,
                "name": name,
                "quantity": quantity,
                "user_id": user_id,
            }).execute()
        elif int(row.get("quantity") or 0) != quantity:
            (
                supabase.table("sections")
                .update({"quantity": quantity})
                .eq("id", row["id"])
                .eq("user_id", user_id)
                .execute()
            )
    return _rows(user_id)
