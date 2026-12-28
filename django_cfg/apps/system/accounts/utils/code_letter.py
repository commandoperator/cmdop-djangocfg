"""The words of the letter with the sign-in code, in every language the platform writes in.

They live here and not in a gettext catalogue, so that a project gets them with the package. A project that has a translation of its own (a
catalogue entry of the English subject, a template ``emails/otp_email``) keeps it.
"""

from __future__ import annotations

from dataclasses import dataclass

from django_cfg.apps.system.mailer.locales import DEFAULT_LOCALE, match_supported


@dataclass(frozen=True, slots=True)
class CodeLetter:
    #: Follows the code, which always comes first: a banner on a phone shows the start only. A leading colon joins without a space.
    subject: str
    title: str
    lead: str
    valid: str
    #: For an address that has no account, and for one that has.
    no_account: str
    known: str
    questions: str
    automatic: str


WORDS: dict[str, CodeLetter] = {
    "en": CodeLetter(
        subject="is your {site} sign-in code",
        title="Your login code",
        lead="Use this code to sign in.",
        valid="Expires in {minutes} minutes",
        no_account="If this was not you, do nothing: no account is made.",
        known="If you didn't try to sign in, you can safely ignore this email.",
        questions="Questions? Write to {address}.",
        automatic="This is an automated message, please do not reply.",
    ),
    "ru": CodeLetter(
        subject=": ваш код для входа в {site}",
        title="Код для входа",
        lead="Введите этот код, чтобы войти.",
        valid="Срок действия: {minutes} мин.",
        no_account="Если это не вы, ничего не делайте: аккаунт не появится.",
        known="Если вы не пытались войти, просто не отвечайте на это письмо.",
        questions="Вопросы? Напишите на {address}.",
        automatic="Письмо отправлено автоматически, отвечать на него не нужно.",
    ),
    "de": CodeLetter(
        subject="ist Ihr Anmeldecode für {site}",
        title="Ihr Anmeldecode",
        lead="Geben Sie diesen Code ein, um sich anzumelden.",
        valid="Gültig für {minutes} Min.",
        no_account="Falls Sie das nicht waren, müssen Sie nichts tun: Es wird kein Konto angelegt.",
        known="Falls Sie sich nicht anmelden wollten, können Sie diese E-Mail ignorieren.",
        questions="Fragen? Schreiben Sie an {address}.",
        automatic="Diese Nachricht wurde automatisch gesendet, bitte antworten Sie nicht darauf.",
    ),
    "fr": CodeLetter(
        subject="est votre code de connexion à {site}",
        title="Votre code de connexion",
        lead="Saisissez ce code pour vous connecter.",
        valid="Valable {minutes} min",
        no_account="Si ce n’était pas vous, ne faites rien : aucun compte ne sera créé.",
        known="Si vous n’avez pas essayé de vous connecter, ignorez cet e-mail.",
        questions="Des questions ? Écrivez à {address}.",
        automatic="Ce message est automatique, merci de ne pas y répondre.",
    ),
    "es": CodeLetter(
        subject="es tu código de acceso a {site}",
        title="Tu código de acceso",
        lead="Introduce este código para iniciar sesión.",
        valid="Válido durante {minutes} min",
        no_account="Si no has sido tú, no hagas nada: no se creará ninguna cuenta.",
        known="Si no has intentado iniciar sesión, puedes ignorar este correo.",
        questions="¿Preguntas? Escribe a {address}.",
        automatic="Este mensaje es automático, no respondas a él.",
    ),
    "it": CodeLetter(
        subject="è il tuo codice di accesso a {site}",
        title="Il tuo codice di accesso",
        lead="Inserisci questo codice per accedere.",
        valid="Valido per {minutes} min",
        no_account="Se non sei stato tu, non fare nulla: non verrà creato alcun account.",
        known="Se non hai provato ad accedere, ignora questa email.",
        questions="Domande? Scrivi a {address}.",
        automatic="Questo è un messaggio automatico, non rispondere.",
    ),
    "pt-BR": CodeLetter(
        subject="é seu código de acesso a {site}",
        title="Seu código de acesso",
        lead="Digite este código para entrar.",
        valid="Válido por {minutes} min",
        no_account="Se não foi você, não faça nada: nenhuma conta será criada.",
        known="Se você não tentou entrar, pode ignorar este e-mail.",
        questions="Dúvidas? Escreva para {address}.",
        automatic="Esta é uma mensagem automática, não responda.",
    ),
    "nl": CodeLetter(
        subject="is je inlogcode voor {site}",
        title="Je inlogcode",
        lead="Voer deze code in om in te loggen.",
        valid="Geldig voor {minutes} min.",
        no_account="Was jij dit niet? Doe dan niets: er wordt geen account aangemaakt.",
        known="Heb je niet geprobeerd in te loggen? Dan kun je deze e-mail negeren.",
        questions="Vragen? Schrijf naar {address}.",
        automatic="Dit is een automatisch bericht, je kunt er niet op antwoorden.",
    ),
    "pl": CodeLetter(
        subject=": Twój kod logowania do {site}",
        title="Twój kod logowania",
        lead="Wpisz ten kod, aby się zalogować.",
        valid="Ważny przez {minutes} min",
        no_account="Jeśli to nie Ty, nic nie rób: konto nie zostanie utworzone.",
        known="Jeśli to nie Ty próbujesz się zalogować, zignoruj tę wiadomość.",
        questions="Pytania? Napisz na {address}.",
        automatic="To wiadomość automatyczna, prosimy na nią nie odpowiadać.",
    ),
    "sv": CodeLetter(
        subject="är din inloggningskod till {site}",
        title="Din inloggningskod",
        lead="Ange koden för att logga in.",
        valid="Giltig i {minutes} min",
        no_account="Om det inte var du behöver du inte göra något: inget konto skapas.",
        known="Om du inte försökte logga in kan du bortse från det här mejlet.",
        questions="Frågor? Skriv till {address}.",
        automatic="Det här är ett automatiskt meddelande som inte går att svara på.",
    ),
    "no": CodeLetter(
        subject="er innloggingskoden din til {site}",
        title="Innloggingskoden din",
        lead="Skriv inn koden for å logge inn.",
        valid="Gyldig i {minutes} min",
        no_account="Hvis dette ikke var deg, trenger du ikke gjøre noe: Det opprettes ingen konto.",
        known="Hvis du ikke prøvde å logge inn, kan du se bort fra denne e-posten.",
        questions="Spørsmål? Skriv til {address}.",
        automatic="Dette er en automatisk melding som ikke kan besvares.",
    ),
    "da": CodeLetter(
        subject="er din loginkode til {site}",
        title="Din loginkode",
        lead="Indtast koden for at logge ind.",
        valid="Gyldig i {minutes} min.",
        no_account="Hvis det ikke var dig, skal du ikke gøre noget: Der oprettes ingen konto.",
        known="Hvis du ikke prøvede at logge ind, kan du se bort fra denne e-mail.",
        questions="Spørgsmål? Skriv til {address}.",
        automatic="Dette er en automatisk besked, som ikke kan besvares.",
    ),
    "tr": CodeLetter(
        subject=": {site} giriş kodunuz",
        title="Giriş kodunuz",
        lead="Giriş yapmak için bu kodu girin.",
        valid="{minutes} dakika geçerlidir",
        no_account="Bu siz değilseniz hiçbir şey yapmayın: hesap oluşturulmaz.",
        known="Giriş yapmayı denemediyseniz bu e-postayı dikkate almayın.",
        questions="Sorularınız mı var? {address} adresine yazın.",
        automatic="Bu otomatik bir mesajdır, lütfen yanıtlamayın.",
    ),
    "ar": CodeLetter(
        subject=": رمز تسجيل الدخول إلى {site}",
        title="رمز تسجيل الدخول",
        lead="أدخل هذا الرمز لتسجيل الدخول.",
        valid="صالح لمدة {minutes} دقيقة",
        no_account="إذا لم تكن أنت من طلبه، فلا تفعل شيئًا: لن يُنشأ أي حساب.",
        known="إذا لم تحاول تسجيل الدخول، فيمكنك تجاهل هذه الرسالة.",
        questions="لديك أسئلة؟ اكتب إلى {address}.",
        automatic="هذه رسالة تلقائية، يُرجى عدم الرد عليها.",
    ),
    "ja": CodeLetter(
        subject=": {site} のログインコード",
        title="ログインコード",
        lead="このコードを入力してログインしてください。",
        valid="有効期限：{minutes}分",
        no_account="お心当たりがない場合は、何もする必要はありません。アカウントは作成されません。",
        known="ログインしようとしていない場合は、このメールを無視してください。",
        questions="ご質問は {address} までお寄せください。",
        automatic="このメールは自動送信です。返信はできません。",
    ),
    "ko": CodeLetter(
        subject=": {site} 로그인 코드",
        title="로그인 코드",
        lead="이 코드를 입력하여 로그인하세요.",
        valid="유효 시간: {minutes}분",
        no_account="본인이 요청하지 않았다면 아무것도 하지 않으셔도 됩니다. 계정은 만들어지지 않습니다.",
        known="로그인을 시도하지 않았다면 이 이메일을 무시하세요.",
        questions="궁금한 점은 {address}(으)로 문의하세요.",
        automatic="자동으로 발송된 메일이므로 회신하지 마세요.",
    ),
    "zh": CodeLetter(
        subject=": {site} 登录验证码",
        title="登录验证码",
        lead="输入此验证码即可登录。",
        valid="{minutes} 分钟内有效",
        no_account="如果不是您本人操作，请忽略：不会创建任何账户。",
        known="如果您没有尝试登录，请忽略此邮件。",
        questions="有疑问？请写信至 {address}。",
        automatic="此邮件由系统自动发送，请勿回复。",
    ),
    # Not read by a native reader yet.
    "id": CodeLetter(
        subject=": kode masuk Anda untuk {site}",
        title="Kode masuk Anda",
        lead="Masukkan kode ini untuk masuk.",
        valid="Berlaku {minutes} menit",
        no_account="Jika ini bukan Anda, abaikan saja: tidak ada akun yang dibuat.",
        known="Jika Anda tidak mencoba masuk, abaikan email ini.",
        questions="Ada pertanyaan? Tulis ke {address}.",
        automatic="Ini pesan otomatis, mohon tidak membalas.",
    ),
}


def code_letter(locale: str | None) -> CodeLetter:
    return WORDS[match_supported(locale or "") or DEFAULT_LOCALE]


def after_code(code: str, words: str) -> str:
    """``4829: ваш код`` and ``4829 is your code``."""
    return f"{code}{'' if words.startswith(':') else ' '}{words}"
