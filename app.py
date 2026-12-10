import functools
import mimetypes

from flask import (
    Flask,
    Response,
    jsonify,
    render_template,
    request,
    session,
)

from models import library as library_table
from models import users as users_table
from models import worlds as worlds_table

app = Flask(__name__)
app.secret_key = __import__("os").getenv("FLASK_SECRET_KEY", "dev-secret-change-me")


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
        return jsonify(worlds_table.list_all(current_user_id()))
    except RuntimeError as error:
        app.logger.error("%s", error)
        return jsonify({"error": "Não foi possível carregar os mundos."}), 500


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
    return jsonify(world), 201


@app.route("/api/worlds/<world_id>", methods=["PUT"])
@login_required
def update_world(world_id):
    world = worlds_table.update(current_user_id(), world_id, request.get_json(silent=True) or {})
    if not world:
        return jsonify({"error": "Mundo não encontrado."}), 404
    return jsonify(world)


@app.route("/api/worlds/<world_id>", methods=["DELETE"])
@login_required
def delete_world(world_id):
    if not worlds_table.delete(current_user_id(), world_id):
        return jsonify({"error": "Mundo não encontrado."}), 404
    return jsonify({"ok": True})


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


@app.route("/api/libraries/<library_id>", methods=["PUT"])
@login_required
def update_library(library_id):
    library = library_table.update_library(
        current_user_id(), library_id, request.get_json(silent=True) or {}
    )
    if not library:
        return jsonify({"error": "Biblioteca não encontrada."}), 404
    return jsonify(library)


@app.route("/api/libraries/<library_id>", methods=["DELETE"])
@login_required
def delete_library(library_id):
    if not library_table.delete_library(current_user_id(), library_id):
        return jsonify({"error": "Biblioteca não encontrada."}), 404
    return jsonify({"ok": True})


@app.route("/api/libraries/export")
@login_required
def export_libraries():
    archive = library_table.export_archive(current_user_id())
    if not archive:
        return jsonify({"error": "Nenhuma imagem para exportar."}), 404
    return Response(
        archive,
        mimetype="application/zip",
        headers={"Content-Disposition": "attachment; filename=imagens.zip"},
    )


@app.route("/api/libraries/<library_id>/files/<path:file_path>")
@login_required
def read_library_file(library_id, file_path):
    name, content = library_table.read_file(current_user_id(), library_id, file_path)
    if content is None:
        return jsonify({"error": "Arquivo não encontrado."}), 404
    mime_type = mimetypes.guess_type(name or file_path)[0] or "application/octet-stream"
    return Response(content, mimetype=mime_type)


if __name__ == "__main__":
    app.run(debug=True)
