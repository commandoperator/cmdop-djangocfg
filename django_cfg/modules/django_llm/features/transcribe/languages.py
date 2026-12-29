"""ISO 639-1: the two-letter code behind what a browser, a person's choice or a provider calls a language."""

from __future__ import annotations

import unicodedata
from collections import Counter

#: Every ISO 639-1 code with its three-letter ones: some providers answer ``rus`` and not ``ru``.
_TABLE = """
aa:aar ab:abk ae:ave af:afr ak:aka:fat am:amh an:arg ar:ara:arb as:asm av:ava ay:aym:ayr az:aze:azj ba:bak be:bel bg:bul bi:bis bm:bam bn:ben
bo:bod:tib br:bre bs:bos ca:cat ce:che ch:cha co:cos cr:cre:cwd cs:ces:cze cu:chu cv:chv cy:cym:wel da:dan de:deu:ger dv:div dz:adp:dzo ee:ewe
el:ell:gre en:eng eo:epo es:spa et:ekk:est eu:baq:eus fa:fas:per:pes ff:fuc:ful fi:fin fj:fij fo:fao fr:fra:fre fy:fry ga:gle gd:gla gl:glg gn:grn:gug
gu:guj:prp gv:glv ha:hau he:heb hi:hin ho:hmo hr:hrv:scr ht:hat hu:hun hy:arm:hye hz:her ia:ina id:ind ie:ile ig:ibo ii:iii ik:esk:ipk io:ido
is:ice:isl it:ita iu:ike:iku ja:jpn jv:jav ka:geo:kat kg:kng:kon ki:kik kj:kua kk:kaz kl:kal km:khm kn:kan ko:kor kr:kau:knc ks:kas ku:kmr:kur
kv:kom:kpv kw:cor ky:kir la:lat lb:ltz lg:lug li:lim ln:lin lo:lao lt:lit lu:lub lv:lav:lvs mg:mlg:plt mh:mah mi:mao:mri mk:mac:mkd ml:mal
mn:drh:khk:mon mr:mar ms:may:msa:zsm mt:mlt my:bur:mya na:nau nb:nob nd:nde ne:nep:npi ng:ndo nl:dut:nld nn:nno no:nor nr:nbl nv:nav ny:nya oc:oci
oj:ojg:oji om:gaz:orm or:ori:ory os:oss pa:pan pi:pli pl:pol ps:pbu:pus pt:por qu:que:quz rm:roh rn:run ro:mol:ron:rum ru:rus rw:kin sa:cls:san
sc:src:srd sd:snd se:sme sg:sag si:sin sk:slk:slo sl:slv sm:smo sn:sna so:som sq:alb:als:sqi sr:scc:srp ss:ssw st:sot su:sun sv:swe sw:swa:swh ta:tam
te:tel tg:tgk th:tha ti:tir tk:tuk tl:fil:tgl tn:tsn to:ton tr:tur ts:tso tt:tat tw:twi ty:tah ug:uig uk:ukr ur:urd uz:uzb:uzn ve:ven vi:vie vo:vol
wa:wln wo:wol xh:xho yi:ydd:yid yo:yor za:zha:zyb zh:chi:cmn:zho zu:zul
"""
_CODES = {name: row.split(":")[0] for row in _TABLE.split() for name in row.split(":")}
_CODES.update({"iw": "he", "in": "id", "ji": "yi", "jw": "jv"})  # names that were withdrawn and are still sent


def two_letters(tag: str) -> str:
    """``ru-RU``, ``RU`` and ``rus`` are ``ru``; ``""`` for what is no language or has no two-letter code."""
    return _CODES.get(tag.strip().lower().replace("_", "-").split("-")[0], "")


#: The languages that are written in a script which others do not use. A language that stands in no row here is taken for a Latin one or for unknown.
_SCRIPTS = {
    "CYRILLIC": {"ru", "uk", "be", "bg", "sr", "mk", "kk", "ky", "mn", "tg", "tt", "ba", "cv", "ce", "os", "av", "ab", "kv", "cu", "uz", "az", "bs"},
    "HANGUL": {"ko"},
    "HIRAGANA": {"ja"},
    "KATAKANA": {"ja"},
    "CJK": {"zh", "ja", "ko"},
    "GREEK": {"el"},
    "HEBREW": {"he", "yi"},
    "ARABIC": {"ar", "fa", "ur", "ps", "sd", "ug", "ku", "ks", "pa", "az", "kk", "ha", "ms"},
    "THAI": {"th"},
}
#: Never written in Latin letters by a transcriber.
_NOT_LATIN = {"ru", "uk", "be", "bg", "mk", "ko", "ja", "zh", "el", "he", "ar", "fa", "ur", "th"}


def may_be_written(text: str, code: str) -> bool:
    """Can ``text`` be in ``code``, by its letters? Costs nothing and catches the plainest slip: "English", and the text is Cyrillic."""
    letters = Counter(unicodedata.name(char, "?").split()[0] for char in text if char.isalpha())
    if not letters:
        return False
    script, _ = letters.most_common(1)[0]
    if script == "LATIN":
        return code not in _NOT_LATIN
    return script not in _SCRIPTS or code in _SCRIPTS[script]
