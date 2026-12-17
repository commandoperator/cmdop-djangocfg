# Frontend monorepo — npm publishing and package utilities.
#
# One publisher for packages/ (synced versions) and widgets/ (independent
# versions). The logic is scripts/publish/cli.mjs; this file is the short
# spelling. Group policy lives in publish.config.mjs.
#
# Local plan/bump/pack; uploads only from the immutable CI tag.
# Maintainers: canonical repo root, make npm-release BUMP=patch.
# Owner-only setup: make npm-trust, npm-trust-lock.
PUBLISH := node scripts/publish/cli.mjs

ARGS :=
ifneq ($(BUMP),)
  ARGS += --bump $(BUMP)
endif
ifneq ($(PACKAGES),)
  ARGS += --packages $(PACKAGES)
endif
ifneq ($(WIDGETS),)
  ARGS += --widgets $(WIDGETS)
endif
ifneq ($(ONLY),)
  ARGS += --only $(ONLY)
endif
ifneq ($(SKIP),)
  ARGS += --skip $(SKIP)
endif
ifneq ($(GROUP),)
  ARGS += --group $(GROUP)
endif
ifneq ($(DRY),)
  ARGS += --dry-run
endif
ifneq ($(KEEP),)
  ARGS += --keep-tmp
endif
ifneq ($(NOBUILD),)
  ARGS += --no-build
endif

TRUST_ARGS :=
ifneq ($(DRY),)
  TRUST_ARGS += --dry-run
endif
ifneq ($(FROM),)
  TRUST_ARGS += --from $(FROM)
endif

.DEFAULT_GOAL := help

.PHONY: help
help:
	@$(PUBLISH) --help
	@echo "  make list | plan | bump | publish | publish-dry | clean"
	@echo "  make publish        immutable CI tag only; local use: publish-dry or pack"
	@echo "  make npm-trust | npm-trust-lock   owner, once (DRY=1, FROM=<pkg>)"
	@echo "  make fix-repository  repository.directory → docker-cfg/frontend/..."
	@echo "  make check           source gates"
	@echo "  make check-source    source gates only (also run inside publish)"
	@echo "  make use-client ACTION=scan|add|remove [DIR=packages/ui-core/src]"
	@echo ""

.PHONY: list plan bump publish publish-dry pack clean
list:
	@$(PUBLISH) list $(ARGS)
plan:
	@$(PUBLISH) plan $(ARGS)
bump:
	@node scripts/check-node.mjs
	@$(PUBLISH) bump $(ARGS)
publish:
	@node scripts/check-node.mjs
	@$(PUBLISH) publish $(ARGS)
publish-dry:
	@node scripts/check-node.mjs
	@$(PUBLISH) publish --dry-run $(ARGS)
pack:
	@node scripts/check-node.mjs
	@$(PUBLISH) pack $(ARGS)
clean:
	@$(PUBLISH) clean

# npm Trusted Publishing, set up once by a package owner (2FA). Changes npm
# settings; DRY=1 only prints the commands. Details: scripts/README.md.
.PHONY: npm-trust npm-trust-lock fix-repository
npm-trust:
	@node scripts/publish/npm-trust.mjs $(TRUST_ARGS)
npm-trust-lock:
	@node scripts/publish/npm-trust.mjs --lock $(TRUST_ARGS)
fix-repository:
	@node scripts/publish/fix-repository.mjs $(if $(DRY),--check,)

# Source gates that must hold before anything reaches npm. Fast, no build.
# These run inside the publisher too (scripts/publish/lib/gates.mjs) — a make
# target is not a gate if `node scripts/publish/cli.mjs publish` bypasses it.
.PHONY: check-source
check-source:
	@node scripts/check-node.mjs
	@node scripts/check-tailwind-var-syntax.mjs
	@node scripts/check-widget-direction.mjs
	@node scripts/check-effect-defaults.mjs

.PHONY: check
check: check-source

.PHONY: use-client
use-client:
	@if [ -z "$(ACTION)" ]; then echo "Usage: make use-client ACTION=scan|add|remove [DIR=path]"; exit 1; fi
	@node scripts/use-client-manager.js $(ACTION) $(DIR)
