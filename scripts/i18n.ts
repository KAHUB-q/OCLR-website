/** Extract explicit UI calls and service errors; never harvest organizer content. */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { locales, type Locale } from "../src/i18n/config";

const shards = [..."0123456789abcdef"];
const catalogPath = (locale: Locale, shard: string) =>
  `messages/${locale}/${shard}.json`;

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function shardForKey(key: string) {
  return /^m([a-f0-9])[a-f0-9]{11}$/.exec(key)?.[1] ?? hash(key)[0];
}

export function readCatalog(locale: Locale): Record<string, string> {
  return Object.fromEntries(
    shards.flatMap((shard) => {
      const path = catalogPath(locale, shard);
      const messages = JSON.parse(readFileSync(path, "utf8")) as Record<
        string,
        string
      >;
      return Object.entries(messages).map(([key, message]) => {
        const expected = shardForKey(key);
        if (expected !== shard)
          throw new Error(`${path}: ${key} belongs in ${expected}.json.`);
        return [key, message];
      });
    }),
  );
}

export function sourceMessages() {
  const messages = new Set<string>();
  for (const name of readdirSync(resolve("src"), {
    recursive: true,
  }) as string[]) {
    if (!/\.tsx?$/.test(name)) continue;
    const file = ts.createSourceFile(
      name,
      readFileSync(resolve("src", name), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      name.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const walk = (node: ts.Node) => {
      let value: ts.Node | undefined;
      if (ts.isCallExpression(node) && node.expression.getText(file) === "tr")
        value = node.arguments[0];
      if (
        ts.isNewExpression(node) &&
        ["HttpError", "ApplicationFieldError"].includes(
          node.expression.getText(file),
        )
      )
        value = node.arguments?.[1];
      if (
        ts.isNewExpression(node) &&
        node.expression.getText(file) === "DeveloperApiError"
      )
        value = node.arguments?.[2];
      if (value && ts.isStringLiteral(value)) messages.add(value.text);
      ts.forEachChild(node, walk);
    };
    walk(file);
  }
  return messages;
}
export function extract() {
  const catalogs = {
    en: readCatalog("en"),
    "zh-Hans": readCatalog("zh-Hans"),
    "zh-Hant": readCatalog("zh-Hant"),
  };
  const english = catalogs.en;
  for (const message of sourceMessages()) {
    if (Object.hasOwn(english, message)) continue;
    const key = `m${hash(message).slice(0, 12)}`;
    if (Object.hasOwn(english, key) && english[key] !== message)
      throw new Error("Translation key collision.");
    english[key] = message;
  }
  for (const locale of locales) {
    const ui = catalogs[locale];
    for (const key of Object.keys(english))
      if (!Object.hasOwn(ui, key)) ui[key] = "";
    const parts = Object.fromEntries(
      shards.map((shard) => [shard, {} as Record<string, string>]),
    );
    for (const key of Object.keys(ui).sort())
      parts[shardForKey(key)][key] = ui[key];
    for (const [shard, part] of Object.entries(parts)) {
      const path = catalogPath(locale, shard);
      const contents = `${JSON.stringify(part, null, 2)}\n`;
      if (contents !== readFileSync(path, "utf8"))
        writeFileSync(path, contents);
    }
  }
  console.log(
    "Catalogs synchronized. Fill new empty translations, then run npm run test:i18n.",
  );
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  extract();
