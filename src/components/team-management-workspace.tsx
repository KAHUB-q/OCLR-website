"use client";

import { createContext, useSyncExternalStore, type ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { WorkspaceTabs } from "./workspace-tabs";
import styles from "./team-workspace.module.css";

type View = "roster" | "groups" | "schedule";
export const TeamManagementView = createContext<View>("groups");

function currentView(): View {
  if (location.hash === "#groups") return "groups";
  if (location.hash === "#schedule") return "schedule";
  return "roster";
}
function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}
function selectView(view: View) {
  if (currentView() === view) return;
  history.pushState(
    null,
    "",
    view === "roster" ? location.pathname + location.search : "#" + view,
  );
  window.dispatchEvent(new Event("hashchange"));
}

export function TeamManagementWorkspace({
  directory,
  children,
}: {
  directory: ReactNode;
  children: ReactNode;
}) {
  const tr = useAppTranslations();
  const view = useSyncExternalStore(
    subscribe,
    currentView,
    () => "roster" as const,
  );
  return (
    <TeamManagementView value={view}>
      <div className={`team-management-workspace ${styles.workspace}`}>
        <WorkspaceTabs
          id="team-management"
          label="Team management"
          appearance="line"
          value={view}
          onChange={selectView}
          items={[
            { value: "roster", label: tr("Team list"), literal: true },
            { value: "groups", label: tr("Group assignments"), literal: true },
            {
              value: "schedule",
              label: tr("Automatic group schedule"),
              literal: true,
            },
          ]}
        />
        <div
          role="tabpanel"
          id="team-management-panel"
          aria-labelledby={`team-management-${view}`}
        >
          <div hidden={view !== "roster"}>{directory}</div>
          <div hidden={view === "roster"} className={styles.stages}>
            {children}
          </div>
        </div>
      </div>
    </TeamManagementView>
  );
}
