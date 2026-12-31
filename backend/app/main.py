
from datetime import datetime, timezone
import asyncio
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, field_validator

from app.database.connection import SessionLocal
from app.database.models import SystemMetric, Device
from app.security import authenticate_agent
from app.services.monitor import get_system_metrics
from app.services.health import analyze_health


# REQUEST MODELS

class DeviceRegistration(BaseModel):
    hostname: str = Field(min_length=1, max_length=255)
    operating_system: str = Field(min_length=1, max_length=100)
    device_group: str = Field(default="Unassigned", min_length=1, max_length=120)

    @field_validator("hostname", "operating_system", "device_group")
    @classmethod
    def normalize_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value or any(ord(char) < 32 for char in value):
            raise ValueError("Value must contain printable characters")
        return value


class AgentMetrics(BaseModel):
    hostname: str = Field(min_length=1, max_length=255)
    operating_system: str = Field(min_length=1, max_length=100)
    cpu_usage: float = Field(ge=0, le=100)
    ram_usage: float = Field(ge=0, le=100)
    disk_usage: float = Field(ge=0, le=100)

    @field_validator("hostname", "operating_system")
    @classmethod
    def normalize_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value or any(ord(char) < 32 for char in value):
            raise ValueError("Value must contain printable characters")
        return value


OFFLINE_AFTER_SECONDS = 120


# FIND OR REGISTER A DEVICE

def get_or_register_device(hostname, operating_system):
    db = SessionLocal()

    try:
        device = (
            db.query(Device)
            .filter(Device.hostname == hostname)
            .first()
        )

        now = datetime.now(timezone.utc)

        if not device:
            device = Device(
                device_id=str(uuid.uuid4()),
                hostname=hostname,
                operating_system=operating_system,
                status="ONLINE",
                last_seen=now
            )
            db.add(device)
        else:
            device.status = "ONLINE"
            device.last_seen = now

        db.commit()
        db.refresh(device)

        return device.device_id

    finally:
        db.close()


# AUTOMATIC ONLINE / OFFLINE STATUS CHECKER

def update_device_status(now: datetime | None = None):
    db = SessionLocal()

    try:
        devices = db.query(Device).all()
        now = now or datetime.now(timezone.utc)

        for device in devices:

            if device.last_seen is None:
                device.status = "OFFLINE"
                continue

            last_seen = device.last_seen

            if last_seen.tzinfo is None:
                last_seen = last_seen.replace(
                    tzinfo=timezone.utc
                )

            elapsed = (now - last_seen).total_seconds()

            if elapsed >= OFFLINE_AFTER_SECONDS:
                device.status = "OFFLINE"
            else:
                device.status = "ONLINE"

        db.commit()

    finally:
        db.close()


# AUTOMATIC METRICS COLLECTION - EVERY 30 SECONDS

async def automatic_metrics_collector():

    while True:

        try:
            metrics = get_system_metrics()

            device_id = get_or_register_device(
                metrics["hostname"],
                metrics["operating_system"]
            )

            db = SessionLocal()

            try:
                record = SystemMetric(
                    device_id=device_id,
                    hostname=metrics["hostname"],
                    operating_system=metrics["operating_system"],
                    cpu_usage=metrics["cpu_usage"],
                    ram_usage=metrics["ram_usage"],
                    disk_usage=metrics["disk_usage"]
                )

                db.add(record)
                db.commit()

                print(
                    "Automatic metrics saved:",
                    metrics["hostname"],
                    device_id
                )

            finally:
                db.close()

        except Exception as error:
            print("Metrics collection error:", error)

        try:
            update_device_status()
        except Exception as error:
            print("Device status update error:", error)

        await asyncio.sleep(30)


# APPLICATION LIFECYCLE

@asynccontextmanager
async def lifespan(app: FastAPI):

    collector_task = asyncio.create_task(
        automatic_metrics_collector()
    )

    yield

    collector_task.cancel()

    try:
        await collector_task
    except asyncio.CancelledError:
        pass


app = FastAPI(
    title="OpsLens",
    description="Intelligent Endpoint Monitoring Platform",
    version="1.0.0",
    lifespan=lifespan
)


# HOME

@app.get("/")
def home():
    return {
        "message": "Welcome to OpsLens",
        "status": "Running"
    }


# REGISTER DEVICE

@app.post("/api/devices/register")
def register_device(
    device_data: DeviceRegistration,
    authorization: str | None = Header(default=None)
):

    db = SessionLocal()

    try:
        device = authenticate_agent(authorization, db)
        device.hostname = device_data.hostname
        device.operating_system = device_data.operating_system
        device.device_group = device_data.device_group
        device.status = "ONLINE"
        device.last_seen = datetime.now(timezone.utc)
        db.commit()
        db.refresh(device)

        return {
            "message": "Device registered successfully",
            "device_id": device.device_id,
            "hostname": device.hostname,
            "operating_system": device.operating_system,
            "device_group": device.device_group,
            "registered_at": device.registered_at,
            "last_seen": device.last_seen,
            "status": device.status
        }

    finally:
        db.close()


