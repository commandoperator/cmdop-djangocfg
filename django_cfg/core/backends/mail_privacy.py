"""Keep a credential-bearing envelope subject out of diagnostic metadata."""

REDACTED_SUBJECT = "[protected sign-in subject]"


def diagnostic_subject(message) -> str:
    """Use the safe subject for marked messages, never change the envelope."""
    return (
        REDACTED_SUBJECT
        if getattr(message, "_cfg_sensitive_subject", False)
        else getattr(message, "subject", "")
    )
