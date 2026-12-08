"use client";
import Link from "next/link";
import { Button, buttonClass, ErrorBox } from "@/components/ui";

export default function TripError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-16 text-center">
      <ErrorBox message="Could not display this trip right now. Your data is safe." onRetry={reset} />
      <div className="flex justify-center gap-2">
        <Button variant="secondary" onClick={reset}>Reload view</Button>
        <Link href="/" className={buttonClass({ variant: "secondary" })}>Back to home</Link>
      </div>
    </main>
  );
}
