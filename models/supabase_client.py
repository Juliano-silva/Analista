import os

from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SECRET_KEY = os.getenv("SUPABASE_SECRET_KEY")
SUPABASE_PUBLISHABLE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY")

if not SUPABASE_URL or not SUPABASE_SECRET_KEY:
    raise RuntimeError(
        "Configure SUPABASE_URL e SUPABASE_SECRET_KEY no arquivo .env."
    )

supabase = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)
auth_client = create_client(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY,
)

STORAGE_BUCKET = os.getenv("SUPABASE_STORAGE_BUCKET", "libraries")
