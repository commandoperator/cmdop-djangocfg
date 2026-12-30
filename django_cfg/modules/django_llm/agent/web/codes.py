"""Does a text hold something like a code or a key? Where one stands in a thread, the links of its web pages get no numbers.

A page may hold a thousand links, and which of them an agent follows tells the page's owner ten bits. Two follows are a code of six digits. So this
errs on the side of a code: a number of four digits that is no year and no price counts, whatever stands around it and in whatever language. The price of a
mistake is that the person writes the address of the next page themselves; the price of a miss is their code.
"""

from __future__ import annotations

import re
import unicodedata
from urllib.parse import parse_qsl, unquote, urlsplit

from django_cfg.core.utils.secrets_in_text import READ, without_secrets
from django_cfg.modules.django_llm.agent.chat.page import redact_path, secret_path

from .addresses import found_in, openable
from .source import INVISIBLE

_MONEY = r"(?:[$€£¥₽₴₸₹₩₪฿₺₫₾₼%]|(?:usd|eur|gbp|rub|руб|р\.|грн|kr|zł|zl|tl|chf|jpy|cny|thb|won|円|元|원)(?![^\W\d_]))"
_LETTERS = r"A-Za-z\u00c0-\u024f\u0370-\u03ff\u0400-\u052f"  # of the scripts that part their words: in 验证码是4829 the number stands alone
_FREE = rf"(?<![{_LETTERS}\d])(?<!\d[.,:/])"  # not inside a word, a decimal, a date or a time
_END = rf"(?![{_LETTERS}\d]|[.,:/]\d)"
_NUMBER = re.compile(rf"{_FREE}\d{{4,}}{_END}")
_YEAR = re.compile(r"(?:19|20)\d\d")
_BEFORE_MONEY, _AFTER_MONEY = re.compile(rf"{_MONEY}\s?$", re.IGNORECASE), re.compile(rf"\s?{_MONEY}", re.IGNORECASE)
_SPACED = re.compile(r"(?<![^\W_])(?<!\d[ .,:/-])(?:\d{3}[ -]\d{3}|\d\d \d\d \d\d|\d(?:[ -]\d){3,})(?![^\W_]|[ .,:/-]\d)")  # 123 456, 12 34 56, 1 2 3 4
_TOKEN = re.compile(r"(?<![^\W_])[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*(?![^\W_])")
_RUNS = re.compile(r"[A-Za-z]+|\d+")
_LONG = re.compile(r"[A-Za-z0-9_+/=-]{20,}")
_SLUG = re.compile(r"(?:[a-z]+|\d{1,8})(?:[-_](?:[a-z]+|\d{1,8}))+", re.IGNORECASE)  # the title of an article in its address
_LOGIN = re.compile(r"://[^\s/@]{1,200}@")  # a name and password in an address
# The words for a code, with a value that holds digits near them. Passwords and keys by their names and shapes: `secrets_in_text`.
_CODE = (r"(?:codes?|pin|otp|2fa|cvv2?|cvc2?|tokens?|keys?|secrets?|код[а-я]{0,2}|пин|ключ[а-я]{0,2}|токен[а-я]{0,2}|schlüssel|geheimzahl|clé|clave|código|codigo|codice|chiave|"
         r"chave|kode?|kodu|klucz|anahtar|mã|รหัส|验证码|驗證碼|代码|コード|暗証番号|인증번호|코드)")
_WORD_BEFORE, _WORD_AFTER = r"(?<![^\W\d_])", r"(?![^\W\d_])"
_NEAR = re.compile(rf"{_WORD_BEFORE}{_CODE}{_WORD_AFTER}(?P<near>.{{0,40}})", re.IGNORECASE | re.DOTALL)
_YEAR_BEFORE = re.compile(rf"{_FREE}\d{{4}}{_END}[\W_]{{1,3}}(?:(?:is|was|=|это|мой|моя|es|est|ist|my|the|your|mi|mon|mein)[\W_]{{1,3}}){{0,3}}{_CODE}{_WORD_AFTER}", re.IGNORECASE)  # "2027 is my pin"
_NEAR_SMALL = re.compile(rf"{_WORD_BEFORE}(?:pin|cvv2?|cvc2?|пин|geheimzahl){_WORD_AFTER}\D{{0,20}}\d{{3}}", re.IGNORECASE)
_WITH_DIGITS = re.compile(r"(?:\d[ -]?){4,}|(?=[^\s]*\d[^\s]*\d)(?=[^\s]*[^\W\d_])[^\W_]{4,}|(?=[^\s]*\d)(?=[^\s]*[^\W\d_])\S{8,}")
_ATTACHED = re.compile(rf"{_WORD_BEFORE}(?:pin|otp|код|пин|code)\d{{3,}}", re.IGNORECASE)


def holds_a_code(text: str) -> bool:
    text = INVISIBLE.sub("", unicodedata.normalize("NFKC", (text or "").replace("№", "#")))  # NFKC makes "No" of the sign
    for address in sorted(set(found_in(text)), key=len, reverse=True):
        if _in_address(address):
            return True
        text = text.replace(address, " ")
    return (
        any(_is_code(text, found) for found in _NUMBER.finditer(text))
        or any(found.search(text) for found in (_SPACED, _LOGIN, _NEAR_SMALL, _YEAR_BEFORE, _ATTACHED))
        or _has_a_key(text)
        or any(without_secrets(piece) != piece for piece in (text[at : at + READ] for at in range(0, len(text), READ)))
        or any(map(_is_mixed, _TOKEN.findall(text)))
        or any(_WITH_DIGITS.search(found["near"]) for found in _NEAR.finditer(text))
    )


def _is_code(text: str, found: re.Match) -> bool:
    if _BEFORE_MONEY.search(text[max(0, found.start() - 5) : found.start()]) or _AFTER_MONEY.match(text, found.end()):
        return False
    return not _YEAR.fullmatch(found[0])


def _has_a_key(text: str) -> bool:
    return any(re.search(r"\d", found) and re.search(r"[A-Za-z]", found) and not _SLUG.fullmatch(found) for found in _LONG.findall(text))


def _is_mixed(token: str) -> bool:
    """`A7K9QX`, `AB12-CD34`, `WXYZ-12AB`; not `iPhone15`, `gpt-4o`, `COVID-19`."""
    parts = re.split(r"[-_]", token)
    if any(len(part) >= 5 and len(_RUNS.findall(part)) >= 3 and sum(map(str.isdigit, part)) >= 2 for part in parts):
        return True
    whole = "".join(parts)
    if len(parts) < 2 or len(whole) < 7 or sum(map(str.isdigit, whole)) < 2:
        return False
    return sum(len(_RUNS.findall(part)) > 1 for part in parts) >= 2 or (whole.isupper() and len(_RUNS.findall(whole)) >= 3)


def _in_address(address: str) -> bool:
    """A key in an address, such as a link to set a new password. A plain number is not one: half of all shops have it in the address of a product."""
    try:
        split = urlsplit(openable(address))
        path, values = unquote(split.path), [value for _, value in parse_qsl(split.query)]
    except ValueError:
        return True
    return (secret_path(path) and bool(re.search(r"\d", address))) or _has_a_key(split.netloc) or any(
        redact_path(piece) != piece and not _SLUG.fullmatch(piece) for value in (path, *values, split.fragment) for piece in value.split("/"))


__all__ = ["holds_a_code"]
