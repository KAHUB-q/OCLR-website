import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en";
import { CaptainStrategy } from "../../src/components/captain-strategy";
import type { CaptainStrategyWorkspace } from "../../src/lib/captain-strategy-model";
import "../../src/app/globals.css";
import "../../src/app/workspace.css";

const { initialStrategy } = window as unknown as {
  initialStrategy: CaptainStrategyWorkspace;
};
createRoot(document.getElementById("root")!).render(
  <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
    <div className="themed-site private-site">
      <CaptainStrategy slug="synthetic" data={initialStrategy} />
    </div>
  </NextIntlClientProvider>,
);
