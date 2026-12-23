class NotionError(Exception):
    """Base class of django_notion errors."""


class NotionConfigError(NotionError):
    """Missing or wrong configuration (token, target, data source). Messages never contain the token."""


class NotionLookupUnavailable(NotionError):
    """The page may exist already and Notion could not say so: the lead is not created again on a guess."""


class IncompleteDataSourceRead(NotionError):
    """A data source query could not provide a complete set of page records."""
