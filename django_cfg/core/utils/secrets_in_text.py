"""What a person types by mistake or in good faith, and what must not travel on with their words: passwords, codes, cards, keys.

    without_secrets("my password is hunter2, is lane 4 free?")   # "my password is •••, is lane 4 free?"

A filter and no proof: it knows the words of some languages and the shapes of numbers and keys. In doubt it hides, for whoever reads the
text wants the question and not the number. An e-mail address, a phone number, a price or a date stays.
"""

from __future__ import annotations

import re

HIDDEN = "•••"
#: So much of a text is read; what stands behind it is cut off, never passed on unread.
READ = 4_000

_NAMED = (
    r"pass(?:word|wort|code|phrase|wd)?|pwd|pin(?:[ -]?code)?|otp|cvv2?|cvc2?|(?:security|access|sms|one[ -]time|verification|login|confirmation)[ -]code|code"
    r"|api[ _-]?key|secret|token|парол[ьяею]\w*|код\w{0,2}|пин(?:-?код)?|contrase(?:ñ|n)a|clave|c(?:ó|o)digo|mot de passe|kennwort|senha|has(?:ł|l)o|kod|(?:ş|s)ifre"
    r"|wachtwoord|l(?:ö|o)senord|passord|adgangskode|密码|密碼|验证码|パスワード|暗証番号|認証コード|비밀번호|인증번호|parola|kata sandi|mật khẩu|รหัสผ่าน"
)
#: "password: x", "code = x", "пароль - x", "password is x": whatever comes next. "code 4821": only what holds a digit.
_AFTER_A_NAME = re.compile(rf"(?<!\w)({_NAMED})(\s{{0,3}}(?:[:：=]|[-–—]\s|(?:is|es|est|ist|это|é|は|是|는|은)(?=\s|[:：]))\s{{0,3}}[:：]?\s{{0,3}})(\S{{1,200}})", re.IGNORECASE)
_NUMBER_AFTER_A_NAME = re.compile(rf"(?<!\w)({_NAMED})(\s{{1,3}})(?=\S{{0,40}}\d)(\S{{3,200}})", re.IGNORECASE)
_LINK = re.compile(r"(?:https?://|www\.)\S{1,2000}", re.IGNORECASE)
_KEYS = (
    re.compile(r"-----BEGIN [A-Z ]{3,40}-----.{0,4000}", re.DOTALL),
    re.compile(r"\bbearer\s{1,3}\S{8,}", re.IGNORECASE),
    re.compile(r"\beyJ[\w-]{6,}\.[\w-]{6,}(?:\.[\w-]{0,2000})?"),  # a JWT
    re.compile(r"\b(?:sk|pk|rk|ghp|gho|glpat|xox[a-z]|AKIA|AIza)[-_A-Za-z0-9]{12,}"),
    re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b"),  # an IBAN
    re.compile(r"(?<![\w-])(?=[A-Za-z_]{0,40}\d)(?=\d{0,40}[A-Za-z_])[A-Za-z0-9_]{20,}(?![\w-])"),  # letters and digits in one long piece
    re.compile(r"(?<!\w)[A-Za-z0-9_+=]{40,}(?!\w)"),
)
_DIGITS = re.compile(r"(?<![\d+])\d(?:[ .-]?\d){12,18}(?![\d])")
_ONLY_A_CODE = re.compile(r"\W{0,3}(?:\d[ -]?){4,8}\W{0,3}")


def without_secrets(text: str) -> str:
    """`text` with what looks like a password, a code, a card or a key replaced by dots."""
    text = text[:READ]
    if _ONLY_A_CODE.fullmatch(text):
        return HIDDEN
    text = _LINK.sub(_link, text)
    for pattern in _KEYS:
        text = pattern.sub(HIDDEN, text)
    text = _DIGITS.sub(_card, text)
    text = _AFTER_A_NAME.sub(_named, text)
    return _NUMBER_AFTER_A_NAME.sub(_named, text)


def _named(found: re.Match) -> str:
    value = found[3]
    end = value[len(value.rstrip(".,;!?)»\"'")):] if len(value) > 1 else ""
    return f"{found[1]}{found[2]}{HIDDEN}{end}"


def _link(found: re.Match) -> str:
    """What stands behind "?" or "#" may open something; so may a piece of the path that looks like a key."""
    address = re.split(r"[?#]", found[0], maxsplit=1)
    pieces = [HIDDEN if len(piece) >= 16 and any(char.isdigit() for char in piece) and "-" not in piece else piece for piece in address[0].split("/")]
    return "/".join(pieces) + (f"?{HIDDEN}" if len(address) > 1 else "")


def _card(found: re.Match) -> str:
    """From 16 digits on always; shorter ones may be a phone number, so only with a card's check digit."""
    digits = [int(char) for char in found[0] if char.isdigit()]
    doubled = [digit if at % 2 == 0 else sum(divmod(digit * 2, 10)) for at, digit in enumerate(reversed(digits))]
    return HIDDEN if len(digits) >= 16 or sum(doubled) % 10 == 0 else found[0]


__all__ = ["HIDDEN", "without_secrets"]
