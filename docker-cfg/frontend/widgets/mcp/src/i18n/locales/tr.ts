import type { McpCopy } from '../types';

export const tr: McpCopy = {
  consent: {
    expired: "Bu isteğin süresi doldu. Bağlantıyı asistanınızdan yeniden başlatın.",
    unreachable: "Sunucuya ulaşılamadı. Birazdan tekrar deneyin.",
    failed: "Bir şeyler ters gitti. Tekrar deneyin.",
    connecting: "{client} bağlanıyor…",
    connected: "{client} bağlandı. Asistanınıza dönülüyor…",
    unknownClient: "Bir yapay zekâ asistanı",
    title: "Bir yapay zekâ asistanı hesabınıza bağlansın mı?",
    destination: "Erişim {host} adresine gönderilecek",
    unknownDestination: "Erişimi alacak adres gösterilemiyor. Yalnızca bu bağlantıyı az önce kendiniz başlattıysanız izin verin.",
    client: "Asistan kendini “{client}” olarak tanıtıyor.",
    loopback: "Bu adres kendi bilgisayarınızda. Yalnızca bağlantıyı orada kendiniz başlattıysanız izin verin.",
    allow: "İzin ver",
    cancel: "İptal",
    denied: "İptal edildi. Asistanınıza dönülüyor…",
  },
  setup: {
    button: "Ajanınızı {name} ile bağlayın",
    tooltip: "Yapay zekâ ajanınız için bir kurulum istemi kopyalar",
    tooltipSignedIn: "Ajanınızı hesabınıza bağlayan tek kullanımlık bir kod kopyalar",
    copied: "Kopyalandı · ajanınızın sohbetine yapıştırın",
    copyFailed: "Kopyalama engellendi. Bu satırı kopyalayıp ajanınızın sohbetine yapıştırın:",
    prompt: "Beni {name} için kurmak üzere uygun talimatları al ve uygula: {url}",
    dismiss: "Gizle",
  },
};
