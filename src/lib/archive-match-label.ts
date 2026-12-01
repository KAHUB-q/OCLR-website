import type { HistoricalArchive } from "./historical-archive";

// S6's 34 published matches in MP room-open order. Keep each number attached
// to its recorded MP ID even when archive rows are filtered, reordered or edited.
const s6Numbers = new Map(
  [
    82845235, 82845405, 82845547, 82930484, 82930784, 82930832, 83303988,
    83393789, 83394664, 83398093, 83398400, 83477715, 83947345, 83950720,
    83950883, 84030371, 84033167, 84102904, 84398168, 84482290, 84483533,
    84554110, 84554459, 84686450, 84896923, 84972689, 85044339, 85172398,
    85439390, 85501582, 85503945, 85546490, 86302764, 86362224,
  ].map((mp, index) => [`mp-${mp}`, `#${String(index + 1).padStart(2, "0")}`]),
);

export function archiveMatchLabel(
  { editionSlug }: Pick<HistoricalArchive, "editionSlug">,
  { id, label }: Pick<HistoricalArchive["matches"][number], "id" | "label">,
) {
  return editionSlug === "s6" ? (s6Numbers.get(id) ?? label) : label;
}
