# Generated public entrypoint. All runtime behavior is in the canonical launcher.
.DEFAULT_GOAL := help
.PHONY: help docker-init docker-bootstrap docker-up docker-status docker-preview docker-stop

export CFG_STATE_DIR CFG_PROJECT CFG_BASE_PORT CFG_MACHINE CFG_ENV_FILE

help:
	@printf '%s\n' 'Django CFG development runtime (Linux Docker Engine)' \
	  'docker-init       Set CFG_STATE_DIR, CFG_PROJECT, CFG_BASE_PORT, CFG_MACHINE' \
	  'docker-bootstrap  Install dependencies once (set CFG_ENV_FILE)' \
	  'docker-up         Migrate and start locally (set CFG_ENV_FILE)' \
	  'docker-status     Show container states (set CFG_ENV_FILE)' \
	  'docker-preview    Show loopback URLs (set CFG_ENV_FILE)' \
	  'docker-stop       Stop, keeping data (set CFG_ENV_FILE)' \
	  'See solution/docker/README.md for prerequisites and setup.'

docker-init:
	@python3 solution/docker/scripts/canonical_launcher.py init --root "$$PWD" \
	  --state-dir "$${CFG_STATE_DIR:?Set CFG_STATE_DIR outside this checkout}" \
	  --project "$${CFG_PROJECT:?Set CFG_PROJECT}" \
	  --base-port "$${CFG_BASE_PORT:?Set CFG_BASE_PORT}" \
	  --machine "$${CFG_MACHINE:?Set CFG_MACHINE}"

docker-bootstrap docker-up docker-status docker-preview docker-stop:
	@action="$(@:docker-%=%)"; [ "$$action" != up ] || action=start; \
	  exec python3 solution/docker/scripts/canonical_launcher.py "$$action" \
	    --env-file "$${CFG_ENV_FILE:?Set CFG_ENV_FILE to the private.env from docker-init}"
