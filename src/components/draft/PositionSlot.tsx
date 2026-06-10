import { Input } from "@/components/ui/input";

interface Props {
  positionLabel: string;
  footballer: string;
  locked: boolean;
  onChange: (value: string) => void;
}

export default function PositionSlot({
  positionLabel,
  footballer,
  locked,
  onChange,
}: Props) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-mono text-muted-foreground w-8 shrink-0 text-right">
        {positionLabel}
      </span>
      <Input
        value={footballer}
        onChange={(e) => onChange(e.target.value)}
        disabled={locked}
        placeholder="Player name..."
        className="h-8 text-sm"
      />
    </div>
  );
}
