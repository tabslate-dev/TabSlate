import ReactDOM from "react-dom/client";
import { SearchApp } from "./App";
import { syncDocumentLanguage } from "@/store/i18n-store";
import "@/assets/globals.css";

syncDocumentLanguage();

ReactDOM.createRoot(document.getElementById("root")!).render(<SearchApp />);
