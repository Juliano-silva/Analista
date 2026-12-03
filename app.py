import os
import uuid

from flask import Flask, jsonify, render_template, request
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

app = Flask(__name__)

LIBRARY_ROOTS = {
    "neo": r"D:\Programação\Trabalho\Neo Projetos",
    "aom": r"D:\Programação\Trabalho\AOM Projetos",
    "pessoal": r"D:\Programação\Trabalho\Pessoal",
    "My Projetos": r"D:\Programação\My Projetos"
}

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SECRET_KEY = os.getenv("SUPABASE_SECRET_KEY")

if not SUPABASE_URL or not SUPABASE_SECRET_KEY:
    raise RuntimeError(
        "Configure SUPABASE_URL and SUPABASE_SECRET_KEY no arquivo .env."
    )

supabase = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)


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
    try:
        response = supabase.table("worlds").select("data").order("created_at").execute()
        return [row["data"] for row in response.data if isinstance(row.get("data"), dict)]
    except Exception as error:
        raise RuntimeError(f"Erro ao listar mundos: {error}") from error

@app.route("/")
def Home():
    libraries = {
        name: list_folder(path)
        for name, path in LIBRARY_ROOTS.items()
    }
    return render_template("index.html", libraries=libraries)


@app.route("/api/worlds", methods=["GET"])
def get_worlds():
    try:
        return jsonify(list_worlds())
    except RuntimeError as error:
        app.logger.error("%s", error)
        return jsonify({"error": "Não foi possível carregar os mundos."}), 500


@app.route("/api/worlds", methods=["POST"])
def create_world():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    if not name:
        return jsonify({"error": "Informe o nome do mundo."}), 400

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
    try:
        response = supabase.table("worlds").insert({
            "id": world["id"],
            "data": world,
        }).execute()
        if not response.data:
            return jsonify({"error": "Não foi possível salvar o mundo."}), 500
        return jsonify(world), 201
    except Exception as error:
        app.logger.error("Erro ao criar mundo no Supabase: %s", error)
        return jsonify({"error": "Não foi possível salvar o mundo."}), 500


@app.route("/api/worlds/<world_id>", methods=["PUT"])
def update_world(world_id):
    data = request.get_json(silent=True) or {}
    try:
        response = supabase.table("worlds").select("data").eq("id", world_id).execute()
        if not response.data:
            return jsonify({"error": "Mundo não encontrado."}), 404

        world = response.data[0]["data"]
        updated_world = {
            **world,
            "name": str(data.get("name", world["name"])).strip() or world["name"],
            "icon": str(data.get("icon", world.get("icon", "🌍"))),
            "description": str(data.get("description", world.get("description", ""))).strip(),
            "notes": data.get("notes", world.get("notes", [])),
            "folders": data.get("folders", world.get("folders", [])),
            "nodes": data.get("nodes", world.get("nodes", [])),
            "links": data.get("links", world.get("links", [])),
        }
        update_response = supabase.table("worlds").update({
            "data": updated_world,
        }).eq("id", world_id).execute()
        if not update_response.data:
            return jsonify({"error": "Mundo não encontrado."}), 404
        return jsonify(updated_world)
    except Exception as error:
        app.logger.error("Erro ao atualizar mundo no Supabase: %s", error)
        return jsonify({"error": "Não foi possível atualizar o mundo."}), 500


@app.route("/api/worlds/<world_id>", methods=["DELETE"])
def delete_world(world_id):
    try:
        response = supabase.table("worlds").delete().eq("id", world_id).execute()
        if not response.data:
            return jsonify({"error": "Mundo não encontrado."}), 404
        return jsonify({"ok": True})
    except Exception as error:
        app.logger.error("Erro ao excluir mundo no Supabase: %s", error)
        return jsonify({"error": "Não foi possível excluir o mundo."}), 500

if __name__ == "__main__":
    app.run(debug=True)