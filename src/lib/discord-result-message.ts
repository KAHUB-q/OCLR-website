import { createTranslator } from "next-intl";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import type { Locale } from "../i18n/config";
import { appTranslator } from "../i18n/translate";
import type { PublicFixture } from "./public-competition";

const catalogs = { en: en.ui, "zh-Hans": hans.ui, "zh-Hant": hant.ui };

function discordTranslator(locale: Locale) {
  const native = createTranslator({ locale, messages: catalogs[locale] });
  return appTranslator(
    (key, values) => native(key as keyof typeof en.ui, values),
    locale,
  );
}

const proposalColor = 0x7951ae;

export function discordResultTestMessage(
  locale: Locale,
  edition: string,
  kind: "result" | "proposal" = "result",
) {
  const tr = discordTranslator(locale);
  return {
    allowed_mentions: { parse: [] },
    embeds: [
      {
        ...(kind === "proposal" && { color: proposalColor }),
        title:
          kind === "proposal"
            ? tr("Test reschedule notification")
            : tr("Test match result notification"),
        description: tr(
          "This test confirms the Discord destination for {edition}.",
          { edition: plain(edition, 80) },
        ),
      },
    ],
  };
}

const plain = (text: string, max: number) =>
  Array.from(text.replace(/[\s\p{Cc}]+/gu, " ").trim())
    .slice(0, max)
    .join("")
    .replace(/[\\`*_~|[\]<>()]/g, "\\$&");

export function discordScheduleMessage(input: {
  origin: string;
  slug: string;
  locale: Locale;
  editionName: string;
  roundName: string;
  fixtureLabel: string;
  home: string;
  away: string;
  actingTeam: string;
  accepted: boolean;
  recipientUid: string | null;
  official: string;
  times: string[];
}) {
  const {
    origin,
    slug,
    locale,
    editionName,
    roundName,
    fixtureLabel,
    home,
    away,
    actingTeam,
    accepted,
    recipientUid,
    official,
    times,
  } = input;
  const tr = discordTranslator(locale);
  const timestamp = (iso: string) =>
    `<t:${Math.floor(Date.parse(iso) / 1000)}:F>`;
  return {
    ...(recipientUid && { content: `<@${recipientUid}>` }),
    allowed_mentions: {
      parse: [],
      ...(recipientUid && { users: [recipientUid] }),
    },
    embeds: [
      {
        title: accepted
          ? tr("Captains agreed on a match time")
          : tr("Match reschedule proposed"),
        url: new URL(
          `/tournaments/${encodeURIComponent(slug)}/schedule/requests`,
          origin,
        ).href,
        color: accepted ? 0x287969 : proposalColor,
        author: { name: plain(editionName, 80) },
        description: [
          [plain(roundName, 60), plain(fixtureLabel, 45)].join(" · "),
          `**${plain(home, 70)} vs ${plain(away, 70)}**`,
          accepted
            ? tr(
                "{team} accepted the proposed time and submitted it for staff review.",
                { team: plain(actingTeam, 70) },
              )
            : tr(
                "{team} proposed new match times. The official start still applies.",
                { team: plain(actingTeam, 70) },
              ),
        ].join("\n"),
        fields: [
          {
            name: accepted ? tr("Original start") : tr("Official start"),
            value: timestamp(official),
          },
          {
            name: accepted ? tr("Agreed start") : tr("Proposed start times"),
            value: times.map(timestamp).join("\n"),
          },
        ],
      },
    ],
  };
}

export function discordResultMessage({
  origin,
  locale,
  slug,
  fixtureId,
  editionName,
  fixture,
  correcting,
}: {
  origin: string;
  locale: Locale;
  slug: string;
  fixtureId: string;
  editionName?: string;
  fixture?: PublicFixture;
  correcting: boolean;
}) {
  const tr = discordTranslator(locale);
  const url = new URL(
    `/tournaments/${encodeURIComponent(slug)}/matches/${encodeURIComponent(fixtureId)}`,
    origin,
  ).href;
  const allowed_mentions = { parse: [] as string[] };
  const result = fixture?.result;
  if (!result || !fixture?.home.team || !fixture.away.team)
    return {
      allowed_mentions,
      embeds: [{ title: tr("Match result withdrawn"), url }],
    };

  const red = plain(fixture.home.team.name, 70);
  const blue = plain(fixture.away.team.name, 70);
  const title = correcting
    ? tr("Corrected match result")
    : tr("Published match result");
  const outcome = result.draw
    ? tr("Draw")
    : result.winnerTeamId === fixture.home.team.id
      ? `${tr("Winner")} · ${red}`
      : result.winnerTeamId === fixture.away.team.id
        ? `${tr("Winner")} · ${blue}`
        : null;
  return {
    allowed_mentions,
    embeds: [
      {
        title,
        url,
        description: [
          [
            editionName && plain(editionName, 80),
            plain(fixture.roundName, 60),
            plain(fixture.label, 45),
          ]
            .filter(Boolean)
            .join(" · "),
          `**${red} ${result.homeWins}–${result.awayWins} ${blue}**`,
          outcome,
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ],
  };
}
