# Frontend monorepo — npm publishing and package utilities.
#
# One publisher for packages/ (synced versions) and widgets/ (independent
# versions). The logic is scripts/publish/cli.mjs; this file is the short
# spelling. Group policy lives in publish.config.mjs.
#
#   make list                          local vs npm, every publishable member
#   make plan BUMP=auto                what publish would do — touches nothing
#   make publish BUMP=patch            bump, build, publish everything
#   make publish BUMP=auto SKIP=ui-tools,ogimage
#   make publish ONLY=ogimage WIDGETS=patch
#   make publish-dry BUMP=patch        npm publish --dry-run
#   make bump BUMP=minor               versions only
#   make publish-missing               publish the committed versions npm lacks (CI)
#   make npm-trust [DRY=1] [FROM=pkg]  owner, once: trust the mirror's npm-publish.yml
#   make npm-trust-lock                owner, after a CI release: require 2FA, disallow tokens
#   make fix-repository                repository.directory → docker-cfg/frontend/...
#
# Variables: BUMP PACKAGES WIDGETS ONLY SKIP GROUP OTP TAG  (DRY=1 KEEP=1 NOBUILD=1 MISSING=1)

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
ifneq ($(OTP),)
  ARGS += --otp $(OTP)
endif
ifneq ($(TAG),)
  ARGS += --tag $(TAG)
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
ifneq ($(YES),)
  ARGS += --yes
endif
ifneq ($(MISSING),)
  ARGS += --only-missing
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
	@echo "  make publish-patch | publish-minor | publish-major   (compat: BUMP=<kind>)"
	@echo "  make publish-missing publish committed versions npm lacks (CI mode)"
	@echo "  make npm-trust | npm-trust-lock   owner, once (DRY=1, FROM=<pkg>)"
	@echo "  make fix-repository  repository.directory → docker-cfg/frontend/..."
	@echo "  make check           source gates + npm login status"
	@echo "  make check-source    source gates only (also run inside publish)"
	@echo "  make use-client ACTION=scan|add|remove [DIR=packages/ui-core/src]"
	@echo "  make cleanup-npm     interactive cleanup of old npm versions"
	@echo ""

.PHONY: list plan bump publish publish-dry publish-missing clean
list:
	@$(PUBLISH) list $(ARGS)
plan:
	@$(PUBLISH) plan $(ARGS)
bump: check-source
	@$(PUBLISH) bump $(ARGS)
publish: check-source
	@$(PUBLISH) publish $(ARGS)
publish-dry: check-source
	@$(PUBLISH) publish --dry-run $(ARGS)
publish-missing: check-source
	@$(PUBLISH) publish --only-missing $(ARGS)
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

# Compatibility with the old packages/Makefile spelling.
.PHONY: publish-patch publish-minor publish-major
publish-patch: check-source
	@$(PUBLISH) publish --bump patch $(ARGS)
publish-minor: check-source
	@$(PUBLISH) publish --bump minor $(ARGS)
publish-major: check-source
	@$(PUBLISH) publish --bump major $(ARGS)

# `make update [patch|minor|major]`: publish every changed @djangocfg/* package (default: patch).
# Same as publish-<kind>; exists because it is what the owner types.
.PHONY: update patch minor major
update: check-source
	@$(PUBLISH) publish --bump $(or $(filter patch minor major,$(MAKECMDGOALS)),patch) $(ARGS)
patch minor major:
	@:

# Source gates that must hold before anything reaches npm. Fast, no build.
# These run inside the publisher too (scripts/publish/lib/gates.mjs) — a make
# target is not a gate if `node scripts/publish/cli.mjs publish` bypasses it.
.PHONY: check-source
check-source:
	@node scripts/check-node.mjs
	@node scripts/check-tailwind-var-syntax.mjs
	@node scripts/check-widget-direction.mjs

.PHONY: check
check: check-source
	@npm whoami >/dev/null 2>&1 && echo "✓ npm: $$(npm whoami)" || (echo "✗ Not logged in to npm. Run: npm login" && exit 1)

.PHONY: use-client
use-client:
	@if [ -z "$(ACTION)" ]; then echo "Usage: make use-client ACTION=scan|add|remove [DIR=path]"; exit 1; fi
	@node scripts/use-client-manager.js $(ACTION) $(DIR)

.PHONY: cleanup-npm
cleanup-npm: check
	@node scripts/npm-cleanup.js
