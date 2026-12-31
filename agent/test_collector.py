import contextlib
import io
import unittest
from unittest.mock import Mock, patch

from agent import collector


class AgentRegistrationTests(unittest.TestCase):
    def setUp(self):
        self.token = "agent-test-token-" + ("x" * 32)
        self.response = Mock()
        self.response.json.return_value = {"device_id": "test-device-id"}
        self.server_url = collector.SERVER_URL
        self.group = collector.DEVICE_GROUP

    def tearDown(self):
        collector.AGENT_TOKEN = None
        collector.DEVICE_GROUP = self.group
        collector.SERVER_URL = self.server_url

    def test_registration_sends_group_and_bearer_token(self):
        collector.AGENT_TOKEN = self.token
        collector.DEVICE_GROUP = "Computer lab 2"

        with patch.object(collector.requests, "post", return_value=self.response) as post:
            result = collector.register_agent()

        self.assertEqual(result["device_id"], "test-device-id")
        args, kwargs = post.call_args
        self.assertEqual(args[0], f"{collector.SERVER_URL}/api/devices/register")
        self.assertEqual(kwargs["headers"]["Authorization"], f"Bearer {self.token}")
        self.assertEqual(kwargs["json"]["device_group"], "Computer lab 2")

    def test_metrics_use_the_same_agent_token(self):
        collector.AGENT_TOKEN = self.token
        metrics = {
            "hostname": "LAB2-PC07",
            "operating_system": "Linux",
            "cpu_usage": 20,
            "ram_usage": 40,
            "disk_usage": 60
        }

        with (
            patch.object(collector.requests, "post", return_value=self.response) as post,
            contextlib.redirect_stdout(io.StringIO())
        ):
            collector.send_metrics(metrics)

        self.assertEqual(
            post.call_args.kwargs["headers"]["Authorization"],
            f"Bearer {self.token}"
        )

    def test_registration_fails_when_token_is_not_configured(self):
        collector.AGENT_TOKEN = None

        with self.assertRaisesRegex(RuntimeError, "OPSLENS_AGENT_TOKEN is required"):
            collector.register_agent()


if __name__ == "__main__":
    unittest.main()
