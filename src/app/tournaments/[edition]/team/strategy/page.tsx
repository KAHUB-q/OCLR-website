import { CaptainStrategy } from "@/components/captain-strategy";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { requireUser } from "@/lib/auth/user";
import { captainStrategyWorkspace } from "@/lib/captain-strategy";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return {
    title: tr("Ban/Pick workbench"),
    robots: { index: false, follow: false },
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  return authorizedPage(async () => {
    const { edition } = await params;
    const actor = await requireUser();
    const data = await captainStrategyWorkspace(actor, edition);
    const tr = await getAppTranslations();
    return (
      <>
        <PageHeading
          eyebrow={tr("CAPTAIN WORKSPACE")}
          title={tr("Ban/Pick workbench")}
        />
        <CaptainStrategy key={edition} slug={edition} data={data} />
      </>
    );
  });
}
