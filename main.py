import json
import os
import uuid
from pathlib import Path

from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

LIBRARY_ROOTS = {
    "neo": r"D:\Programação\Trabalho\Neo Projetos",
    "aom": r"D:\Programação\Trabalho\AOM Projetos",
    "pessoal": r"D:\Programação\Trabalho\Pessoal",
}
WORLDS_FILE = Path(__file__).with_name("worlds.json")


def list_folder(folder):
    if not os.path.isdir(folder):
        return []
    try:
        return sorted(
            os.listdir(folder),
            key=lambda name: (not os.path.isdir(os.path.join(folder, name)), name.lower()),
        )
    except OSError:
        return []


def list_worlds():
    if not WORLDS_FILE.exists():
        return []
    try:
        data = json.loads(WORLDS_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (json.JSONDecodeError, OSError):
        return []


def save_worlds(worlds):
    WORLDS_FILE.write_text(
        json.dumps(worlds, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

@app.route("/")
def Home():
    libraries = {
        name: list_folder(path)
        for name, path in LIBRARY_ROOTS.items()
    }
    return render_template("index.html", libraries=libraries)


@app.route("/api/worlds", methods=["GET"])
def get_worlds():
    return jsonify(list_worlds())


@app.route("/api/worlds", methods=["POST"])
def create_world():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    if not name:
        return jsonify({"error": "Informe o nome do mundo."}), 400

    worlds = list_worlds()
    world = {
        "id": uuid.uuid4().hex,
        "name": name,
        "icon": str(data.get("icon", "🌍")),
        "description": str(data.get("description", "")).strip(),
        "notes": data.get("notes", []) if isinstance(data.get("notes"), list) else [],
        "folders": data.get("folders", []) if isinstance(data.get("folders", []), list) else [],
        "nodes": data.get("nodes", []) if isinstance(data.get("nodes"), list) else [],
        "links": data.get("links", []) if isinstance(data.get("links"), list) else [],
    }
    worlds.append(world)
    save_worlds(worlds)
    return jsonify(world), 201


@app.route("/api/worlds/<world_id>", methods=["PUT"])
def update_world(world_id):
    data = request.get_json(silent=True) or {}
    worlds = list_worlds()
    for index, world in enumerate(worlds):
        if world.get("id") == world_id:
            worlds[index] = {
                **world,
                "name": str(data.get("name", world["name"])).strip() or world["name"],
                "icon": str(data.get("icon", world.get("icon", "🌍"))),
                "description": str(data.get("description", world.get("description", ""))).strip(),
                "notes": data.get("notes", world.get("notes", [])),
                "folders": data.get("folders", world.get("folders", [])),
                "nodes": data.get("nodes", world.get("nodes", [])),
                "links": data.get("links", world.get("links", [])),
            }
            save_worlds(worlds)
            return jsonify(worlds[index])
    return jsonify({"error": "Mundo não encontrado."}), 404


@app.route("/api/worlds/<world_id>", methods=["DELETE"])
def delete_world(world_id):
    worlds = list_worlds()
    kept = [world for world in worlds if world.get("id") != world_id]
    if len(kept) == len(worlds):
        return jsonify({"error": "Mundo não encontrado."}), 404
    save_worlds(kept)
    return jsonify({"ok": True})

if __name__ == "__main__":
    app.run(debug=True)