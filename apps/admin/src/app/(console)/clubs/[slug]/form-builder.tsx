"use client";

import { api, type FormQuestion } from "@nav/contracts";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/overlay";
import { Button, Checkbox, Field, IconButton, InlineError, Input, Select, Textarea } from "@/components/ui";
import { fromLocalInput, toLocalInput } from "@/lib/format";
import { useApiMutation } from "@/lib/query";

const TYPE_LABEL: Record<FormQuestion["type"], string> = {
  short: "Short answer",
  long: "Paragraph",
  choice: "Single choice",
  multi: "Multiple choice",
  url: "Link (URL)",
};

type Q = FormQuestion & { optionsText: string };

let seq = 0;
const newQ = (): Q => ({ id: `q${Date.now().toString(36)}${seq++}`, label: "", type: "short", required: true, optionsText: "" });

export function FormBuilderDialog({ clubId, open, onClose }: { clubId: string; open: boolean; onClose: () => void }) {
  const now = new Date();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [opensAt, setOpensAt] = useState(toLocalInput(now.toISOString()));
  const [closesAt, setClosesAt] = useState(toLocalInput(new Date(now.getTime() + 7 * 86_400_000).toISOString()));
  const [qs, setQs] = useState<Q[]>([{ ...newQ(), label: "Why do you want to join?", type: "long" }]);
  const create = useApiMutation(api.clubs.createForm, {
    invalidate: [api.clubs.get],
    success: "Recruitment form published",
    silent: true,
    onSuccess: () => {
      setTitle("");
      setDescription("");
      setQs([newQ()]);
      onClose();
    },
  });

  const set = (i: number, patch: Partial<Q>) => setQs(qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= qs.length) return;
    const next = [...qs];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setQs(next);
  };
  const needsOptions = (q: Q) => q.type === "choice" || q.type === "multi";
  const opts = (q: Q) => q.optionsText.split("\n").map((s) => s.trim()).filter(Boolean);
  const o = fromLocalInput(opensAt);
  const c = fromLocalInput(closesAt);
  const valid = title.trim() && o && c && c > o && qs.length > 0 && qs.every((q) => q.label.trim() && (!needsOptions(q) || opts(q).length >= 2));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New recruitment form"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!valid}
            onClick={() =>
              o &&
              c &&
              create.mutate({
                id: clubId,
                title: title.trim(),
                description: description.trim() || null,
                opensAt: o,
                closesAt: c,
                questions: qs.map((q) => ({ id: q.id, label: q.label.trim(), type: q.type, required: q.required, ...(needsOptions(q) ? { options: opts(q) } : {}) })),
              })
            }
          >
            Publish form
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <InlineError error={create.error} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Title" className="col-span-2" required><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Core team recruitment 2026" /></Field>
          <Field label="Intro" className="col-span-2"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-16" /></Field>
          <Field label="Opens (IST)" required><Input type="datetime-local" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} /></Field>
          <Field label="Closes (IST)" required error={o && c && c <= o ? "Must close after it opens" : null}><Input type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} /></Field>
        </div>
        <div>
          <div className="mb-2 text-[13px] font-medium">Questions</div>
          <ol className="flex flex-col gap-2.5">
            {qs.map((q, i) => (
              <li key={q.id} className="rounded-[10px] border border-border p-3">
                <div className="flex items-start gap-2">
                  <span className="mt-2 w-5 text-[12px] text-muted tabular-nums">{i + 1}.</span>
                  <div className="grid flex-1 grid-cols-[minmax(0,1fr)_170px] gap-2">
                    <Input value={q.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Question" aria-label={`Question ${i + 1}`} />
                    <Select value={q.type} onChange={(e) => set(i, { type: e.target.value as Q["type"] })} aria-label="Answer type">
                      {(Object.keys(TYPE_LABEL) as Q["type"][]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
                    </Select>
                    {needsOptions(q) && (
                      <Textarea className="col-span-2 min-h-20 text-[13px]" value={q.optionsText} onChange={(e) => set(i, { optionsText: e.target.value })} placeholder={"One option per line\nWeb development\nCompetitive programming"} />
                    )}
                    <div className="col-span-2"><Checkbox checked={q.required} onChange={(v) => set(i, { required: v })} label="Required" /></div>
                  </div>
                  <div className="flex flex-col">
                    <IconButton icon={ArrowUp} label="Move up" onClick={() => move(i, -1)} disabled={i === 0} />
                    <IconButton icon={ArrowDown} label="Move down" onClick={() => move(i, 1)} disabled={i === qs.length - 1} />
                    <IconButton icon={Trash2} label="Delete question" onClick={() => setQs(qs.filter((_, j) => j !== i))} disabled={qs.length === 1} />
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <Button className="mt-2" size="sm" icon={Plus} onClick={() => setQs([...qs, newQ()])} disabled={qs.length >= 30}>
            Add question
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
