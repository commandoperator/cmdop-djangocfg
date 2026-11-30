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
	  'See docker-cfg/README.md for prerequisites and setup.'

docker-init:
	@python3 docker-cfg/scripts/canonical_launcher.py init --root "$$PWD" \
	  --state-dir "$${CFG_STATE_DIR:?Set CFG_STATE_DIR outside this checkout}" \
	  --project "$${CFG_PROJECT:?Set CFG_PROJECT}" \
	  --base-port "$${CFG_BASE_PORT:?Set CFG_BASE_PORT}" \
	  --machine "$${CFG_MACHINE:?Set CFG_MACHINE}"

docker-bootstrap docker-up docker-status docker-preview docker-stop:
	@action="$(@:docker-%=%)"; [ "$$action" != up ] || action=start; \
	  exec python3 docker-cfg/scripts/canonical_launcher.py "$$action" \
	    --env-file "$${CFG_ENV_FILE:?Set CFG_ENV_FILE to the private.env from docker-init}"

.DEFAULT_GOAL := docker-help
.PHONY: docker-help docker-quickstart docker-agent-key docker-agent-status docker-agent-connect docker-migrate-layout docker-forward
export CFG_CMDOP_SERVER CFG_SSH_HOST

docker-help: help
	@printf '%s\n' 'docker-quickstart  Initialize, bootstrap and start app + CMDOP' \
	  'docker-agent-key / docker-agent-status / docker-agent-connect'

docker-quickstart:
	@set -- quickstart --root "$$PWD"; \
	  if [ -n "$${CFG_PROJECT:-}" ]; then set -- "$$@" --project "$$CFG_PROJECT"; fi; \
	  if [ -n "$${CFG_STATE_DIR:-}" ]; then set -- "$$@" --state-dir "$$CFG_STATE_DIR"; fi; \
	  if [ -n "$${CFG_BASE_PORT:-}" ]; then set -- "$$@" --base-port "$$CFG_BASE_PORT"; fi; \
	  exec python3 docker-cfg/scripts/canonical_launcher.py "$$@"

docker-forward:
	@exec python3 docker-cfg/scripts/canonical_launcher.py ssh-forward --host "$${CFG_SSH_HOST:?Set your SSH host alias}" --base-port "$${CFG_BASE_PORT:-28080}"

docker-migrate-layout:
	@exec python3 docker-cfg/scripts/canonical_launcher.py migrate-layout --env-file "$${CFG_ENV_FILE:?Set the existing private.env path}"

docker-agent-key docker-agent-status:
	@exec python3 docker-cfg/scripts/canonical_launcher.py "$(@:docker-agent-%=machine-%)" \
	  --env-file "$${CFG_ENV_FILE:?Set the private.env path printed at startup}"

docker-agent-connect:
	@exec python3 docker-cfg/scripts/canonical_launcher.py machine-server \
	  --env-file "$${CFG_ENV_FILE:?Set the private.env path printed at startup}" \
	  --server "$${CFG_CMDOP_SERVER:?Set the owner-approved contour wss endpoint}"
