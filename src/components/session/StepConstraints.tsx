import { useState, KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { X } from "lucide-react";

interface Props {
  tags: string[];
  onTags: (tags: string[]) => void;
  onNext: () => void;
  onBack: () => void;
}

export default function StepConstraints({ tags, onTags, onNext, onBack }: Props) {
  const [input, setInput] = useState("");

  function addTag() {
    const t = input.trim();
    if (t && !tags.includes(t)) {
      onTags([...tags, t]);
    }
    setInput("");
  }

  function removeTag(tag: string) {
    onTags(tags.filter((t) => t !== tag));
  }

  function handleKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      addTag();
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label>Constraints</Label>
        <p className="text-sm text-muted-foreground">
          Add tags that restrict which players can be picked (e.g. "Premier
          League", "Born before 1990"). Press Enter to add.
        </p>
        <div className="flex gap-2">
          <Input
            placeholder="Add a constraint..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKey}
          />
          <Button type="button" variant="outline" onClick={addTag}>
            Add
          </Button>
        </div>
      </div>

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <Badge key={tag} variant="secondary" className="gap-1 pr-1">
              {tag}
              <button
                onClick={() => removeTag(tag)}
                className="ml-1 hover:text-foreground text-muted-foreground"
              >
                <X size={12} />
              </button>
            </Badge>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <Button variant="outline" onClick={onBack} className="flex-1">
          Back
        </Button>
        <Button onClick={onNext} className="flex-1">
          {tags.length === 0 ? "Skip" : "Next"}
        </Button>
      </div>
    </div>
  );
}
