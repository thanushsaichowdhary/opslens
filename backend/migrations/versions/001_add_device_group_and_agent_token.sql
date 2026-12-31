BEGIN;

ALTER TABLE devices
    ADD COLUMN IF NOT EXISTS device_group VARCHAR(120) NOT NULL DEFAULT 'Unassigned';

ALTER TABLE devices
    ADD COLUMN IF NOT EXISTS agent_token_hash VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS uq_devices_agent_token_hash
    ON devices (agent_token_hash);

COMMIT;
