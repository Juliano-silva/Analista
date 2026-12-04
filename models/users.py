from models.supabase_client import auth_client, supabase


def sign_up(email, password):
    response = supabase.auth.admin.create_user({
        "email": email,
        "password": password,
        "email_confirm": True,
    })
    if response.user is None:
        raise RuntimeError("Não foi possível criar a conta.")
    return response.user


def sign_in(email, password):
    response = auth_client.auth.sign_in_with_password({
        "email": email,
        "password": password,
    })
    if response.session is None or response.user is None:
        raise RuntimeError("E-mail ou senha inválidos.")
    return response.user, response.session.access_token, response.session.refresh_token


def sign_out(access_token, refresh_token):
    try:
        auth_client.auth.set_session(access_token, refresh_token)
        auth_client.auth.sign_out()
    except Exception:
        pass


def get_user(access_token):
    if not access_token:
        return None
    try:
        response = auth_client.auth.get_user(access_token)
    except Exception:
        return None
    return response.user if response else None
