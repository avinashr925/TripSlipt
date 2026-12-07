"use client";
import { Calendar, MapPinned, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonClass, Card, ErrorBox, Field, Input, Button, Spinner } from "@/components/ui";
import { act, api } from "@/lib/client";
import { formatDate } from "@/lib/format";

interface Preview { name: string; origin: string; destination: string; startDate: string; endDate: string; status: string; memberCount: number; memberNames: string[]; alreadyMemberOf: string | null }

export default function JoinPage() {
  const { code: raw } = useParams<{ code: string }>();
  const code = decodeURIComponent(raw ?? "").toUpperCase();
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      try {
        const stored = localStorage.getItem("ts_name") ?? "";
        if (active && stored) setName(stored);
      } catch { /* ignore */ }
    });
    api<Preview>(`/api/preview?code=${encodeURIComponent(code)}`)
      .then((p) => {
        if (!active) return;
        if (p.alreadyMemberOf) router.replace(`/trip/${p.alreadyMemberOf}`);
        else setPreview(p);
      })
      .catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [code, router]);

  const join = async () => {
    setBusy(true); setError(null);
    try {
      try { localStorage.setItem("ts_name", name); } catch { /* ignore */ }
      const { tripId } = await act<{ tripId: string }>("joinTrip", { code, displayName: name });
      router.replace(`/trip/${tripId}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <Link href="/" className="text-sm font-semibold text-slate-500">Trip<span className="text-orange-500">Split</span></Link>
      <h1 className="mt-4 text-2xl font-bold">You&apos;re invited</h1>
      <div className="mt-4 space-y-4">
        {!preview && !error && <Spinner label="Looking up trip…" />}
        {error && (
          <div className="space-y-3">
            <ErrorBox message={error} />
            <Link href="/" className={buttonClass({ variant: "secondary", className: "w-full" })}>Back to home</Link>
          </div>
        )}
        {preview && (
          <>
            <Card className="space-y-2">
              <p className="text-lg font-semibold">{preview.name}</p>
              <p className="flex items-center gap-2 text-sm text-slate-600"><MapPinned className="h-4 w-4" />{preview.origin} → {preview.destination}</p>
              <p className="flex items-center gap-2 text-sm text-slate-600"><Calendar className="h-4 w-4" />{formatDate(preview.startDate)} – {formatDate(preview.endDate)}</p>
              <p className="flex items-center gap-2 text-sm text-slate-600"><Users className="h-4 w-4" />{preview.memberNames.join(", ")}{preview.memberCount > 6 ? ` +${preview.memberCount - 6}` : ""}</p>
            </Card>
            {preview.status === "closed" ? <ErrorBox message="This trip is closed, so new members can't join." /> : (
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); join(); }}>
                <Field label="Your name" hint="Your join time is recorded. You won't be charged for expenses before it."><Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Neha" maxLength={40} /></Field>
                <Button type="submit" size="lg" className="w-full" loading={busy}>Join trip</Button>
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
