import { BrowserRouter, Routes, Route } from "react-router-dom";
import HomePage from "./pages/HomePage";
import NewSessionPage from "./pages/NewSessionPage";
import DraftPage from "./pages/DraftPage";
import VerdictPage from "./pages/VerdictPage";
import ReplayPage from "./pages/ReplayPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/new" element={<NewSessionPage />} />
        <Route path="/draft" element={<DraftPage />} />
        <Route path="/replay" element={<ReplayPage />} />
        <Route path="/verdict" element={<VerdictPage />} />
      </Routes>
    </BrowserRouter>
  );
}
