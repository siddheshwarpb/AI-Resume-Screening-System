import { useId } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";

import { api } from "../../api/client";
import { SAMPLE_JD } from "../../config";
import { appActions, getAppState } from "../../store/appStore";
import { MotionButton } from "../../components/ui/MotionButton";
import { useToast } from "../../components/ui/Overlays";
import { ErrorBanner } from "../../components/ui/Primitives";

const schema = z.object({
  jd_text: z
    .string()
    .trim()
    .min(20, "Job description must be at least 20 characters.")
    .max(20000, "Job description cannot exceed 20,000 characters."),
});

type FormValues = z.infer<typeof schema>;

export default function NewJobPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const textareaId = useId();
  const errId = `${textareaId}-err`;

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { jd_text: getAppState().jdDraft },
  });

  const jdValue = watch("jd_text") ?? "";

  const createMut = useMutation({
    mutationFn: (values: FormValues) => api.createJob({ jd_text: values.jd_text }),
    onSuccess: (job) => {
      appActions.setJdDraft("");
      qc.invalidateQueries({ queryKey: ["jobs"] });
      pushToast(`Job “${job.role_title}” created.`, "success");
      navigate(`/app/jobs/${job.id}/requirements`);
    },
  });

  const fieldProps = register("jd_text", {
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      appActions.setJdDraft(e.target.value);
    },
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/app" className="text-xs text-ink-muted hover:text-ink">
            ← Back to jobs
          </Link>
          <h1 className="mt-2 font-display text-2xl font-semibold text-ink">
            1. Paste the job description
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Structured requirements (skills, years, education) are extracted so you can verify them
            before scoring candidates.
          </p>
        </div>
        <MotionButton
          type="button"
          variant="app-secondary"
          size="sm"
          onClick={() => {
            setValue("jd_text", SAMPLE_JD, { shouldValidate: true });
            appActions.setJdDraft(SAMPLE_JD);
          }}
        >
          Load sample JD
        </MotionButton>
      </div>

      {createMut.isError && <ErrorBanner error={createMut.error} />}

      <form
        onSubmit={handleSubmit((vals) => createMut.mutate(vals))}
        className="rounded-panel border border-line bg-surface-1 p-5 space-y-4"
        noValidate
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor={textareaId} className="text-xs font-medium text-ink">
              Job description (20 to 20,000 characters)
            </label>
            <span className="text-xs tabular-nums text-ink-muted">
              {jdValue.trim().length.toLocaleString()} / 20,000
            </span>
          </div>
          <textarea
            id={textareaId}
            rows={12}
            aria-invalid={errors.jd_text ? "true" : undefined}
            aria-describedby={errors.jd_text ? errId : undefined}
            placeholder="Paste the full job description including required skills, years of experience, and education…"
            className={`w-full rounded-control border bg-canvas p-3 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none ${
              errors.jd_text ? "border-danger" : "border-line"
            }`}
            {...fieldProps}
          />
          {errors.jd_text && (
            <p id={errId} className="text-xs text-danger">
              {errors.jd_text.message}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-ink-muted">
            Draft text stays in this browser tab until the job is created.
          </p>
          <MotionButton
            type="submit"
            variant="app-primary"
            icon="arrow"
            loading={createMut.isPending}
          >
            {createMut.isPending ? "Extracting requirements…" : "Create job"}
          </MotionButton>
        </div>
      </form>
    </div>
  );
}
