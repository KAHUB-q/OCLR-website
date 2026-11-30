import { requireBrowserSession } from "@/lib/auth/user";
import {
  captainStrategyWorkspace,
  saveCaptainStrategy,
} from "@/lib/captain-strategy";
import { captainStrategySelectionSchema } from "@/lib/captain-strategy-model";
import { apiError, HttpError, readJson, requireSameOrigin } from "@/lib/http";
import { revalidateCommittedPath } from "@/lib/next-revalidation";
import { captainStrategyWrite } from "@/lib/player-workspace-contracts";

type Context = { params: Promise<{ edition: string }> };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, { params }: Context) {
  try {
    const actor = await requireBrowserSession();
    const { edition } = await params;
    const query = captainStrategySelectionSchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!query.success) throw new HttpError(400, "Invalid request.");
    return Response.json(
      await captainStrategyWorkspace(actor, edition, query.data),
      { headers },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    requireSameOrigin(request);
    const actor = await requireBrowserSession();
    const { edition } = await params;
    const input = await readJson(request, captainStrategyWrite.maxBodyBytes);
    const result = await saveCaptainStrategy(actor, edition, input);
    revalidateCommittedPath(`/tournaments/${edition}/team/strategy`);
    return Response.json(captainStrategyWrite.response.parse(result), {
      headers,
    });
  } catch (error) {
    return apiError(error);
  }
}
