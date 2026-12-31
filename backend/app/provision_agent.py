import argparse
import ipaddress
import json
import os
import secrets
import sys
import uuid
from pathlib import Path
from urllib.parse import urlparse

from sqlalchemy.exc import SQLAlchemyError

from app.database.connection import SessionLocal
from app.database.models import Device
from app.security import hash_agent_token


def _validate_value(value: str, label: str, max_length: int) -> str:
    value = value.strip()
    if not value or len(value) > max_length or any(ord(char) < 32 for char in value):
        raise ValueError(f"{label} must be 1-{max_length} printable characters")
    return value


def provision_agent(
    hostname: str,
    operating_system: str,
    device_group: str,
    env_file: Path,
    server_url: str
) -> tuple[str, Path]:
    hostname = _validate_value(hostname, "Hostname", 255)
    operating_system = _validate_value(operating_system, "Operating system", 100)
    device_group = _validate_value(device_group, "Device group", 120)
    server_url = _validate_value(server_url, "Server URL", 2048).rstrip("/")
    parsed_url = urlparse(server_url)
    server_host = parsed_url.hostname or ""
    try:
        is_loopback = ipaddress.ip_address(server_host).is_loopback
    except ValueError:
        is_loopback = server_host.lower() == "localhost"
    if (
        parsed_url.scheme not in {"http", "https"}
        or not parsed_url.netloc
        or parsed_url.username is not None
        or parsed_url.password is not None
        or parsed_url.query
        or parsed_url.fragment
        or (parsed_url.scheme != "https" and not is_loopback)
    ):
        raise ValueError("Server URL must use HTTPS except for localhost development")

    env_file = env_file.expanduser().resolve()
    env_file.parent.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(32)
    env_contents = (
        f"OPSLENS_SERVER_URL={json.dumps(server_url)}\n"
        f"OPSLENS_DEVICE_GROUP={json.dumps(device_group)}\n"
        f"OPSLENS_AGENT_TOKEN={json.dumps(token)}\n"
    )
    env_created = False

    try:
        descriptor = os.open(
            env_file,
            os.O_CREAT | os.O_EXCL | os.O_WRONLY,
            0o600
        )
        env_created = True
        with os.fdopen(descriptor, "w", encoding="utf-8") as output:
            output.write(env_contents)
            output.flush()
            if hasattr(os, "fchmod"):
                os.fchmod(output.fileno(), 0o600)

        with SessionLocal() as db:
            device = (
                db.query(Device)
                .filter(Device.hostname == hostname)
                .first()
            )
            if device is None:
                device = Device(
                    device_id=str(uuid.uuid4()),
                    hostname=hostname,
                    operating_system=operating_system,
                    device_group=device_group,
                    agent_token_hash=hash_agent_token(token),
                    status="OFFLINE"
                )
                db.add(device)
            else:
                device.operating_system = operating_system
                device.device_group = device_group
                device.agent_token_hash = hash_agent_token(token)
                device.status = "OFFLINE"

            db.commit()
            return device.device_id, env_file
    except Exception:
        if env_created:
            env_file.unlink(missing_ok=True)
        raise


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Provision one OpsLens agent without printing its token."
    )
    parser.add_argument("--hostname", required=True)
    parser.add_argument("--operating-system", required=True)
    parser.add_argument("--group", required=True)
    parser.add_argument("--env-file", type=Path, required=True)
    parser.add_argument(
        "--server-url",
        default=os.getenv("OPSLENS_SERVER_URL", "http://127.0.0.1:8000")
    )
    arguments = parser.parse_args()

    try:
        device_id, env_file = provision_agent(
            arguments.hostname,
            arguments.operating_system,
            arguments.group,
            arguments.env_file,
            arguments.server_url
        )
    except (OSError, SQLAlchemyError, ValueError) as error:
        print(
            f"Agent provisioning failed ({type(error).__name__}). "
            "Check the database, arguments, and output path.",
            file=sys.stderr
        )
        raise SystemExit(1) from None

    print(f"Provisioned device {device_id}. Agent configuration saved to {env_file}.")


if __name__ == "__main__":
    main()
