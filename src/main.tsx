/** Entry point. The site geometry is read first because the 3D scene is built from it. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { loadSite } from "./data/site";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/dock.css";
import "./styles/app.css";

loadSite()
  .catch((e: Error) => console.warn(`The default site is used. ${e.message}`))
  .finally(() => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
