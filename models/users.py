import uuid

from werkzeug.security import check_password_hash, generate_password_hash

from models.supabase_client import supabase


def find_by_email(email):
    response = (
        supabase.table("users")
        .select("*")
        .eq("email", email)
        .limit(1)
        .execute()
    )
    return response.data[0] if response.data else None


def sign_up(email, password):
    if find_by_email(email):
        raise RuntimeError("Já existe uma conta com este e-mail.")
    user = {
        "id": uuid.uuid4().hex,
        "email": email,
        "password_hash": generate_password_hash(password),
    }
    response = supabase.table("users").insert(user).execute()
    if not response.data:
        raise RuntimeError("Não foi possível criar a conta.")
    return response.data[0]


def sign_in(email, password):
    user = find_by_email(email)
    if not user or not check_password_hash(user.get("password_hash") or "", password):
        raise RuntimeError("E-mail ou senha inválidos.")
    return user


def sign_out():
    return None


def get_user(user_id):
    if not user_id:
        return None
    response = (
        supabase.table("users")
        .select("*")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    return response.data[0] if response.data else None
