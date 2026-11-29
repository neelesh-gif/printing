import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/studio.css";
import { AdminApp } from "./pages/AdminApp";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AdminApp />
  </StrictMode>
);
