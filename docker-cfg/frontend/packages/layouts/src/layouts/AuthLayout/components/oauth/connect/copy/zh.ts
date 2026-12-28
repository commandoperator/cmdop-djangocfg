import type { OAuthOfferCopy } from './types';

export const zh: OAuthOfferCopy = {
  title: "要关联 {provider} 吗？",
  body: "下次只需点击一下即可登录。你当前以 {email} 登录。",
  connect: "关联 {provider}",
  notNow: "暂不",
  code: "请输入身份验证器应用中的验证码。",
  wait: "验证码未被接受。如果你刚用它登录，请等待下一个。",
  needsTwoFactor: "此账户需先开启双重验证，才能关联 {provider}。",
  done: "已关联 {name}",
  undo: "撤销",
  next: "继续",
  taken: "该 {provider} 账户已关联到本站的其他账户。",
  failed: "无法关联 {provider}。你已登录，可以在设置中重试。",
};
