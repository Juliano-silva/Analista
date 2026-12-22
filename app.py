import csv
import functools
import io
import mimetypes
import os
import uuid

from flask import (
    Flask,
    Response,
    jsonify,
    render_template,
    request,
    session,
)
from markupsafe import escape

from models import crawler
from models import library as library_table
from models import sections as sections_table
from models import users as users_table
from models import worlds as worlds_table

app = Flask(__name__)
app.secret_key = __import__("os").getenv("FLASK_SECRET_KEY", "dev-secret-change-me")
app.config["MAX_CONTENT_LENGTH"] = 512 * 1024 * 1024

INLINE_MAX_BYTES = 50 * 1024 * 1024
TEXT_PREVIEW_MAX_CHARS = 100000
SPREADSHEET_EXTENSIONS = {".xlsx", ".xlsm", ".xls"}


def file_extension(name):
    return os.path.splitext(str(name or ""))[1].lower()


def public_world(world):
    if not isinstance(world, dict):
        return world
    return {key: value for key, value in world.items() if key != "history"}


def public_worlds(worlds):
    return [public_world(world) for world in worlds]


def file_response(name, content, inline=False):
    mime_type = mimetypes.guess_type(name)[0] or "application/octet-stream"
    headers = {}
    if inline:
        disposition = "inline" if mime_type.startswith(("image/", "audio/", "video/", "text/")) or mime_type == "application/pdf" else "attachment"
        headers["Content-Disposition"] = f'{disposition}; filename="{escape(name)}"'
    return Response(content, mimetype=mime_type, headers=headers)


def spreadsheet_html(name, content):
    try:
        import openpyxl
    except ImportError:
        return None
    try:
        workbook = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception:
        return None
    sheets = []
    for sheet in workbook.worksheets:
        rows = []
        for row in sheet.iter_rows(values_only=True):
            cells = "".join(f"<td>{escape('' if value is None else value)}</td>" for value in row)
            rows.append(f"<tr>{cells}</tr>")
            if len(rows) >= 500:
                rows.append('<tr><td colspan="99">[linhas restantes ocultas]</td></tr>')
                break
        sheets.append(
            f'<h2>{escape(sheet.title)}</h2>'
            f'<div class="sheet-scroll"><table>{"" .join(rows) or "<tr><td>Planilha vazia</td></tr>"}</table></div>'
        )
    workbook.close()
    return f"""<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>{escape(name)}</title>
<style>
body{{margin:0;padding:16px;font:13px/1.4 system-ui,sans-serif;background:#fff;color:#20262e}}
h2{{font-size:15px;margin:18px 0 8px}}
.sheet-scroll{{overflow:auto;border:1px solid #d8dee8;border-radius:8px}}
table{{border-collapse:collapse;width:100%}}
td,th{{border:1px solid #e2e7ef;padding:4px 8px;white-space:nowrap}}
tr:nth-child(even) td{{background:#f6f8fb}}
</style></head><body>{''.join(sheets)}</body></html>"""



def current_user_id():
    user_id = session.get("user_id")
    if not user_id:
        return None
    user = users_table.get_user(user_id)
    if not user:
        session.clear()
        return None
    return user["id"]


def login_required(view):
    @functools.wraps(view)
    def wrapped(*args, **kwargs):
        if not current_user_id():
            return jsonify({"error": "Faça login para continuar."}), 401
        return view(*args, **kwargs)

    return wrapped


def sync_sections(owner_id):
    try:
        sections_table.sync(owner_id)
    except Exception as error:
        app.logger.error("Erro ao sincronizar seções: %s", error)


@app.route("/")
def Home():
    user_id = current_user_id()
    if not user_id:
        return render_template("index.html", libraries={}, authenticated=False)
    return render_template(
        "index.html",
        libraries=library_table.list_libraries(user_id),
        authenticated=True,
        user_email=session.get("email", ""),
    )


@app.route("/api/auth/signup", methods=["POST"])
def signup():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    if not email or len(password) < 6:
        return jsonify({"error": "Informe e-mail e senha com pelo menos 6 caracteres."}), 400
    try:
        users_table.sign_up(email, password)
    except Exception as error:
        return jsonify({"error": str(error)}), 400
    return jsonify({"ok": True, "message": "Conta criada. Faça login para continuar."}), 201


@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    try:
        user = users_table.sign_in(email, password)
    except Exception as error:
        return jsonify({"error": str(error)}), 401
    session["user_id"] = user["id"]
    session["email"] = user["email"]
    return jsonify({"ok": True, "email": user["email"]})


