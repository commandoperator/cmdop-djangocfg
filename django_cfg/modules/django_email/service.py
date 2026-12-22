"""
Auto-configuring Email Service for django_cfg.

This email service automatically configures itself based on the DjangoConfig instance
without requiring manual parameter passing.
"""
import logging
import re
import socket
import threading
from email.utils import formataddr
from html import unescape
from smtplib import (
    SMTPAuthenticationError,
    SMTPDataError,
    SMTPException,
    SMTPRecipientsRefused,
    SMTPSenderRefused,
)
from typing import Any, Dict, List, Optional, Union

from django.conf import settings
from django.core.mail import EmailMessage, EmailMultiAlternatives, send_mail
from django.template.loader import render_to_string, select_template
from django.utils.html import strip_tags

from ...apps.system.mailer.services.delivery_log import (
    _user_ids_for as _user_ids_for,
    close_send as _close_send,
    dedup_key_for as dedup_key_for,
    open_send as _open_send,
    record_send as _record_send,
)
from ...core.backends.mail_privacy import REDACTED_SUBJECT
from ...core.backends.mailers import default_backend_path, default_mailer_config
from ...core.site import Site, site_for
from ...core.utils.background import in_rq_job, own_connections
from ..base import BaseCfgModule

logger = logging.getLogger("django_cfg.email")

# A site as callers hand it over: the resolved object, or its key (what a job
# captured at enqueue time). None is the default site.
SiteArg = Union[Site, str, None]

# The locale whose file doubles as the fallback for every untranslated locale.
# Kept next to the resolver rather than imported from the accounts app: this
# module is the generic email transport and must not depend on it.
DEFAULT_TEMPLATE_LOCALE = "en"

def subject_from_html(html: str) -> Optional[str]:
    """The rendered ``<title>`` of an email template, or None.

    A localized letter has to carry its own Subject: a caller that builds the
    subject itself can only write it in one language, and the inbox then shows an
    English subject over translated prose. The ``<title>`` is where the template
    already states it, so it doubles as the envelope subject.
    """
    match = re.search(r"<title[^>]*>(.*?)</title>", html, re.S | re.I)
    if not match:
        return None
    subject = unescape(re.sub(r"\s+", " ", match.group(1))).strip()
    return subject or None


def html_to_text(html: str) -> str:
    """The plain-text body of an HTML letter.

    ``strip_tags`` alone is not enough. The template engine escapes as it
    renders, so an apostrophe reaches the HTML as ``&#x27;`` — correct there,
    and correct still after ``strip_tags``, which removes tags and leaves
    entities untouched. Nothing decodes them in a ``text/plain`` part, so the
    reader is shown the raw entity:

        I&#x27;d genuinely like to know what you make of it

    ``subject_from_html`` already unescapes for the same reason; this is the
    body's half of it.
    """
    return unescape(strip_tags(html))


def text_direction(locale: Optional[str]) -> str:
    """``rtl`` or ``ltr`` for a locale tag.

    Thin re-export of ``mailer.locales.text_direction``: the locale policy lives
    in the mailer app, but this module is imported by callers that predate it.
    Imported lazily because this module is the generic transport and must not
    require the mailer app to be installed.
    """
    from django_cfg.apps.system.mailer.locales import text_direction as _impl

    return _impl(locale)


def _notify_telegram_on_email_error(error_msg: str, context: dict = None):
    """Send telegram notification about email sending error."""
    try:
        from ..django_telegram import DjangoTelegram
        DjangoTelegram.send_error(
            error=f"Email Sending Error\n\n{error_msg}",
            context=context
        )
    except Exception as e:
        logger.debug(f"Could not send telegram notification: {e}")


# Live sending threads, so a caller that is about to exit can wait for them.
_SEND_THREADS: set[threading.Thread] = set()
_SEND_COMPLETED = threading.Condition()


def wait_for_sends(timeout: float = 30.0) -> bool:
    """Wait for registered email attempts to finish within the time budget."""
    with _SEND_COMPLETED:
        return _SEND_COMPLETED.wait_for(lambda: not _SEND_THREADS, timeout)


