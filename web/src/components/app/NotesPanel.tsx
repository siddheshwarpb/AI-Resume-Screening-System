import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquarePlus } from "lucide-react";

import { api } from "../../api/client";
import { MotionButton } from "../ui/MotionButton";
import { useToast } from "../ui/Overlays";
import { ErrorBanner, Input, Skeleton } from "../ui/Primitives";

export function NotesPanel({ candidateId }: { candidateId: number }) {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const noteInputId = useId();
  const [note, setNote] = useState("");
  const [author, setAuthor] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);

  const notesQ = useQuery({
    queryKey: ["notes", candidateId],
    queryFn: () => api.listNotes(candidateId),
  });

  const addMut = useMutation({
    mutationFn: () =>
      api.addNote(candidateId, {
        note: note.trim(),
        author: author.trim() ? author.trim() : null,
      }),
    onSuccess: () => {
      setNote("");
      setFormErr(null);
      qc.invalidateQueries({ queryKey: ["notes", candidateId] });
      pushToast("Note added.", "success");
    },
    onError: (err) => {
      pushToast(err instanceof Error ? err.message : "Could not save note.", "error");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = note.trim();
    if (!cleaned) {
      setFormErr("Enter a note before saving.");
      return;
    }
    if (cleaned.length > 2000) {
      setFormErr("Notes cannot exceed 2,000 characters.");
      return;
    }
    setFormErr(null);
    addMut.mutate();
  };

  return (
    <section aria-label="Recruiter notes" className="space-y-4">
      <h3 className="font-display text-sm font-semibold text-ink">Recruiter notes</h3>

      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-panel border border-line bg-surface-1 p-3.5"
      >
        <div className="space-y-1">
          <label htmlFor={noteInputId} className="block text-xs font-medium text-ink">
            Add note
          </label>
          <textarea
            id={noteInputId}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Record interview impressions, calibration notes, or follow-up items…"
            className="w-full rounded-control border border-line bg-canvas p-2.5 text-xs text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
          />
          {formErr && <p className="text-xs text-danger">{formErr}</p>}
        </div>

        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="w-full sm:w-48">
            <Input
              label="Author (optional)"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="e.g. Alex R."
              className="py-1.5 text-xs"
            />
          </div>
          <MotionButton type="submit" variant="app-primary" size="sm" loading={addMut.isPending}>
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            Save note
          </MotionButton>
        </div>
      </form>

      {notesQ.isLoading && <Skeleton className="h-16 w-full" />}
      {notesQ.isError && <ErrorBanner error={notesQ.error} onRetry={() => notesQ.refetch()} />}

      {notesQ.data && notesQ.data.length === 0 && (
        <p className="text-xs text-ink-muted">No notes added for this candidate yet.</p>
      )}

      {notesQ.data && notesQ.data.length > 0 && (
        <ul className="space-y-2">
          {notesQ.data.map((n) => (
            <li
              key={n.id}
              className="rounded-control border border-line bg-surface-1 px-3.5 py-2.5 text-xs space-y-1"
            >
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span className="font-medium text-ink">{n.author || "Recruiter"}</span>
                <span>{new Date(n.created_at).toLocaleString()}</span>
              </div>
              <p className="whitespace-pre-wrap text-ink">{n.note}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
