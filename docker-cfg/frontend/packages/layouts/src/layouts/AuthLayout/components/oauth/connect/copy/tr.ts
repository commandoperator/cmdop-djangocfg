import type { OAuthOfferCopy } from './types';

export const tr: OAuthOfferCopy = {
  title: "{provider} bağlansın mı?",
  body: "Bir dahaki sefere tek tıklama yeter. {email} olarak oturum açtınız.",
  connect: "{provider} hesabını bağla",
  notNow: "Şimdi değil",
  code: "Kimlik doğrulama uygulamanızdaki kodu girin.",
  wait: "Kod kabul edilmedi. Az önce bununla oturum açtıysanız sonrakini bekleyin.",
  needsTwoFactor: "{provider} bağlamak için bu hesapta önce iki adımlı doğrulama açılmalı.",
  done: "{name} bağlandı",
  undo: "Geri al",
  next: "Devam et",
  taken: "Bu {provider} hesabı burada zaten başka bir hesaba ait.",
  failed: "{provider} bağlanamadı. Oturumunuz açık; Ayarlar’dan tekrar deneyebilirsiniz.",
};
