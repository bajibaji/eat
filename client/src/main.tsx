import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing space root element");
}

/* 点菜、待做、菜谱、记录都读同一份 state：窗口聚焦或网络恢复时顺手刷新一下，
   三台手机之间不会因为一直开着页面而看到过期的单子。 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, refetchOnWindowFocus: true },
  },
});

window.addEventListener("online", () => void queryClient.invalidateQueries({ queryKey: ["state"] }));

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <div className="hatch-space-root">
        <App />
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
