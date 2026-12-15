import pytest
from sqlalchemy.orm import sessionmaker

from src.storage.database import Base, make_engine


@pytest.fixture()
def db():
    """A fresh in-memory database for every test."""
    engine = make_engine("sqlite://")
    Base.metadata.create_all(engine)
    with sessionmaker(bind=engine, expire_on_commit=False)() as session:
        yield session
