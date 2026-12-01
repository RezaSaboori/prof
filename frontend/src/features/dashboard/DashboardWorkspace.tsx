import { useEffect, useState } from "react";
import DashboardPage from "./DashboardPage";
import ProfilePage from "../profile/ProfilePage";
import JobsPage from "../jobs/JobsPage";
const panels = { home: DashboardPage, infos: ProfilePage, jobs: JobsPage };
export default function DashboardWorkspace({
  activeTab,
}: {
  activeTab: string;
}) {
  const [visited, setVisited] = useState<string[]>([activeTab]);
  useEffect(() => {
    setVisited((previous) =>
      previous.includes(activeTab) ? previous : [...previous, activeTab],
    );
    document.title = `${activeTab === "infos" ? "Information" : activeTab === "jobs" ? "Jobs" : "Dashboard"} – Prof`;
  }, [activeTab]);
  return Object.entries(panels).map(([key, Panel]) => (
    <div key={key} hidden={key !== activeTab}>
      {(visited.includes(key) || key === activeTab) && <Panel />}
    </div>
  ));
}
