import os
import secrets
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ["DATABASE_URL"] = "sqlite://"

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.connection import Base
from app.database.models import Device, SystemMetric
from app.main import AgentMetrics, DeviceRegistration
import app.main as api
import app.provision_agent as provision
from app.security import hash_agent_token


class DeviceRegistrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool
        )
        cls.SessionLocal = sessionmaker(bind=cls.engine, expire_on_commit=False)
        Base.metadata.create_all(cls.engine)
        api.SessionLocal = cls.SessionLocal
        provision.SessionLocal = cls.SessionLocal

    @classmethod
    def tearDownClass(cls):
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()

    def setUp(self):
        with self.SessionLocal() as db:
            db.query(SystemMetric).delete()
            db.query(Device).delete()
            db.commit()

    def create_device(self, token):
        device = Device(
            device_id="test-device-id",
            hostname="LAB2-PC07",
            operating_system="Linux",
            device_group="Unassigned",
            agent_token_hash=hash_agent_token(token),
            status="OFFLINE"
        )
        with self.SessionLocal() as db:
            db.add(device)
            db.commit()
        return device

    def test_registration_and_metrics_require_the_device_token(self):
        token = secrets.token_urlsafe(32)
        self.create_device(token)

        with self.assertRaises(HTTPException) as missing_token:
            api.register_device(
                DeviceRegistration(
                    hostname="LAB2-PC07",
                    operating_system="Linux",
                    device_group="Computer lab 2"
                ),
                authorization=None
            )
        self.assertEqual(missing_token.exception.status_code, 401)

        registration = api.register_device(
            DeviceRegistration(
                hostname=" LAB2-PC07 ",
                operating_system=" Linux ",
                device_group=" Computer lab 2 "
            ),
            authorization=f"Bearer {token}"
        )
        self.assertEqual(registration["device_group"], "Computer lab 2")
        self.assertEqual(registration["status"], "ONLINE")
        self.assertIsNotNone(registration["registered_at"])
        self.assertIsNotNone(registration["last_seen"])

        result = api.receive_agent_metrics(
            AgentMetrics(
                hostname="LAB2-PC07",
                operating_system="Linux",
                cpu_usage=21.5,
                ram_usage=42,
                disk_usage=67
            ),
            authorization=f"Bearer {token}"
        )
        self.assertEqual(result["device_id"], "test-device-id")

        with self.SessionLocal() as db:
            record = db.query(SystemMetric).one()
            self.assertEqual(record.device_id, "test-device-id")

        listed_devices = api.get_devices()
        self.assertEqual(listed_devices["devices"][0]["device_group"], "Computer lab 2")
        self.assertEqual(listed_devices["devices"][0]["device_id"], "test-device-id")

    def test_metrics_reject_unregistered_tokens_and_invalid_identity(self):
        token = secrets.token_urlsafe(32)
        self.create_device(token)
        metrics = AgentMetrics(
            hostname="LAB2-PC07",
            operating_system="Linux",
            cpu_usage=21,
            ram_usage=42,
            disk_usage=67
        )

        with self.assertRaises(HTTPException) as invalid_token:
            api.receive_agent_metrics(metrics, authorization="Bearer invalid-token")
        self.assertEqual(invalid_token.exception.status_code, 401)

        api.register_device(
            DeviceRegistration(
                hostname="LAB2-PC07",
                operating_system="Linux",
                device_group="Computer lab 2"
            ),
            authorization=f"Bearer {token}"
        )
        with self.assertRaises(HTTPException) as invalid_identity:
            api.receive_agent_metrics(
                AgentMetrics(
                    hostname="OTHER-PC",
                    operating_system="Linux",
                    cpu_usage=21,
                    ram_usage=42,
                    disk_usage=67
                ),
                authorization=f"Bearer {token}"
            )
        self.assertEqual(invalid_identity.exception.status_code, 409)

    def test_offline_transition_occurs_at_two_minutes(self):
        now = datetime.now(timezone.utc)
        device = Device(
            device_id="test-device-id",
            hostname="LAB2-PC07",
            operating_system="Linux",
            device_group="Computer lab 2",
            status="ONLINE",
            last_seen=now - timedelta(seconds=119)
        )
        with self.SessionLocal() as db:
            db.add(device)
            db.commit()

        api.update_device_status(now=now)
        with self.SessionLocal() as db:
            current = db.query(Device).one()
            self.assertEqual(current.status, "ONLINE")
            current.last_seen = now - timedelta(seconds=120)
            db.commit()

        api.update_device_status(now=now)
        with self.SessionLocal() as db:
            self.assertEqual(db.query(Device).one().status, "OFFLINE")

    def test_registration_validates_metrics_and_provisions_secret_to_file(self):
        with self.assertRaises(ValidationError):
            AgentMetrics(
                hostname="LAB2-PC07",
                operating_system="Linux",
                cpu_usage=101,
                ram_usage=42,
                disk_usage=67
            )

        with tempfile.TemporaryDirectory() as directory:
            env_file = Path(directory) / "agent.env"
            device_id, saved_file = provision.provision_agent(
                hostname="ACC-LT-03",
                operating_system="Windows",
                device_group="Staff laptops",
                env_file=env_file,
                server_url="https://opslens.example.test"
            )
            token_line = next(
                line for line in saved_file.read_text().splitlines()
                if line.startswith("OPSLENS_AGENT_TOKEN=")
            )
            token = token_line.split("=", 1)[1].strip('"')

            with self.SessionLocal() as db:
                device = db.query(Device).filter(Device.device_id == device_id).one()
                self.assertEqual(device.device_group, "Staff laptops")
                self.assertEqual(device.agent_token_hash, hash_agent_token(token))
                self.assertEqual(device.status, "OFFLINE")

            if os.name == "posix":
                self.assertEqual(saved_file.stat().st_mode & 0o777, 0o600)

    def test_remote_agent_urls_require_https(self):
        with tempfile.TemporaryDirectory() as directory:
            env_file = Path(directory) / "agent.env"
            with self.assertRaisesRegex(ValueError, "must use HTTPS"):
                provision.provision_agent(
                    hostname="ACC-LT-03",
                    operating_system="Windows",
                    device_group="Staff laptops",
                    env_file=env_file,
                    server_url="http://opslens.example.test"
                )
            self.assertFalse(env_file.exists())


if __name__ == "__main__":
    unittest.main()
