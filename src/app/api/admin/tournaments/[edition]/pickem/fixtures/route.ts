import {
  pickemAdminActor,
  pickemBody,
  pickemResponse,
} from "@/app/api/_shared/pickem-http";
import { bulkOpenPickemFixtures } from "@/lib/pickem";
import { bulkOpenPickemWindowsWrite } from "@/lib/pickem-write-contracts";

export function POST(
  request: Request,
  { params }: RouteContext<"/api/admin/tournaments/[edition]/pickem/fixtures">,
) {
  return pickemResponse(async () => {
    const { edition } = await params;
    const actor = await pickemAdminActor(edition);
    const body = await pickemBody(
      request,
      bulkOpenPickemWindowsWrite.request,
      bulkOpenPickemWindowsWrite.maxBodyBytes,
    );
    return bulkOpenPickemFixtures(edition, actor, body);
  });
}
