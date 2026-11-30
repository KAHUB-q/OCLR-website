import { requireUser } from "@/lib/auth/user";
import { apiError, HttpError, readJson, requireSameOrigin } from "@/lib/http";
import { fetchMatchSource, parseMatchId } from "@/lib/osu-matches";
import { practiceImportWrite } from "@/lib/player-workspace-contracts";
import {
  assertDirectPlayerWorkspace,
  playerPracticeWorkspace,
} from "@/lib/player-workspace";
import { matchPracticeScores } from "@/lib/practice-match-import";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ edition: string }> },
) {
  try {
    assertDirectPlayerWorkspace();
    requireSameOrigin(request);
    const actor = await requireUser();
    const { edition } = await params;
    const input = practiceImportWrite.request.safeParse(
      await readJson(request, practiceImportWrite.maxBodyBytes),
    );
    if (!input.success)
      throw new HttpError(
        400,
        "Choose a published pool and an osu! match link or ID.",
      );
    const { poolId, match } = input.data;
    const matchId = parseMatchId(match);
    async function writablePool() {
      const workspace = await playerPracticeWorkspace(actor, edition, poolId);
      if (workspace.readOnly)
        throw new HttpError(409, "This player workspace is read-only.");
      if (!workspace.pool)
        throw new HttpError(404, "Published mappool not found.");
      return workspace.pool;
    }

    await writablePool();
    const source = await fetchMatchSource(matchId);
    if (!source.complete)
      throw new HttpError(
        502,
        "The complete match history is unavailable. Try again.",
      );
    // Publication, eligibility, FM variants and scores may change during pagination.
    const pool = await writablePool();
    const candidates = matchPracticeScores(source, actor.osuId, pool.entries);
    return Response.json(practiceImportWrite.response.parse({ candidates }), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