@app.route("/api/auth/logout", methods=["POST"])
def logout():
    users_table.sign_out()
    session.clear()
    return jsonify({"ok": True})


@app.route("/api/auth/me")
def me():
    user_id = current_user_id()
    if not user_id:
        return jsonify({"authenticated": False})
    return jsonify({"authenticated": True, "email": session.get("email", "")})


@app.route("/favicon.ico")
def favicon():
    return "", 204


@app.route("/api/worlds", methods=["GET"])
@login_required
def get_worlds():
    try:
        return jsonify(public_worlds(worlds_table.list_all(current_user_id())))
    except RuntimeError as error:
        app.logger.error("%s", error)
        return jsonify({"error": "Não foi possível carregar os mundos."}), 500


@app.route("/api/worlds/trash", methods=["GET"])
@login_required
def get_trashed_worlds():
    try:
        return jsonify(public_worlds(worlds_table.list_all(current_user_id(), trashed=True)))
    except RuntimeError as error:
        app.logger.error("%s", error)
        return jsonify({"error": "Não foi possível carregar a lixeira."}), 500


@app.route("/api/worlds", methods=["POST"])
@login_required
def create_world():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    if not name:
        return jsonify({"error": "Informe o nome do mundo."}), 400
    world = worlds_table.create(current_user_id(), data)
    if not world:
        return jsonify({"error": "Não foi possível salvar o mundo."}), 500
    return jsonify(public_world(world)), 201


@app.route("/api/worlds/<world_id>", methods=["PUT"])
@login_required
def update_world(world_id):
    world = worlds_table.update(current_user_id(), world_id, request.get_json(silent=True) or {})
    if not world:
        return jsonify({"error": "Mundo não encontrado."}), 404
    sync_sections(current_user_id())
    return jsonify(public_world(world))


@app.route("/api/worlds/<world_id>", methods=["DELETE"])
@login_required
def delete_world(world_id):
    if not worlds_table.delete(current_user_id(), world_id):
        return jsonify({"error": "Mundo não encontrado."}), 404
    sync_sections(current_user_id())
    return jsonify({"ok": True})


@app.route("/api/worlds/<world_id>/restore", methods=["POST"])
@login_required
def restore_world(world_id):
    world = worlds_table.restore(current_user_id(), world_id)
    if not world:
        return jsonify({"error": "Mundo não encontrado na lixeira."}), 404
    sync_sections(current_user_id())
    return jsonify(public_world(world))


@app.route("/api/worlds/<world_id>/purge", methods=["DELETE"])
@login_required
def purge_world(world_id):
    if not worlds_table.purge(current_user_id(), world_id):
        return jsonify({"error": "Mundo não encontrado."}), 404
    sync_sections(current_user_id())
    return jsonify({"ok": True})


@app.route("/api/worlds/<world_id>/history", methods=["GET"])
@login_required
def get_world_history(world_id):
    history = worlds_table.list_history(current_user_id(), world_id)
    if history is None:
        return jsonify({"error": "Mundo não encontrado."}), 404
    return jsonify(history)


@app.route("/api/worlds/<world_id>/history/<version_id>/restore", methods=["POST"])
@login_required
def restore_world_history(world_id, version_id):
    world = worlds_table.restore_history(current_user_id(), world_id, version_id)
    if not world:
        return jsonify({"error": "Versão não encontrada."}), 404
    sync_sections(current_user_id())
    return jsonify(public_world(world))


@app.route("/api/sections", methods=["GET"])
@login_required
def get_sections():
    try:
        return jsonify(sections_table.list_all(current_user_id()))
    except Exception as error:
        app.logger.error("Erro ao carregar seções: %s", error)
        return jsonify({"error": "Não foi possível carregar as seções."}), 500


@app.route("/api/sections", methods=["POST"])
@login_required
def create_section():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    if not name:
        return jsonify({"error": "Informe o nome da seção."}), 400
    section = sections_table.create(current_user_id(), name)
    if not section:
        return jsonify({"error": "Não foi possível salvar a seção."}), 500
    return jsonify(section), 201


@app.route("/api/sections/<section_id>", methods=["PUT"])
@login_required
def update_section(section_id):
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    if not name:
        return jsonify({"error": "Informe o nome da seção."}), 400
    section = sections_table.rename(current_user_id(), section_id, name)
    if not section:
        return jsonify({"error": "Seção não encontrada."}), 404
    return jsonify(section)


