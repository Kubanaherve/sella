import { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="sella-list-card flex flex-col items-center text-center py-9 px-5 animate-fade-in">
      <div className="w-11 h-11 rounded-xl bg-primary/10 dark:bg-primary/20 flex items-center justify-center mb-3">
        <Icon className="text-primary" size={20} strokeWidth={2} />
      </div>
      <h3 className="sella-card-title mb-1">{title}</h3>
      <p className="sella-caption max-w-[260px] mb-4">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button className="h-10 px-5 rounded-xl sella-btn-glass-solid" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
