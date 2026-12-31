
import ipaddress
import platform
import socket
import os
import time
import sys
import requests
import psutil

from datetime import datetime, timezone
from dotenv import load_dotenv
from pathlib import Path
from urllib.parse import urlparse

load_dotenv(Path(__file__).with_name(".env"))


# OPSLENS SERVER ADDRESS
SERVER_URL = os.getenv(
    "OPSLENS_SERVER_URL",
    "http://127.0.0.1:8000"
).rstrip("/")
AGENT_TOKEN = os.getenv("OPSLENS_AGENT_TOKEN")
DEVICE_GROUP = os.getenv("OPSLENS_DEVICE_GROUP", "Unassigned")
parsed_server_url = urlparse(SERVER_URL)
server_host = parsed_server_url.hostname or ""
try:
    is_loopback = ipaddress.ip_address(server_host).is_loopback
except ValueError:
    is_loopback = server_host.lower() == "localhost"
if (
    parsed_server_url.scheme not in {"http", "https"}
    or not parsed_server_url.netloc
    or parsed_server_url.username is not None
    or parsed_server_url.password is not None
    or parsed_server_url.query
    or parsed_server_url.fragment
    or (parsed_server_url.scheme != "https" and not is_loopback)
):
    raise ValueError("OPSLENS_SERVER_URL must use HTTPS except for localhost development")


def register_agent():

    if not AGENT_TOKEN:
        raise RuntimeError(
            "OPSLENS_AGENT_TOKEN is required. Provision this device and configure its .env file."
        )

    response = requests.post(
        f"{SERVER_URL}/api/devices/register",
        json={
            "hostname": socket.gethostname(),
            "operating_system": platform.system(),
            "device_group": DEVICE_GROUP
        },
        headers={"Authorization": f"Bearer {AGENT_TOKEN}"},
        timeout=10
    )
    response.raise_for_status()
    return response.json()


def collect_system_metrics():

    cpu_usage = psutil.cpu_percent(interval=1)
    ram_usage = psutil.virtual_memory().percent
    disk_usage = psutil.disk_usage("/").percent

    return {
        "hostname": socket.gethostname(),
        "operating_system": platform.system(),
        "os_version": platform.version(),
        "processor": platform.processor(),
        "cpu_usage": cpu_usage,
        "ram_usage": ram_usage,
        "disk_usage": disk_usage,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }


def send_metrics(metrics):

    try:
        response = requests.post(
            f"{SERVER_URL}/api/agent/metrics",
            headers={"Authorization": f"Bearer {AGENT_TOKEN}"},
            json={
                "hostname": metrics["hostname"],
                "operating_system": metrics["operating_system"],
                "cpu_usage": metrics["cpu_usage"],
                "ram_usage": metrics["ram_usage"],
                "disk_usage": metrics["disk_usage"]
            },
            timeout=10
        )

        response.raise_for_status()

        print("Metrics sent successfully:")
        print(response.json())

    except requests.RequestException as error:
        print("Could not connect to OpsLens server:", error)


if __name__ == "__main__":

    try:
        registration = register_agent()
    except (requests.RequestException, RuntimeError) as error:
        print(f"Agent registration failed: {error}", file=sys.stderr)
        raise SystemExit(1) from error

    print("OPS LENS ENDPOINT AGENT STARTED")
    print("Registered device:", registration["device_id"])

    while True:

        metrics = collect_system_metrics()

        print("\nCollected metrics:")
        print(metrics)

        send_metrics(metrics)

        time.sleep(30)
