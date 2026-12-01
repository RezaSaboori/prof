import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  Navigate,
} from "react-router-dom";
import { bootstrap } from "./lib/bootstrap";
import { SiteLayout, RouteError } from "./layouts/SiteLayout";
import { AuthPage } from "./features/auth";
import { Skeleton } from "./components/ui/Skeleton";
import "./styles/globals.css";
import "./styles/theme.css";
import "./styles/motion.css";
import "./styles/components.css";
const Landing = lazy(() => import("./features/landing/LandingPage"));
const Dashboard = lazy(() => import("./features/dashboard/DashboardPage"));
const Profile = lazy(() => import("./features/profile/ProfilePage"));
const Jobs = lazy(() => import("./features/jobs/JobsPage"));
const Showcase = lazy(() => import("./features/Showcase"));
const protectedPage = (page: React.ReactNode) =>
  bootstrap.authenticated ? page : <Navigate to="/auth/login/" replace />;
const router = createBrowserRouter([
  {
    element: <SiteLayout />,
    errorElement: <RouteError />,
    children: [
      { path: "/", element: <Landing /> },
      { path: "/pin/", element: <AuthPage pin /> },
      { path: "/auth/login/", element: <AuthPage /> },
      { path: "/dashboard/", element: protectedPage(<Dashboard />) },
      { path: "/dashboard/infos/", element: protectedPage(<Profile />) },
      { path: "/dashboard/jobs/", element: protectedPage(<Jobs />) },
      ...(bootstrap.showcase
        ? [{ path: "/__components/", element: <Showcase /> }]
        : []),
      {
        path: "*",
        element: (
          <div className="page-content">
            <h1>Page not found</h1>
            <a href="/">Return home</a>
          </div>
        ),
      },
    ],
  },
]);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Suspense
      fallback={
        <div className="page-content">
          <Skeleton />
        </div>
      }
    >
      <RouterProvider router={router} />
    </Suspense>
  </React.StrictMode>,
);
