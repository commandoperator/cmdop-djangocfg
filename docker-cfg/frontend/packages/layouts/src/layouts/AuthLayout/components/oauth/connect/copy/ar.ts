import type { OAuthOfferCopy } from './types';

export const ar: OAuthOfferCopy = {
  title: "هل تريد ربط {provider}؟",
  body: "في المرة القادمة تكفي ضغطة واحدة. أنت مسجّل الدخول باسم {email}.",
  connect: "ربط {provider}",
  notNow: "ليس الآن",
  code: "أدخل رمزًا من تطبيق المصادقة.",
  wait: "لم يُقبل الرمز. إذا كنت قد سجّلت الدخول به للتو، فانتظر الرمز التالي.",
  needsTwoFactor: "يجب تفعيل المصادقة الثنائية في هذا الحساب أولًا لربط {provider}.",
  done: "تم ربط {name}",
  undo: "تراجع",
  next: "متابعة",
  taken: "حساب {provider} هذا مرتبط بالفعل بحساب آخر هنا.",
  failed: "تعذّر ربط {provider}. أنت مسجّل الدخول ويمكنك المحاولة مجددًا من الإعدادات.",
};
