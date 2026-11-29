import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import { syncDocumentLanguage } from "@/store/i18n-store";
import "@/assets/globals.css";

syncDocumentLanguage();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
