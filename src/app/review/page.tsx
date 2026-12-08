import { Suspense } from 'react';
import { ReviewWorkspace } from '@/components/review/ReviewWorkspace';

export default function ReviewPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto pt-28 pb-16 px-4 sm:px-6 space-y-6 animate-pulse">
          <div className="h-10 w-80 rounded-xl bg-black/[0.06] dark:bg-white/[0.06]" />
          <div className="h-64 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]" />
        </div>
      }
    >
      <ReviewWorkspace />
    </Suspense>
  );
}