@app.route("/api/sections/<section_id>", methods=["DELETE"])
@login_required
def delete_section(section_id):
    if not sections_table.delete(current_user_id(), section_id):
        return jsonify({"error": "Seção não encontrada."}), 404
    return jsonify({"ok": True})


@app.route("/api/crawl", methods=["POST"])
@login_required
def crawl_site():
    data = request.get_json(silent=True) or {}
    url = str(data.get("url", "")).strip()
    if not url:
        return jsonify({"error": "Informe o endereço do site."}), 400
    try:
        depth = max(0, min(2, int(data.get("depth", 1))))
    except (TypeError, ValueError):
        depth = 1
    try:
        return jsonify(crawler.crawl(url, depth=depth))
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except Exception as error:
        app.logger.error("Erro no web crawler: %s", error)
        return jsonify({"error": "Não foi possível mapear esse site."}), 502


@app.route("/api/worlds/<world_id>/share", methods=["GET"])
@login_required
def get_world_share(world_id):
    world = worlds_table.get(current_user_id(), world_id)
    if not world:
        return jsonify({"error": "Mundo não encontrado."}), 404
    return jsonify(worlds_table.share_summary(world.get("share")))


@app.route("/api/worlds/<world_id>/share", methods=["POST"])
@login_required
def update_world_share(world_id):
    data = request.get_json(silent=True) or {}
    mode = data.get("mode")
    if mode not in ("view", "edit"):
        return jsonify({"error": "Escolha se o link pode editar ou só visualizar."}), 400
    share = worlds_table.update_share(current_user_id(), world_id, mode=mode)
    if share is None:
        return jsonify({"error": "Mundo não encontrado."}), 404
    return jsonify(worlds_table.share_summary(share))


@app.route("/api/worlds/<world_id>/share", methods=["DELETE"])
@login_required
def delete_world_share(world_id):
    if not worlds_table.clear_share(current_user_id(), world_id):
        return jsonify({"error": "Mundo não encontrado."}), 404
    return jsonify({"ok": True})


def share_visitor_id():
    visitor = session.get("share_visitor")
    if not visitor:
        visitor = uuid.uuid4().hex
        session["share_visitor"] = visitor
    return visitor


@app.route("/s/<token>")
def shared_world_page(token):
    found = worlds_table.find_by_share_token(token)
    if not found:
        return render_template("share.html", token=token, missing=True), 404
    world = found["world"]
    if current_user_id() != found["owner_id"]:
        worlds_table.record_share_visit(token, share_visitor_id(), "view")
    share = world.get("share") if isinstance(world.get("share"), dict) else {}
    mode = share.get("mode", "view")
    return render_template("share.html", token=token, missing=False, world=world, mode=mode)


@app.route("/api/shared/<token>")
def shared_world_data(token):
    found = worlds_table.find_by_share_token(token)
    if not found:
        return jsonify({"error": "Link inválido ou desativado."}), 404
    world = found["world"]
    share = world.get("share") if isinstance(world.get("share"), dict) else {}
    return jsonify({
        "world": {
            "id": world.get("id"),
            "name": world.get("name", ""),
            "icon": world.get("icon", "🌍"),
            "description": world.get("description", ""),
            "nodes": world.get("nodes", []),
            "links": world.get("links", []),
        },
        "mode": share.get("mode", "view"),
        "editable": share.get("mode") == "edit",
    })


@app.route("/api/shared/<token>", methods=["PUT"])
def update_shared_world(token):
    found = worlds_table.find_by_share_token(token)
    if not found:
        return jsonify({"error": "Link inválido ou desativado."}), 404
    share = found["world"].get("share") if isinstance(found["world"].get("share"), dict) else {}
    if share.get("mode") != "edit":
        return jsonify({"error": "Este link é somente para visualização."}), 403
    data = request.get_json(silent=True) or {}
    payload = {}
    if isinstance(data.get("nodes"), list):
        payload["nodes"] = data["nodes"]
    if isinstance(data.get("links"), list):
        payload["links"] = data["links"]
    if not payload:
        return jsonify({"error": "Nada para salvar."}), 400
    updated = worlds_table.update(found["owner_id"], found["world"].get("id"), payload)
    if not updated:
        return jsonify({"error": "Mundo não encontrado."}), 404
    sync_sections(found["owner_id"])
    worlds_table.record_share_visit(token, share_visitor_id(), "edit")
    return jsonify({"ok": True})


