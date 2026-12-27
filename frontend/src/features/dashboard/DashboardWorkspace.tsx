import { useEffect, useState, type MutableRefObject } from "react";
import { usePageRevealed } from "@/components/ui/PageLoad";
import DashboardPage from "./DashboardPage";
import ProfilePage, { type ProfileNavigationGuard } from "../profile/ProfilePage";
import JobsPage from "../jobs/JobsPage";
import { useSearchRun } from "./useSearchRun";
import { DashboardSearchContext } from "./DashboardSearchContext";
import { useResumeOnboarding } from "./useResumeOnboarding";
export default function DashboardWorkspace({
  activeTab,
  onSelectTab,
  onReady,
  profileNavigationGuard,
}: {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onReady: () => void;
  profileNavigationGuard: MutableRefObject<ProfileNavigationGuard | undefined>;
}) {
  const search = useSearchRun();
  const resume = useResumeOnboarding(activeTab === "profile");
  const revealed = usePageRevealed();
  const resumePending = resume.resource.pending && !resume.resource.data;
  useEffect(() => {
    if (activeTab === "jobs" || !resumePending) onReady();
  }, [activeTab, onReady, resumePending]);
  const [visited, setVisited] = useState<string[]>([activeTab]);
  useEffect(() => {
    setVisited((previous) =>
      previous.includes(activeTab) ? previous : [...previous, activeTab],
    );
    document.title = `${activeTab === "profile" ? "Profile" : activeTab === "jobs" ? "Jobs" : "Dashboard"} – Prof`;
  }, [activeTab]);
  if (!revealed) return null;
  return (
    <DashboardSearchContext.Provider value={search}>
      {["home", "jobs", "profile"].map((key) => (
        <div key={key} hidden={key !== activeTab}>
          {(visited.includes(key) || key === activeTab) &&
            (key === "home" ? (
              <DashboardPage
                resume={resume}
                active={activeTab === "home"}
                onReview={() => onSelectTab("profile")}
              />
            ) : key === "profile" ? (
              <ProfilePage
                resume={resume}
                active={activeTab === "profile"}
                navigationGuard={profileNavigationGuard}
              />
            ) : (
              <JobsPage active={activeTab === "jobs"} />
            ))}
        </div>
      ))}
    </DashboardSearchContext.Provider>
  );
}
