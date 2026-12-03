import ipaddress
import os
import uuid
from pathlib import Path

from flask import Flask, jsonify, render_template, request
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

app = Flask(__name__)

LIBRARY_ROOT = Path(
    os.getenv("LIBRARY_ROOT") or Path(app.instance_path) / "libraries"
).expanduser().resolve()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SECRET_KEY = os.getenv("SUPABASE_SECRET_KEY")

if not SUPABASE_URL or not SUPABASE_SECRET_KEY:
    raise RuntimeError(
        "Configure SUPABASE_URL and SUPABASE_SECRET_KEY no arquivo .env."
    )

supabase = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)


def list_folder(folder):
    return sorted(
        os.listdir(folder),
        key=lambda name: (
            not os.path.isdir(os.path.join(folder, name)),
            name.lower(),
        ),
    )


def is_local_development_request():
    if not app.debug or os.getenv("RENDER"):
        return False
    try:
        return ipaddress.ip_address(request.remote_addr).is_loopback
    except (TypeError, ValueError):
        return False


def list_worlds():
    try:
        response = supabase.table("worlds").select("data").order("created_at").execute()
        return [row["data"] for row in response.data if isinstance(row.get("data"), dict)]
    except Exception as error:
        raise RuntimeError(f"Erro ao listar mundos: {error}") from error

@app.route("/")
def Home():
    return render_template("index.html", libraries={})


@app.route("/api/libraries", methods=["POST"])
def get_libraries():
    payload = request.get_json(silent=True)
    folders = payload.get("folders") if isinstance(payload, dict) else None
    if not isinstance(folders, list):
        return jsonify({"error": "A lista de pastas é inválida."}), 400
    if len(folders) > 100:
        return jsonify({"error": "Adicione no máximo 100 pastas."}), 400

    try:
        library_root = LIBRARY_ROOT.resolve()
        library_root.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        app.logger.error("Erro ao preparar LIBRARY_ROOT: %s", error)
        return jsonify({"error": "Não foi possível acessar a raiz das bibliotecas."}), 500

    libraries = {}
    seen_names = set()
    for folder in folders:
        if not isinstance(folder, dict):
            return jsonify({"error": "Cada pasta deve conter nome e caminho."}), 400

        name = folder.get("name")
        relative_path = folder.get("path")
        if not isinstance(name, str) or not isinstance(relative_path, str):
            return jsonify({"error": "Cada pasta deve conter nome e caminho."}), 400

        name = name.strip()
        relative_path = relative_path.strip()
        if not name or not relative_path or len(name) > 100 or len(relative_path) > 1024:
            return jsonify({"error": "Informe um nome e um caminho válidos para cada pasta."}), 400
        if name.casefold() in seen_names:
            return jsonify({"error": f"O nome “{name}” está duplicado."}), 400
        seen_names.add(name.casefold())

        path = Path(relative_path).expanduser()
        try:
            candidate_path = path if path.is_absolute() else library_root / path
            folder_path = candidate_path.resolve(strict=True)
            common_path = os.path.commonpath((str(library_root), str(folder_path)))
        except (OSError, RuntimeError, ValueError):
            return jsonify({"error": f"O caminho da pasta “{name}” não existe ou é inválido."}), 400

        is_local_absolute_path = path.is_absolute() and is_local_development_request()
        if (
            os.path.normcase(common_path) != os.path.normcase(str(library_root))
            and not is_local_absolute_path
        ):
            return jsonify({"error": "O caminho precisa estar dentro de LIBRARY_ROOT."}), 400
        if not folder_path.is_dir():
            return jsonify({"error": f"O caminho de “{name}” não é uma pasta."}), 400

        try:
            libraries[name] = list_folder(folder_path)
        except OSError as error:
            app.logger.error("Erro ao listar a pasta %s: %s", name, error)
            return jsonify({"error": f"Não foi possível listar a pasta “{name}”."}), 500

    return jsonify({"libraries": libraries})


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