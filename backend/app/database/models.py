
from sqlalchemy import (
    Column, Integer, String, Float, DateTime,
    ForeignKey, Index
)
from datetime import datetime, timezone

from app.database.connection import Base


class Device(Base):
    __tablename__ = "devices"
    __table_args__ = (
        Index(
            "uq_devices_agent_token_hash",
            "agent_token_hash",
            unique=True
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    device_id = Column(
        String(100), unique=True, nullable=False, index=True
    )
    hostname = Column(String(255), nullable=False)
    operating_system = Column(String(100))
    device_group = Column(String(120), nullable=False, default="Unassigned")
    agent_token_hash = Column(String(64), nullable=True)
    status = Column(String(50), default="OFFLINE")
    registered_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc)
    )
    last_seen = Column(DateTime(timezone=True), nullable=True)


class SystemMetric(Base):
    __tablename__ = "system_metrics"

    id = Column(Integer, primary_key=True, index=True)
    device_id = Column(
        String(100),
        ForeignKey("devices.device_id"),
        nullable=True,
        index=True
    )
    hostname = Column(String(255), nullable=False)
    operating_system = Column(String(100))
    cpu_usage = Column(Float)
    ram_usage = Column(Float)
    disk_usage = Column(Float)
    recorded_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc)
    )