@app.route("/s/<token>/files/<library_id>/<path:file_path>")
def shared_library_file(token, library_id, file_path):
    found = worlds_table.find_by_share_token(token)
    if not found:
        return jsonify({"error": "Link inválido ou desativado."}), 404
    nodes = found["world"].get("nodes") or []
    allowed = any(
        isinstance(node, dict)
        and node.get("libraryId") == library_id
        and node.get("name") == file_path
        for node in nodes
    )
    if not allowed:
        return jsonify({"error": "Arquivo não encontrado."}), 404
    name, content = library_table.read_file(found["owner_id"], library_id, file_path)
    if content is None:
        return jsonify({"error": "Arquivo não encontrado."}), 404
    return file_response(name or file_path, content, inline=True)


@app.route("/api/libraries", methods=["GET"])
@login_required
def get_libraries():
    return jsonify(library_table.list_libraries(current_user_id()))


@app.route("/api/libraries/upload", methods=["POST"])
@login_required
def upload_library():
    files = list(request.files.getlist("files"))
    if not files:
        return jsonify({"error": "Selecione ao menos um arquivo."}), 400

    relative_paths = request.form.getlist("relative_paths")
    for index, file in enumerate(files):
        file.webkit_relative_path = (
            relative_paths[index] if index < len(relative_paths) else file.filename
        )

    try:
        library = library_table.create_library(current_user_id(), files)
    except Exception as error:
        app.logger.error("Erro ao enviar biblioteca: %s", error)
        return jsonify({"error": "Não foi possível enviar os arquivos."}), 500
    if not library:
        return jsonify({"error": "Não foi possível salvar a biblioteca."}), 500
    return jsonify(library), 201


@app.route("/api/libraries/from-url", methods=["POST"])
@login_required
def import_library_url():
    data = request.get_json(silent=True) or {}
    url = str(data.get("url", "")).strip()
    if not url:
        return jsonify({"error": "Informe o link da imagem."}), 400
    try:
        library = library_table.create_from_url(current_user_id(), url)
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except Exception as error:
        app.logger.error("Erro ao importar imagem: %s", error)
        return jsonify({"error": "Não foi possível importar a imagem."}), 500
    if not library:
        return jsonify({"error": "Não foi possível salvar a imagem."}), 500
    return jsonify(library), 201


@app.route("/api/libraries/<library_id>/files/<path:file_path>")
@login_required
def read_library_file(library_id, file_path):
    name, content = library_table.read_file(current_user_id(), library_id, file_path)
    if content is None:
        return jsonify({"error": "Arquivo não encontrado."}), 404
    return file_response(name or file_path, content, inline=True)


@app.route("/api/libraries/<library_id>/files/<path:file_path>", methods=["DELETE"])
@login_required
def delete_library_file(library_id, file_path):
    if library_table.delete_file(current_user_id(), library_id, file_path) is None:
        return jsonify({"error": "Arquivo não encontrado."}), 404
    return jsonify({"ok": True})


@app.route("/api/libraries/<library_id>/view/<path:file_path>")
@login_required
def view_library_file(library_id, file_path):
    name, content = library_table.read_file(current_user_id(), library_id, file_path)
    if content is None:
        return jsonify({"error": "Arquivo não encontrado."}), 404
    extension = file_extension(name or file_path)
    if extension in SPREADSHEET_EXTENSIONS:
        page = spreadsheet_html(name or file_path, content)
        if page is None:
            return jsonify({"error": "Não foi possível ler a planilha."}), 415
        return Response(page, mimetype="text/html")
    if extension == ".csv":
        text = content.decode("utf-8", errors="replace")
        rows = "".join(
            f"<tr>{''.join(f'<td>{escape(cell)}</td>' for cell in row)}</tr>"
            for row in csv.reader(io.StringIO(text))
        )
        return Response(
            f'<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">'
            f'<style>body{{font:13px system-ui;padding:16px}}td,th{{border:1px solid #e2e7ef;padding:4px 8px}}</style>'
            f'</head><body><table>{rows}</table></body></html>',
            mimetype="text/html",
        )
    if extension in {".txt", ".md", ".json", ".log", ".xml", ".yaml", ".yml", ".ini", ".py", ".js", ".html", ".css"}:
        text = content.decode("utf-8", errors="replace")
        if len(text) > TEXT_PREVIEW_MAX_CHARS:
            text = f"{text[:TEXT_PREVIEW_MAX_CHARS]}\n\n[arquivo truncado]"
        return Response(text, mimetype="text/plain; charset=utf-8")
    return file_response(name or file_path, content, inline=True)


if __name__ == "__main__":
    app.run(debug=True)
