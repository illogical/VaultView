import { createBrowserRouter, Navigate } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell.js";
import { EmptyState } from "./components/doc/EmptyState.js";
import { DiffPage } from "./pages/DiffPage.js";
import { EditorPage } from "./pages/EditorPage.js";
import { ViewPage } from "./pages/ViewPage.js";

/**
 * Client routes (SPECIFICATION.md §4.4). The server serves index.html for each
 * of them, so /view?path=… deep-links work. It is a data router because
 * useBlocker, which guards unsaved edits, needs one.
 */
export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="/view" replace /> },
      { path: "view", element: <ViewPage /> },
      { path: "editor", element: <EditorPage /> },
      { path: "diff", element: <DiffPage /> },
      {
        path: "*",
        element: <EmptyState title="Page not found">Use View, Editor or Diff from the top bar.</EmptyState>,
      },
    ],
  },
]);
