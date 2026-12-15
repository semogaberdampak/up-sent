import { Loader2 } from 'lucide-react';

export function FullPageSpinner({ label = 'Memuat...' }: { label?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-100 text-slate-600">
      <Loader2 className="h-8 w-8 animate-spin text-brand-700" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function InlineSpinner({ className = 'h-4 w-4' }: { className?: string }) {
  return <Loader2 className={`${className} animate-spin`} />;
}

export function CardSkeleton() {
  return (
    <div className="card space-y-3">
      <div className="skeleton h-4 w-1/3" />
      <div className="skeleton h-8 w-2/3" />
      <div className="skeleton h-12 w-full" />
    </div>
  );
}
