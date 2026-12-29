"""Every name that `django_cfg.core` exports. `core/__init__.py` loads this file when the first of them is asked for."""

# Main exports for convenient access
from .base import DjangoConfig
from .constants import DEFAULT_APPS, DEFAULT_MIDDLEWARE
from .middleware import PublicAPICORSMiddleware

# Integration utilities
from .integration import (
    add_django_cfg_urls,
    get_all_commands,
    get_command_count,
    get_commands_with_descriptions,
    get_current_version,
    get_django_cfg_urls_info,
    get_latest_version,
    get_version_info,
    print_startup_info,
)
from .state import clear_current_config, get_current_config, set_current_config
from .types import EnvironmentMode, StartupInfoMode

# Validation
from .validation import ConfigurationValidator
