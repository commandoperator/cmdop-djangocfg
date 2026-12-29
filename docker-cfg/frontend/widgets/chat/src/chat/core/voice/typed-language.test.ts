import { describe, expect, it } from "vitest";

import { languageOfScript } from "./typed-language";

describe("the language of a typed text, by its script", () => {
  it.each([
    ["배송은 얼마나 걸리나요?", "ko"],
    ["Galaxy S23 케이스 있나요 추천해주세요", "ko"],
    ["この商品の送料はいくらですか", "ja"],
    ["请问这个商品的运费是多少", "zh"],
    ["Πόσο κοστίζει η αποστολή;", "el"],
    ["ราคาเท่าไหร่ครับ", "th"],
    ["Сколько стоит доставка?", "ru"],
    ["Мы ищем квартиру в центре и гараж", "ru"],
    ["Скільки коштує доставка їжі?", "uk"],
    ["Ђорђе, колико кошта достава?", "sr"],
  ])("%s is %s", (text, language) => {
    expect(languageOfScript(text)).toBe(language);
  });

  it.each([
    ["Latin", "Wie lange dauert die Lieferung?"],
    ["a short word", "ok"],
    ["a Korean name in an English sentence", "I would like to write to 김철수 about the delivery"],
    ["Bulgarian", "Колко струва доставката до София?"],
    ["Kyrgyz without its own letters", "Салам, кандайсыз, жакшысызбы"],
    ["Kazakh", "Сәлем, жеткізу қанша тұрады?"],
    ["Belarusian", "Колькі каштуе дастаўка ў Мінск і ці ёсць зніжкі?"],
    ["a Russian name", "Екатерина Иванова"],
    ["Arabic script", "كم تكلفة التوصيل من فضلك"],
    ["Devanagari", "डिलीवरी में कितना समय लगता है"],
    ["four Chinese characters, which may be Japanese", "東京大学"],
    ["an address", "https://example.com/приветствие"],
    ["nothing", "123 !!"],
  ])("says nothing about %s", (_name, text) => {
    expect(languageOfScript(text)).toBeUndefined();
  });
});
