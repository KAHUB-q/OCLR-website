import { createTranslator } from "next-intl";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import { appTranslator } from "../i18n/translate";
import type { Locale } from "../i18n/config";

const catalogs = { en, "zh-Hans": hans, "zh-Hant": hant };
export function botTranslator(locale: Locale) {
  const t = createTranslator({ locale, messages: catalogs[locale].ui });
  return appTranslator(
    (key, values) => t(key as keyof typeof en.ui, values),
    locale,
  );
}