# LIST ALL DEVICES

@app.get("/api/devices")
def get_devices():

    db = SessionLocal()

    try:
        devices = db.query(Device).all()

        return {
            "count": len(devices),
            "devices": [
                {
                    "device_id": device.device_id,
                    "hostname": device.hostname,
                    "operating_system": device.operating_system,
                    "device_group": device.device_group,
                    "status": device.status,
                    "registered_at": device.registered_at,
                    "last_seen": device.last_seen
                }
                for device in devices
            ]
        }

    finally:
        db.close()


# LIVE SYSTEM METRICS

@app.get("/api/system/metrics")
def system_metrics():
    return get_system_metrics()


# SYSTEM HEALTH

@app.get("/api/system/health")
def system_health():
    return analyze_health(get_system_metrics())


# MANUAL METRICS RECORDING

@app.post("/api/system/metrics/record")
def save_system_metrics():

    metrics = get_system_metrics()

    device_id = get_or_register_device(
        metrics["hostname"],
        metrics["operating_system"]
    )

    db = SessionLocal()

    try:
        record = SystemMetric(
            device_id=device_id,
            hostname=metrics["hostname"],
            operating_system=metrics["operating_system"],
            cpu_usage=metrics["cpu_usage"],
            ram_usage=metrics["ram_usage"],
            disk_usage=metrics["disk_usage"]
        )

        db.add(record)
        db.commit()
        db.refresh(record)

        return {
            "message": "System metrics saved successfully",
            "record_id": record.id,
            "device_id": record.device_id,
            "hostname": record.hostname
        }

    finally:
        db.close()


# METRICS HISTORY

@app.get("/api/system/metrics/history")
def get_metrics_history():

    db = SessionLocal()

    try:
        records = (
            db.query(SystemMetric)
            .order_by(SystemMetric.recorded_at.desc())
            .limit(100)
            .all()
        )

        return {
            "count": len(records),
            "records": [
                {
                    "id": record.id,
                    "device_id": record.device_id,
                    "hostname": record.hostname,
                    "operating_system": record.operating_system,
                    "cpu_usage": record.cpu_usage,
                    "ram_usage": record.ram_usage,
                    "disk_usage": record.disk_usage,
                    "recorded_at": record.recorded_at
                }
                for record in records
            ]
        }

    finally:
        db.close()


# METRICS FOR A SPECIFIC DEVICE

@app.get("/api/devices/{device_id}/metrics")
def get_device_metrics(device_id: str):

    db = SessionLocal()

    try:
        device = (
            db.query(Device)
            .filter(Device.device_id == device_id)
            .first()
        )

        if not device:
            raise HTTPException(
                status_code=404,
                detail="Device not found"
            )

        records = (
            db.query(SystemMetric)
            .filter(SystemMetric.device_id == device_id)
            .order_by(SystemMetric.recorded_at.desc())
            .limit(100)
            .all()
        )

        return {
            "device": {
                "device_id": device.device_id,
                "hostname": device.hostname,
                "operating_system": device.operating_system,
                "device_group": device.device_group,
                "status": device.status
            },
            "count": len(records),
            "metrics": [
                {
                    "cpu_usage": record.cpu_usage,
                    "ram_usage": record.ram_usage,
                    "disk_usage": record.disk_usage,
                    "recorded_at": record.recorded_at
                }
                for record in records
            ]
        }

    finally:
        db.close()


# RECEIVE METRICS FROM ENDPOINT AGENTS

@app.post("/api/agent/metrics")
def receive_agent_metrics(
    metrics: AgentMetrics,
    authorization: str | None = Header(default=None)
):

    db = SessionLocal()

    try:
        device = authenticate_agent(authorization, db)
        if (
            device.hostname != metrics.hostname
            or device.operating_system != metrics.operating_system
        ):
            raise HTTPException(
                status_code=409,
                detail="Agent identity does not match its registration"
            )

        device.status = "ONLINE"
        device.last_seen = datetime.now(timezone.utc)
        record = SystemMetric(
            device_id=device.device_id,
            hostname=device.hostname,
            operating_system=device.operating_system,
            cpu_usage=metrics.cpu_usage,
            ram_usage=metrics.ram_usage,
            disk_usage=metrics.disk_usage
        )

        db.add(record)
        db.commit()
        db.refresh(record)

        return {
            "message": "Agent metrics received successfully",
            "device_id": device.device_id,
            "record_id": record.id,
            "hostname": record.hostname
        }

    finally:
        db.close()
