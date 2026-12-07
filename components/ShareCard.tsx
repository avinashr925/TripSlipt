"use client";
import { Check, Copy, Share2 } from "lucide-react";
import { useState } from "react";
import { Button, Card } from "./ui";

export function ShareCard({ tripName, code }: { tripName: string; code: string }) {
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/join/${code}`;
  const copy = async (what: "link" | "code") => {
    try {
      await navigator.clipboard.writeText(what === "link" ? link : code);
      setCopied(what); setTimeout(() => setCopied(null), 1500);
    } catch { window.prompt("Copy this:", what === "link" ? link : code); }
  };
  const wa = `https://wa.me/?text=${encodeURIComponent(`Join our trip "${tripName}" on TripSplit: ${link} (code ${code})`)}`;
  return (
    <Card className="space-y-3">
      <div>
        <p className="text-sm font-semibold text-slate-900">Invite people</p>
        <p className="text-xs text-slate-500">Anyone with the link or code can join. Their join time is recorded.</p>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex-1 rounded-xl bg-slate-100 px-3 py-2 text-center font-mono text-xl font-bold tracking-[0.3em] text-indigo-700">{code}</div>
        <Button variant="secondary" onClick={() => copy("code")} aria-label="Copy code">{copied === "code" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => copy("link")}>{copied === "link" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copy link</Button>
        <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700">
          <Share2 className="h-4 w-4" /> WhatsApp
        </a>
      </div>
    </Card>
  );
}