class DjangoEmailService(BaseCfgModule):
    """
    Auto-configuring email service that gets settings from DjangoConfig.

    Usage:
        from django_cfg.modules import DjangoEmailService

        email = DjangoEmailService()
        email.send_simple("Test", "Hello World!", ["user@example.com"])
    """

    def __init__(self):
        """Initialize email service with auto-discovered config."""
        self.config = self.get_config()
        self.email_config = getattr(self.config, 'email', None)

    @staticmethod
    def _is_running_under_tests() -> bool:
        """True when Django's test runner has swapped in the locmem backend.

        Keyed off the backend rather than ``sys.argv`` or a settings flag: the
        runner sets it for every test process however it was started (manage.py,
        pytest, parallel workers), and it is exactly the condition under which
        sending must not outlive the test.
        """
        # Through `default_backend_path`, not `settings.EMAIL_BACKEND`: under
        # Django 6.1 MAILERS that setting raises, `getattr(..., "")` answers ""
        # and every test send would leave on a thread.
        return "locmem" in default_backend_path()

    def _send_in_background(self, func, *args, **kwargs):
        """
        Execute a function in a background thread to avoid blocking; inside an RQ job, in place.

        Runs **inline** under a test runner. A thread that outlives the test
        writing to the database races the runner's transaction rollback, which
        surfaces as an unrelated `database table is locked` in whichever test
        happens to run next — a failure that reproduces about one run in three
        and points at the wrong code. Tests that want to observe threading patch
        this method directly.

        Args:
            func: Function to execute
            *args: Positional arguments for the function
            **kwargs: Keyword arguments for the function
        """
        if self._is_running_under_tests():
            func(*args, **kwargs)
            return

        def _wrapper():
            try:
                func(*args, **kwargs)
            except Exception as e:
                # _handle_email_sending already notifies telegram for SMTP errors;
                # this catches anything that escapes it (e.g. template rendering).
                error_msg = f"Background email task failed: {e}"
                logger.error(error_msg)
                _notify_telegram_on_email_error(error_msg, {
                    'error_type': type(e).__name__,
                    'function': func.__name__ if hasattr(func, '__name__') else 'unknown',
                })
            finally:
                with _SEND_COMPLETED:
                    _SEND_THREADS.discard(threading.current_thread())
                    _SEND_COMPLETED.notify_all()

        if in_rq_job():
            # A job's process ends without waiting for any thread: the letter would be lost with it.
            _wrapper()
            return

        thread = threading.Thread(target=own_connections(_wrapper), daemon=False, name="django-cfg-email")
        # A waiter must see the attempt even while the OS thread is starting.
        with _SEND_COMPLETED:
            _SEND_THREADS.add(thread)
        try:
            thread.start()
        except RuntimeError:  # the interpreter is shutting down and starts no more threads
            with _SEND_COMPLETED:
                _SEND_THREADS.discard(thread)
                _SEND_COMPLETED.notify_all()
            _wrapper()

    def _handle_email_sending(self, email_func, *args, fail_silently=False, **kwargs):
        """
        Wrapper for email sending with proper timeout/exception handling.

        Args:
            email_func: Email sending function to call
            fail_silently: Swallow an unexpected exception too (SMTP and timeout
                errors always return 0). Handled HERE and not passed on: Django
                6.1 deprecates ``fail_silently`` on ``send_mail`` and
                ``EmailMessage.send`` (removed in Django 2028), and its migration
                guide says to wrap the send instead, which is what this does.
            *args, **kwargs: Arguments to pass to the function

        Returns:
            Result of email_func or 0 on timeout/error
        """
        try:
            result = email_func(*args, **kwargs)
            logger.debug(f"Email sent successfully: {email_func.__name__}")
            return result
        except (socket.timeout, TimeoutError) as e:
            msg = f"SMTP timeout: {e}"
            logger.warning(msg)
            _notify_telegram_on_email_error(msg, {
                "type": "timeout",
                "host": getattr(self.email_config, "host", "?"),
            })
            return 0
        except SMTPAuthenticationError as e:
            msg = f"SMTP authentication failed: {e}"
            logger.error(msg)
            _notify_telegram_on_email_error(msg, {
                "type": "auth_error",
                "host": getattr(self.email_config, "host", "?"),
                "username": getattr(self.email_config, "username", "?"),
            })
            return 0
        except SMTPDataError as e:
            msg = f"SMTP data error (quota/limit/policy): {e}"
            logger.error(msg)
            _notify_telegram_on_email_error(msg, {
                "type": "data_error",
                "code": e.smtp_code,
                "host": getattr(self.email_config, "host", "?"),
            })
            return 0
        except SMTPRecipientsRefused as e:
            msg = f"SMTP recipients refused: {e.recipients}"
            logger.error(msg)
            _notify_telegram_on_email_error(msg, {
                "type": "recipients_refused",
                "recipients": str(e.recipients),
            })
            return 0
        except SMTPSenderRefused as e:
            msg = f"SMTP sender refused: {e.sender}"
            logger.error(msg)
            _notify_telegram_on_email_error(msg, {
                "type": "sender_refused",
                "sender": e.sender,
                "code": e.smtp_code,
            })
            return 0
        except SMTPException as e:
            msg = f"SMTP error: {e}"
            logger.warning(msg)
            _notify_telegram_on_email_error(msg, {
                "type": type(e).__name__,
                "host": getattr(self.email_config, "host", "?"),
            })
            return 0
        except Exception as e:
            msg = f"Unexpected email error: {e}"
            logger.error(msg)
            _notify_telegram_on_email_error(msg, {
                "type": type(e).__name__,
            })
            if not fail_silently:
                raise
            return 0

    def send_now(
        self, subject: str, message: str, recipient_list: List[str], reply_to: Optional[List[str]] = None, log_key: str = "",
        headers: Optional[Dict[str, str]] = None,
    ) -> None:
        """Send a plain letter in the caller's thread and return only once the mail server took it; raises otherwise.

        The other methods hand over to a thread and answer True at once: with them nobody can fall back or record a
        failure. Do not call it on the request path.
        """
        row_ids = _open_send(log_key, recipient_list, subject, "")
        try:
            sent = EmailMessage(
                subject=subject, body=message, from_email=self._get_formatted_from_email(None), to=recipient_list,
                reply_to=reply_to or self._get_reply_to(), headers=dict(headers or {}),
            ).send()
            if not sent:
                raise RuntimeError("the mail backend sent nothing (every recipient suppressed?)")
        except Exception as exc:
            _close_send(row_ids, "failed", f"{type(exc).__name__}: {exc}"[:500])
            raise
        _close_send(row_ids, "sent", "")

    def send_simple(
        self,
        subject: str,
        message: str,
        recipient_list: List[str],
        from_email: Optional[str] = None,
        fail_silently: bool = False,
        log_key: str = "",
        log_locale: str = "",
        headers: Optional[Dict[str, str]] = None,
    ) -> bool:
        """
        Send a simple text email in background thread (non-blocking).

        Args:
            subject: Email subject
            message: Email message (plain text)
            recipient_list: List of recipient email addresses
            from_email: Sender email (auto-detected if not provided)
            fail_silently: Whether to fail silently on errors
            log_key: Which letter this is, for ``EmailLog``. Optional and blank by
                default, because this method sends ad-hoc mail with no key — but
                the row is written either way. Until now this path wrote **no row
                at all**: measured on production, all 112 rows carry a key, i.e.
                every one came through `send_html`, and nothing sent from here or
                from the attachments family was recorded anywhere.
            headers: Extra message headers (``{"X-Project-Key": "carapis"}``).
                ``send_mail`` cannot carry headers, so with headers the letter is
                an ``EmailMessage``; the gateway backend passes them through.

        Returns:
            True if email queued successfully
        """
        from_email = self._get_formatted_from_email(from_email)

        def _send():
            if not headers:
                return send_mail(subject=subject, message=message, from_email=from_email, recipient_list=recipient_list)
            return EmailMessage(
                subject=subject, body=message, from_email=from_email, to=recipient_list, headers=dict(headers)
            ).send()

        # Before the hand-off, for the reason given in `send_html`.
        row_ids = _open_send(log_key, recipient_list, subject, log_locale)

        def _do_send():
            try:
                sent = self._handle_email_sending(_send, fail_silently=fail_silently)
            except Exception as exc:
                _close_send(row_ids, "failed", str(exc))
                raise
            # `_handle_email_sending` returns 0 for every swallowed SMTP error, so
            # the result decides the status — an exception check alone would file a
            # refused send as sent.
            if sent:
                _close_send(row_ids, "sent", "")
            else:
                _close_send(
                    row_ids,
                    "failed",
                    "transport reported 0 messages sent; either a provider error "
                    "or every recipient is suppressed — see the log",
                )

        # Always send in background thread to avoid blocking
        self._send_in_background(_do_send)
        return True

    def send_html(
        self,
        subject: str,
        html_message: str,
        recipient_list: List[str],
        text_message: Optional[str] = None,
        from_email: Optional[str] = None,
        fail_silently: bool = False,
        log_key: str = "",
        log_locale: str = "",
        text_only: bool = False,
        site: SiteArg = None,
        reply_to: Optional[List[str]] = None,
        sensitive_subject: bool = False,
    ) -> bool:
        """
        Send an HTML email with optional plain text alternative in background thread (non-blocking).

        Args:
            subject: Email subject
            html_message: HTML email content
            recipient_list: List of recipient email addresses
            text_message: Plain text alternative (auto-generated if not provided)
            from_email: Sender email (auto-detected if not provided)
            fail_silently: Whether to fail silently on errors
            text_only: Send as text/plain with NO HTML part. A letter written in
                the first person reads better this way — the client renders it in
                its own font, so it looks like a message a person typed instead of
                a page imitating one, and no client can break the layout.
            site: The site this letter speaks for (a ``Site`` or its key). Sets
                the From display name and Reply-To; None is the default site.
            reply_to: Reply-To addresses for this letter; None keeps the
                site's / configured Reply-To.

        Returns:
            True if email queued successfully
        """
        site = self._resolve_site(site)
        from_email = self._get_formatted_from_email(from_email, site)
        reply_to = list(reply_to) if reply_to else self._get_reply_to(site)

        if text_message is None:
            text_message = html_to_text(html_message)

        # EmailMultiAlternatives rather than send_mail: send_mail has no
        # reply_to parameter, so a configured Reply-To would be dropped and every
        # reply to a first-person letter would reach the unattended sender
        # instead of a mailbox someone reads.
        def _send():
            message = EmailMultiAlternatives(
                subject=subject,
                body=text_message,
                from_email=from_email,
                to=recipient_list,
                reply_to=reply_to,
            )
            if not text_only:
                message.attach_alternative(html_message, "text/html")
            if sensitive_subject:
                # Local marker, not a transmitted header. The backend still
                # delivers the real envelope but logs only the safe label.
                message._cfg_sensitive_subject = True
            return message.send()

        # The intent is recorded HERE, on the calling thread, before the sender is
        # handed off. Opening it inside `_do_send` would look equivalent and is
        # not: a thread that fails to start, or is killed at interpreter exit
        # before its first line runs, would leave no row at all — precisely the
        # case this row exists to make visible. `_SEND_THREADS`/`wait_for_sends`
        # already document that these threads do get killed that way.
        row_ids = _open_send(
            log_key, recipient_list, REDACTED_SUBJECT if sensitive_subject else subject, log_locale
        )

        def _do_send():
            # Resolved around the actual attempt, inside the thread: sending is
            # threaded and the transport is HTTP, so a failure otherwise surfaces
            # nowhere a human looks.
            #
            # The RESULT is what decides the status, not just an exception:
            # `_handle_email_sending` swallows every SMTP error and returns 0, so
            # keying off exceptions alone would file a failed send as "sent".
            try:
                # The ordinary handler reports provider error text verbatim.
                # A protected letter may be echoed in that text, so use only
                # the safe exception class for its diagnostics.
                sent = (
                    _send() if sensitive_subject else
                    self._handle_email_sending(_send, fail_silently=fail_silently)
                )
            except Exception as exc:
                if sensitive_subject:
                    _close_send(row_ids, "failed", "protected email transport failed")
                    logger.warning("Protected email delivery failed (%s)", type(exc).__name__)
                    _notify_telegram_on_email_error(
                        "Protected email delivery failed", {"type": type(exc).__name__}
                    )
                    return
                _close_send(row_ids, "failed", str(exc))
                raise
            if sent:
                _close_send(row_ids, "sent", "")
            else:
                _close_send(
                    row_ids,
                    "failed",
                    # Two different events land here, and the message must not
                    # name only one of them. Besides a provider error, the
                    # gateway backend now also reports 0 when every recipient of
                    # the message was refused as permanently suppressed — that is
                    # not an error, it is mail we are not allowed to send, and it
                    # carries no provider error to go looking for.
                    "transport reported 0 messages sent; either a provider error "
                    "or every recipient is suppressed — see the log",
                )

        # Always send in background thread to avoid blocking
        self._send_in_background(_do_send)
        return True

    @staticmethod
    def _template_candidates(
        template_name: str, extension: str, locale: Optional[str] = None
    ) -> List[str]:
        """Template names to try, most specific first.

        ``render_to_string`` accepts a list and uses the first that exists, so
        this gives per-file fallback: a locale may ship only some of the
        templates a product has, and each missing one degrades to the base
        rather than failing the send.

        Two layouts are accepted, and a **directory** is preferred:

        ==========================  ==============================
        directory (preferred)       ``emails/welcome/fr.html``
        sibling suffix (legacy)     ``emails/welcome.fr.html``
        ==========================  ==============================

        The directory form is what a translated letter should use: at 17 locales
        the suffix form buries a single letter under 34 sibling files, and the
        shared shell has no obvious home among them. The suffix form stays
        supported because it is the shape existing products already ship, and
        one-locale templates read fine that way.

        For a region-carrying locale the base language is tried too, so
        ``pt-BR`` also reaches a ``pt`` template if a product ships one.
        """
        candidates: List[str] = []
        if locale:
            tags = [locale]
            base = locale.split("-")[0]
            if base != locale:
                tags.append(base)
            for tag in tags:
                candidates.append(f"{template_name}/{tag}.{extension}")
                candidates.append(f"{template_name}.{tag}.{extension}")
        # Unsuffixed last: it is the fallback every untranslated locale lands on.
        candidates.append(f"{template_name}/{DEFAULT_TEMPLATE_LOCALE}.{extension}")
        candidates.append(f"{template_name}.{extension}")
        return candidates

    def send_template(
        self,
        subject: str,
        template_name: str,
        context: Dict[str, Any],
        recipient_list: List[str],
        from_email: Optional[str] = None,
        fail_silently: bool = False,
        locale: Optional[str] = None,
        text_only: bool = False,
        site: SiteArg = None,
        sensitive_subject: bool = False,
        fallback_template_name: Optional[str] = None,
    ) -> bool:
        """
        Send an email using a Django template in background thread (non-blocking).

        Args:
            fallback_template_name: Final template pair when the primary HTML is missing.
            subject: Email subject
            template_name: Template name (without .html extension)
            context: Template context variables
            recipient_list: List of recipient email addresses
            from_email: Sender email (auto-detected if not provided)
            fail_silently: Whether to fail silently on errors
            locale: Render the locale-specific variant when one exists —
                ``<template_name>.<locale>.html``, falling back to
                ``<template_name>.html``. Also exposed to the template as
                ``locale`` so the base shell can set ``<html lang>``.
            site: The site this letter speaks for (a ``Site`` or its key, e.g.
                from a job that captured ``site_key`` at enqueue time). Supplies
                the template vocabulary (``site_name``, ``site_url``,
                ``support_email``, ``logo_url``), the From display name, the
                Reply-To and the tracking base. None is the default site.

        Returns:
            True if email queued successfully
        """
        site = self._resolve_site(site)

        # Prepare context with auto-added values
        context = self._prepare_template_context(context, site=site)
        if locale:
            context.setdefault("locale", locale)

        html_candidates = self._template_candidates(template_name, "html", locale)
        text_candidates = self._template_candidates(template_name, "txt", locale)
        if fallback_template_name:
            html_candidates.append(f"{fallback_template_name}.html")
        template = select_template(html_candidates)
        html_message = template.render(context)
        # A project with an HTML-only override gets its own words in plain text.
        if fallback_template_name and template.origin.template_name == f"{fallback_template_name}.html":
            text_candidates.append(f"{fallback_template_name}.txt")

        # Try to render plain text template. The locale-specific .txt is
        # optional even when a locale-specific .html exists — a translator who
        # only supplied HTML must not silently break the send.
        try:
            # unescape: Django autoescapes in EVERY template, including .txt,
            # so an apostrophe in the copy renders as &#x27; — invisible in a
            # browser but shown raw in a text/plain part, which is the only
            # part a text_only letter has; the HTML fallback below already
            # unescapes, so only this branch was wrong.
            text_message = unescape(render_to_string(text_candidates, context))
        except Exception:
            text_message = html_to_text(html_message)

        # A localized template states its own subject in <title>, and that wins:
        # the caller can only hard-code one language, which is how an English
        # "Welcome to X" ends up over a Russian letter.
        template_subject = subject_from_html(html_message)
        if template_subject and not sensitive_subject:
            subject = template_subject

        return self.send_html(
            subject=subject,
            html_message=html_message,
            recipient_list=recipient_list,
            text_message=text_message,
            from_email=from_email,
            fail_silently=fail_silently,
            # The template's own directory names the letter in the log, so a row
            # says "welcome" rather than just an address and a subject.
            log_key=(template_name or "").rstrip("/").split("/")[-1],
            log_locale=locale or "",
            text_only=text_only,
            site=site,
            **({"sensitive_subject": True} if sensitive_subject else {}),
        )

    def send_multipart(
        self,
        subject: str,
        recipient_list: List[str],
        html_content: Optional[str] = None,
        text_content: Optional[str] = None,
        from_email: Optional[str] = None,
        attachments: Optional[List[tuple]] = None,
        fail_silently: bool = False,
        log_key: str = "",
        log_locale: str = "",
    ) -> bool:
        """
        Send a multipart email with attachments.

        Args:
            subject: Email subject
            recipient_list: List of recipient email addresses
            html_content: HTML email content
            text_content: Plain text email content
            from_email: Sender email (auto-detected if not provided)
            attachments: List of (filename, content, mimetype) tuples
            fail_silently: Whether to fail silently on errors
            log_key: Which letter this is, for ``EmailLog``. This method is the
                head of the attachments family — ``send_with_attachments``,
                ``send_html_with_attachments`` and
                ``send_template_with_attachments`` all route through it — so
                recording here covers four entry points that previously wrote
                nothing at all.

        Returns:
            True if email was sent successfully, False otherwise
        """
        from_email = self._get_formatted_from_email(from_email)

        if not html_content and not text_content:
            raise ValueError("Either html_content or text_content must be provided")

        # After the ValueError, so a caller's bad arguments do not leave a queued
        # row for a letter that was never going to be built.
        row_ids = _open_send(log_key, recipient_list, subject, log_locale)

        def _send_multipart_email():
            try:
                email = EmailMultiAlternatives(
                    subject=subject,
                    body=text_content or html_to_text(html_content or ''),
                    from_email=from_email,
                    to=recipient_list,
                )

                if html_content:
                    email.attach_alternative(html_content, "text/html")

                if attachments:
                    for filename, content, mimetype in attachments:
                        email.attach(filename, content, mimetype)

                # The return value was previously discarded, which left this path
                # unable to distinguish a delivered letter from one the transport
                # refused outright — `send()` reports 0 without raising.
                # No `fail_silently` to Django (deprecated in 6.1): the except
                # below records the failure and re-raises unless asked not to.
                sent = email.send()
                if sent:
                    logger.info(f"Multipart email sent successfully to {recipient_list}")
                    _close_send(row_ids, "sent", "")
                else:
                    logger.warning(
                        f"Multipart email reported 0 sent to {recipient_list}"
                    )
                    _close_send(
                        row_ids,
                        "failed",
                        "transport reported 0 messages sent; either a provider "
                        "error or every recipient is suppressed — see the log",
                    )
            except Exception as e:
                error_msg = f"Failed to send multipart email: {e}"
                logger.error(error_msg)
                _close_send(row_ids, "failed", str(e))

                # Notify telegram about error
                context = {
                    'error_type': type(e).__name__,
                    'subject': subject,
                    'recipients': recipient_list,
                    'from': from_email,
                    'attachments_count': len(attachments) if attachments else 0,
                }
                _notify_telegram_on_email_error(str(e), context)

                if not fail_silently:
                    raise

        # Always send in background thread to avoid blocking
        self._send_in_background(_send_multipart_email)
        return True

    def send_with_attachments(
        self,
        subject: str,
        recipient_list: List[str],
        attachments: List[tuple],
        message: Optional[str] = None,
        html_message: Optional[str] = None,
        template_name: Optional[str] = None,
        context: Optional[Dict[str, Any]] = None,
        from_email: Optional[str] = None,
        fail_silently: bool = False,
    ) -> bool:
        """
        Universal method to send emails with attachments.

        Args:
            subject: Email subject
            recipient_list: List of recipient email addresses
            attachments: List of (filename, content, mimetype) tuples
            message: Plain text message (for simple emails)
            html_message: HTML message (for HTML emails)
            template_name: Template name without .html extension (for template emails)
            context: Template context variables (required if template_name provided)
            from_email: Sender email (auto-detected if not provided)
            fail_silently: Whether to fail silently on errors

        Returns:
            True if email was sent successfully, False otherwise
        """
        html_content = None
        text_content = None

        if template_name:
            # Template-based email
            if not context:
                context = {}

            # Prepare context with auto-added values
            context = self._prepare_template_context(context)

            # Render templates
            html_content = render_to_string(f"{template_name}.html", context)
            try:
                # unescape for the same reason as in send_template: autoescaping
                # applies to .txt too, and nothing decodes entities in a
                # text/plain part.
                text_content = unescape(render_to_string(f"{template_name}.txt", context))
            except:
                text_content = html_to_text(html_content)

        elif html_message:
            # HTML email
            html_content = html_message
            text_content = message or html_to_text(html_message)

        elif message:
            # Simple text email
            text_content = message

        else:
            raise ValueError("Must provide either message, html_message, or template_name")

        return self.send_multipart(
            subject=subject,
            recipient_list=recipient_list,
            html_content=html_content,
            text_content=text_content,
            from_email=from_email,
            attachments=attachments,
            fail_silently=fail_silently,
        )

    @staticmethod
    def _resolve_site(site: SiteArg = None) -> Site:
        """A ``Site`` from a ``Site``, a site key, or None (the default site)."""
        if isinstance(site, Site):
            return site
        return site_for(key=site)

    def _prepare_template_context(
        self,
        context: Dict[str, Any],
        email_log_id: Optional[str] = None,
        site: SiteArg = None,
    ) -> Dict[str, Any]:
        """
        Prepare template context with auto-added values from the site.

        Args:
            context: Original context dictionary; a caller's own keys win
            email_log_id: Optional email log ID for tracking
            site: The site the letter speaks for; None is the default site

        Returns:
            Updated context with auto-added values
        """
        site = self._resolve_site(site)

        # Site vocabulary first, caller's keys over it.
        updated_context = {**site.as_context(), **context}

        # `project_name` and `site_name` are one fact under two names; a caller
        # passing only one of them gets it in both.
        if 'site_name' not in context and 'project_name' in context:
            updated_context['site_name'] = context['project_name']
        elif 'project_name' not in context and 'site_name' in context:
            updated_context['project_name'] = context['site_name']

        # Auto-add subscribe_url (P.S. footer) — absent unless configured
        if 'subscribe_url' not in updated_context:
            subscribe_url = getattr(self.email_config, 'subscribe_url', None) \
                or getattr(settings, 'EMAIL_SUBSCRIBE_URL', None)
            if subscribe_url:
                updated_context['subscribe_url'] = subscribe_url

        # Add tracking URLs if email_log_id is provided
        if email_log_id:
            base_url = site.api_url.rstrip('/')
            updated_context['tracking_pixel_url'] = f"{base_url}/cfg/newsletter/track/open/{email_log_id}/"
            updated_context['tracking_click_url'] = f"{base_url}/cfg/newsletter/track/click/{email_log_id}"

        return updated_context

    def _get_default_from_email(self, site: Optional[Site] = None) -> str:
        """The sender address: the site's ``from_email`` (its own, or the project's default)."""
        if site is not None and site.from_email:
            return site.from_email

        if self.email_config and self.email_config.default_from:
            return self.email_config.default_from

        return settings.DEFAULT_FROM_EMAIL

    def _get_formatted_from_email(self, from_email: Optional[str] = None, site: Optional[Site] = None) -> str:
        """
        Get formatted from email with the site's display name.

        Args:
            from_email: Optional custom from email
            site: The site whose display name to use; None is the default site

        Returns:
            Formatted email in format: "Site Name <email@example.com>"
        """
        site = self._resolve_site(site)
        if from_email is None:
            from_email = self._get_default_from_email(site)

        # If email already contains name (has < and >), return as is
        if '<' in from_email and '>' in from_email:
            return from_email

        # The site's display name (its `from_name`, else its name; the default
        # site gets `default_from_name` there). A letter written in the first
        # person should arrive from a person, and the name is what the reader
        # sees before deciding whether to open it at all.
        return formataddr((site.from_name, from_email))

    def _get_reply_to(self, site: Optional[Site] = None) -> Optional[List[str]]:
        """Reply-To, as the list Django's message classes expect.

        Separate from the sender because the two answer different questions: the
        `From` is an identity the gateway pins, while replies have to reach a
        mailbox someone reads. A letter that invites a reply from an unattended
        address discards it silently. The site's ``support_email`` is that
        mailbox; without one, the configured ``reply_to``.
        """
        site = self._resolve_site(site)
        reply_to = site.support_email or (
            getattr(self.email_config, 'reply_to', None) if self.email_config else None
        )
        return [reply_to] if reply_to else None

    def is_configured(self) -> bool:
        """Check if email is properly configured."""
        return self.email_config is not None and bool(self.email_config.host)

    def get_backend_info(self) -> Dict[str, Any]:
        """Get information about the current email backend."""
        mailer = default_mailer_config()
        options = mailer['OPTIONS']

        info = {
            'backend': mailer['BACKEND'],
            'configured': self.is_configured(),
            'host': options.get('host'),
            'port': options.get('port'),
            'use_tls': options.get('use_tls', False),
            'use_ssl': options.get('use_ssl', False),
        }

        if self.email_config:
            info.update({
                'default_from_email': self.email_config.default_from,
                'default_from_name': getattr(self.email_config, 'default_from_name', None),
            })

        return info

    # Backward compatibility aliases
    def send_html_with_attachments(self, subject: str, html_message: str, recipient_list: List[str],
                                 attachments: List[tuple], text_message: Optional[str] = None,
                                 from_email: Optional[str] = None, fail_silently: bool = False) -> bool:
        """Alias for send_with_attachments with HTML message."""
        return self.send_with_attachments(
            subject=subject, recipient_list=recipient_list, attachments=attachments,
            html_message=html_message, message=text_message, from_email=from_email, fail_silently=fail_silently
        )

    def send_template_with_attachments(self, subject: str, template_name: str, context: Dict[str, Any],
                                     recipient_list: List[str], attachments: List[tuple],
                                     from_email: Optional[str] = None, fail_silently: bool = False) -> bool:
        """Alias for send_with_attachments with template."""
        return self.send_with_attachments(
            subject=subject, recipient_list=recipient_list, attachments=attachments,
            template_name=template_name, context=context, from_email=from_email, fail_silently=fail_silently
        )

    def send_template_with_tracking(
        self,
        subject: str,
        template_name: str,
        context: Dict[str, Any],
        recipient_list: List[str],
        email_log_id: str,
        from_email: Optional[str] = None,
        fail_silently: bool = False,
    ) -> bool:
        """
        Send an email using a Django template with tracking support in background thread (non-blocking).

        Args:
            subject: Email subject
            template_name: Template name (without .html extension)
            context: Template context variables
            recipient_list: List of recipient email addresses
            email_log_id: Email log ID for tracking
            from_email: Sender email (auto-detected if not provided)
            fail_silently: Whether to fail silently on errors

        Returns:
            True if email queued successfully
        """
        from_email = self._get_formatted_from_email(from_email)

        # Prepare context with auto-added values and tracking
        context = self._prepare_template_context(context, email_log_id)

        # Render HTML template
        html_message = render_to_string(f"{template_name}.html", context)

        # Try to render plain text template
        try:
            text_message = render_to_string(f"{template_name}.txt", context)
        except:
            text_message = html_to_text(html_message)

        return self.send_html(
            subject=subject,
            html_message=html_message,
            recipient_list=recipient_list,
            text_message=text_message,
            from_email=from_email,
            fail_silently=fail_silently,
        )


__all__ = ["DjangoEmailService"]
