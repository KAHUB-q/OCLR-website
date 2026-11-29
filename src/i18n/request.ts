import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { localeCookie, readLocale } from "./config";

const loadMessages = {
  en: () => import("../../messages/en"),
  "zh-Hans": () => import("../../messages/zh-Hans"),
  "zh-Hant": () => import("../../messages/zh-Hant"),
};

export default getRequestConfig(async () => {
  const locale = readLocale(
    (await cookies()).get(localeCookie)?.value,
    (await headers()).get("accept-language"),
  );
  return {
    locale,
    messages: (await loadMessages[locale]()).default,
    timeZone: "UTC",
  };
});
