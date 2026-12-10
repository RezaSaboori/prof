import { useEffect, useState } from "react";
import DashboardPage from "./DashboardPage";
import ProfilePage from "../profile/ProfilePage";
import JobsPage from "../jobs/JobsPage";
import { useSearchRun } from "./useSearchRun";
import { DashboardSearchContext } from "./DashboardSearchContext";
import { useResumeOnboarding } from "./useResumeOnboarding";
export default function DashboardWorkspace({
  activeTab,
  onSelectTab,
}: {
  activeTab: string;
  onSelectTab: (tab: string) => void;
}) {
  const search = useSearchRun();
  const resume = useResumeOnboarding();
  const [visited, setVisited] = useState<string[]>([activeTab]);
  useEffect(() => {
    setVisited((previous) =>
      previous.includes(activeTab) ? previous : [...previous, activeTab],
    );
    document.title = `${activeTab === "infos" ? "Information" : activeTab === "jobs" ? "Jobs" : "Dashboard"} – Prof`;
  }, [activeTab]);
  return (
    <DashboardSearchContext.Provider value={search}>
      {["home", "infos", "jobs"].map((key) => (
        <div key={key} hidden={key !== activeTab}>
          {(visited.includes(key) || key === activeTab) &&
            (key === "home" ? (
              <DashboardPage
                resume={resume}
                active={activeTab === "home"}
                onReview={() => onSelectTab("infos")}
              />
            ) : key === "infos" ? (
              <ProfilePage resume={resume} />
            ) : (
              <JobsPage active={activeTab === "jobs"} />
            ))}
        </div>
      ))}
    </DashboardSearchContext.Provider>
  );
}
