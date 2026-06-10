import SessionWizard from "@/components/session/SessionWizard";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

export default function NewSessionPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="border-b px-6 py-4 flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => navigate("/")}>
          <ArrowLeft size={16} className="mr-1" />
          Back
        </Button>
        <h1 className="font-semibold text-lg">New Session</h1>
      </div>
      <div className="flex-1 flex items-center justify-center p-6">
        <SessionWizard />
      </div>
    </div>
  );
}
