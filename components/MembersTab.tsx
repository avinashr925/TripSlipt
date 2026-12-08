"use client";
import { Settings, ShieldCheck, UserCog } from "lucide-react";
import { useState } from "react";
import { formatDateTime, fromLocalInput, toLocalInput } from "@/lib/format";
import type { MemberDTO } from "@/lib/types";
import { ShareCard } from "./ShareCard";
import { isAdmin, isOpen, useRunner, type TabProps } from "./tabs";
import { Avatar, Badge, Button, Card, ErrorBox, Field, Input, Sheet } from "./ui";

export function MembersTab({ state, act, nowMs }: TabProps) {
  const [manageId, setManageId] = useState<string | null>(null);
  const [profile, setProfile] = useState(false);
  const [settings, setSettings] = useState(false);
  const admin = isAdmin(state);
  const open = isOpen(state);
  const target = state.members.find((m) => m.id === manageId) ?? null;
  const me = state.members.find((m) => m.isMe) ?? state.members[0] ?? null;

  return (
    <div className="space-y-4">
      {open ? (
        <ShareCard tripName={state.trip.name} code={state.trip.joinCode} />
      ) : (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Trip is closed. Reopen it in Summary to edit members or trip dates.</p>
      )}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">People ({state.members.length})</h2>
        <div className="flex gap-2">
          {me && (
            <Button size="sm" variant="secondary" onClick={() => setProfile(true)}>
              <UserCog className="h-4 w-4" aria-hidden="true" /> My profile
            </Button>
          )}
          {admin && open && (
            <Button size="sm" variant="secondary" onClick={() => setSettings(true)}>
              <Settings className="h-4 w-4" aria-hidden="true" /> Trip
            </Button>
          )}
        </div>
      </div>
      <ul className="space-y-2">
        {state.members.map((m) => (
          <li key={m.id}>
            <Card className="flex items-center gap-3 !p-3">
              <Avatar name={m.displayName} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 font-medium">
                  {m.displayName}
                  {m.isMe && <span className="text-xs text-slate-500">(you)</span>}
                  {m.role === "admin" && <Badge tone="indigo"><ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />Admin</Badge>}
                  {m.leftAt ? <Badge tone="red">Left</Badge> : <Badge tone="green">Active</Badge>}
                </p>
                <p className="text-xs text-slate-500">
                  Joined {formatDateTime(m.joinedAt)}{m.leftAt && ` · left ${formatDateTime(m.leftAt)}`}
                </p>
              </div>
              {admin && open && <Button size="sm" variant="ghost" onClick={() => setManageId(m.id)}>Manage</Button>}
            </Card>
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">
        People are only charged for expenses dated from their join time until they leave. An admin can include them in earlier expenses explicitly.
      </p>
      {target && (
        <ManageSheet
          key={`${target.id}-${target.joinedAt}-${target.leftAt ?? ""}-${target.role}`}
          member={target}
          onClose={() => setManageId(null)}
          act={act}
          nowMs={nowMs}
        />
      )}
      {profile && me && <ProfileSheet member={me} onClose={() => setProfile(false)} act={act} />}
      {settings && <TripSheet state={state} onClose={() => setSettings(false)} act={act} />}
    </div>
  );
}

function ManageSheet({
  member,
  onClose,
  act,
  nowMs,
}: {
  member: MemberDTO;
  onClose: () => void;
  act: TabProps["act"];
  nowMs: () => number;
}) {
  const { busy, error, run } = useRunner();
  const [leftAt, setLeftAt] = useState(toLocalInput(member.leftAt ?? nowMs()));
  const [joinedAt, setJoinedAt] = useState(toLocalInput(member.joinedAt));
  const call = (payload: Record<string, unknown>, close = false) =>
    run(async () => {
      await act("updateMember", { memberId: member.id, ...payload });
      if (close) onClose();
    });

  return (
    <Sheet open onClose={onClose} title={`Manage ${member.displayName}`}>
      <div className="space-y-5">
        {error && <ErrorBox message={error} />}
        <section className="space-y-2">
          <p className="text-sm font-semibold">Role</p>
          <Button variant="secondary" loading={busy} onClick={() => void call({ role: member.role === "admin" ? "member" : "admin" })}>
            {member.role === "admin" ? "Make regular member" : "Make admin"}
          </Button>
        </section>
        <section className="space-y-2">
          <p className="text-sm font-semibold">Left the trip?</p>
          <p className="text-xs text-slate-500">They won&apos;t be charged for expenses dated at or after this time.</p>
          <Input type="datetime-local" value={leftAt} onChange={(e) => setLeftAt(e.target.value)} aria-label="Leave date and time" />
          <div className="flex gap-2">
            <Button loading={busy} onClick={() => void call({ leftAt: fromLocalInput(leftAt) })}>
              {member.leftAt ? "Update leave time" : "Mark as left"}
            </Button>
            {member.leftAt && (
              <Button variant="secondary" loading={busy} onClick={() => void call({ leftAt: null })}>
                Mark active again
              </Button>
            )}
          </div>
        </section>
        <section className="space-y-2">
          <p className="text-sm font-semibold">Join time</p>
          <p className="text-xs text-slate-500">Recorded automatically. Correct it only if needed.</p>
          <Input type="datetime-local" value={joinedAt} onChange={(e) => setJoinedAt(e.target.value)} aria-label="Join date and time" />
          <Button variant="secondary" loading={busy} onClick={() => void call({ joinedAt: fromLocalInput(joinedAt) })}>
            Update join time
          </Button>
        </section>
        <section className="space-y-2 border-t border-slate-200 pt-4">
          <Button
            variant="danger"
            loading={busy}
            onClick={() => {
              if (window.confirm(`Remove ${member.displayName}? Only possible if they have no expenses.`)) {
                void run(async () => {
                  await act("removeMember", { memberId: member.id });
                  onClose();
                });
              }
            }}
          >
            Remove from trip
          </Button>
        </section>
      </div>
    </Sheet>
  );
}

function ProfileSheet({ member, onClose, act }: { member: MemberDTO; onClose: () => void; act: TabProps["act"] }) {
  const [name, setName] = useState(member.displayName);
  const [upi, setUpi] = useState(member.upiId ?? "");
  const { busy, error, run } = useRunner();
  return (
    <Sheet open onClose={onClose} title="My profile">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await act("updateProfile", { displayName: name, upiId: upi }); onClose(); }); }}>
        <Field label="Display name"><Input required value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></Field>
        <Field label="UPI ID (optional)" hint="Lets people pay you with one tap when settling.">
          <Input value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@bank" />
        </Field>
        {error && <ErrorBox message={error} />}
        <Button type="submit" size="lg" className="w-full" loading={busy}>Save</Button>
      </form>
    </Sheet>
  );
}

function TripSheet({ state, onClose, act }: { state: TabProps["state"]; onClose: () => void; act: TabProps["act"] }) {
  const [name, setName] = useState(state.trip.name);
  const [start, setStart] = useState(state.trip.startDate);
  const [end, setEnd] = useState(state.trip.endDate);
  const { busy, error, run } = useRunner();
  return (
    <Sheet open onClose={onClose} title="Trip settings">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await act("updateTrip", { name, startDate: start, endDate: end }); onClose(); }); }}>
        <Field label="Trip name"><Input required value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start"><Input type="date" required value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="End"><Input type="date" required min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        </div>
        {error && <ErrorBox message={error} />}
        <Button type="submit" size="lg" className="w-full" loading={busy}>Save</Button>
      </form>
    </Sheet>
  );
}
