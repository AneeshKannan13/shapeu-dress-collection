from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core.config import get_settings

settings = get_settings()


def _normalize_db_url(raw_url: str) -> str:
    if raw_url.startswith("postgres://"):
        return "postgresql+psycopg://" + raw_url[len("postgres://") :]
    if raw_url.startswith("postgresql://") and "+psycopg" not in raw_url:
        return "postgresql+psycopg://" + raw_url[len("postgresql://") :]
    return raw_url


DATABASE_URL = _normalize_db_url(settings.DATABASE_URL)

connect_args = {}
if DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
    future=True,
)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def ensure_schema_extensions():
    """Safely adds newly introduced Virtual Try-On & Colour Studio columns to existing databases."""
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    is_pg = DATABASE_URL.startswith("postgresql")

    alter_map = {
        "products": [
            ("virtual_tryon_enabled", "BOOLEAN NOT NULL DEFAULT TRUE" if is_pg else "BOOLEAN NOT NULL DEFAULT 1"),
            ("tryon_approved", "BOOLEAN NOT NULL DEFAULT TRUE" if is_pg else "BOOLEAN NOT NULL DEFAULT 1"),
            ("fashn_category", "VARCHAR(32) NOT NULL DEFAULT 'auto'"),
            ("garment_photo_type", "VARCHAR(24) NOT NULL DEFAULT 'auto'"),
            ("vendor_id", "VARCHAR(36)"),
        ],
        "product_variants": [
            ("garment_image_url", "VARCHAR(600)"),
        ],
        "customer_colour_profiles": [
            ("confidence_level", "VARCHAR(32) DEFAULT 'medium'"),
            ("customer_overridden", "BOOLEAN NOT NULL DEFAULT FALSE" if is_pg else "BOOLEAN NOT NULL DEFAULT 0"),
            ("consent_saved", "BOOLEAN NOT NULL DEFAULT TRUE" if is_pg else "BOOLEAN NOT NULL DEFAULT 1"),
            ("lighting_note", "TEXT"),
        ],
    }

    with engine.begin() as conn:
        for table, cols in alter_map.items():
            if table not in existing_tables:
                continue
            present = {c["name"] for c in inspector.get_columns(table)}
            for col_name, col_ddl in cols:
                if col_name not in present:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_ddl}"))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
