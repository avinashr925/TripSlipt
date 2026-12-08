"use client";
import Link from "next/link";
import { Button, ErrorBox } from "@/components/ui";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-16 text-center">
      <ErrorBox
        message={error.message || "Something unexpected went wrong. Please try again."}
        onRetry={reset}
      />
      <div className="flex justify-center gap-2">
        <Button variant="secondary" onClick={reset}>Try again</Button>
        <Link href="/" className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50">
          Back to home
        </Link>
      </div>
    </main>
  );
}
