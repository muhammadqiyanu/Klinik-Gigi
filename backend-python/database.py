import os
import pymysql
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
IS_LOCAL_DB = DB_HOST in ("127.0.0.1", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")
DB_NAME = os.getenv("DB_NAME", "klinik_gigi_qiyanu_db")


def build_ssl_args():
    """Menyusun konfigurasi SSL untuk TiDB Cloud (Linux Vercel memakai CA sistem/certifi)."""
    if IS_LOCAL_DB:
        return {}
    try:
        import certifi

        return {"ssl": {"ca": certifi.where()}}
    except Exception:
        for ca_path in (
            "/etc/ssl/certs/ca-certificates.crt",
            "/etc/pki/tls/certs/ca-bundle.crt",
        ):
            if os.path.exists(ca_path):
                return {"ssl": {"ca": ca_path}}
        return {"ssl": {}}


ssl_args = build_ssl_args()


def ensure_database_exists():
    """Membuat database otomatis hanya untuk MySQL lokal (TiDB Cloud memakai DB bawaan)."""
    if not IS_LOCAL_DB:
        return
    conn = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        charset="utf8mb4",
        **ssl_args,
    )
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                f"CREATE DATABASE IF NOT EXISTS `{DB_NAME}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
            )
        conn.commit()
    finally:
        conn.close()


ensure_database_exists()

DATABASE_URL = (
    f"mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}?charset=utf8mb4"
)

engine = create_engine(DATABASE_URL, pool_pre_ping=True, connect_args=ssl_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """Menyediakan sesi database SQLAlchemy untuk setiap request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()