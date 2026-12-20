"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDown, ArrowUp, CircleCheck, ImagePlus, Pencil, Plus, Sparkles, Trash2, Video } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { useSupabase } from "@/components/providers";
import { DialogActions } from "@/components/admin/dialog-actions";
import { FormCheckbox, FormInput, FormSelect, FormTextarea } from "@/components/admin/form-fields";
import { IconButton } from "@/components/admin/icon-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { friendlyError } from "@/lib/errors";
import { useRequiredSession } from "@/lib/session";
import { signedMediaUrl, uploadTrainingFile } from "@/lib/storage-upload";

import { guideOf, stepKey, type Criterion, type ModuleActions, type ModuleDetail, type PracticalGuide } from "../api";

/**
 * Practical test: how the trainee films it (recording guide) and the rubric
 * the mentor scores. Rubric lines can also be checked by the AI (trial): it
 * looks at the part of the video for the line's step and suggests pass, redo
 * or not sure to the mentor; it never scores (PRD T3).
 */
export function RubricEditor({ d, actions, editable }: { d: ModuleDetail; actions: ModuleActions; editable: boolean }) {
  const t = useTranslations("modules.builder");
  const tc = useTranslations("common");
  const [editing, setEditing] = useState<Criterion | "new" | null>(null);
  const [editingGuide, setEditingGuide] = useState(false);
  const guide = guideOf(d);
  const steps = guide?.steps ?? [];

  return (
    <div className="space-y-4">
      {(d.rubric.length > 0 || guide) && (
        <GuideSummary guide={guide} editable={editable} onEdit={() => setEditingGuide(true)} />
      )}
      <div className="space-y-2">
        <p className="text-muted-foreground text-sm">
          {d.rubric.length === 0 ? t("noRubric") : t("rubricSummary", { count: d.rubric.length })}
        </p>
        <div className="divide-y">
          {d.rubric.map((r) => (
            <div key={r.id} className="flex items-start gap-3 py-2.5">
              <CircleCheck className="text-primary mt-0.5 size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{r.title}</p>
                {r.description && <p className="text-muted-foreground text-[13px]">{r.description}</p>}
                {r.ai_check_enabled && (
                  <p className="text-primary mt-1 flex items-center gap-1 text-[12px] font-semibold">
                    <Sparkles className="size-3.5" />
                    {t(r.ai_check_kind === "movement" ? "aiOnLineMovement" : "aiOnLine", {
                      step: steps.find((s) => s.key === r.ai_step)?.title ?? t("wholeVideo"),
                    })}
                  </p>
                )}
              </div>
              {editable && (
                <>
                  <IconButton label={tc("edit")} onClick={() => setEditing(r)}>
                    <Pencil />
                  </IconButton>
                  <IconButton label={tc("delete")} danger onClick={() => actions.deleteCriterion.mutate(r.id)}>
                    <Trash2 />
                  </IconButton>
                </>
              )}
            </div>
          ))}
        </div>
        {editable && (
          <Button variant="outline" className="h-10" onClick={() => setEditing("new")}>
            <Plus /> {t("addCriterion")}
          </Button>
        )}
      </div>
      {editing && (
        <CriterionDialog
          criterion={editing === "new" ? null : editing}
          guide={guide}
          actions={actions}
          onClose={() => setEditing(null)}
        />
      )}
      {editingGuide && <GuideDialog guide={guide} actions={actions} onClose={() => setEditingGuide(false)} />}
    </div>
  );
}

function GuideSummary({ guide, editable, onEdit }: { guide: PracticalGuide | null; editable: boolean; onEdit: () => void }) {
  const t = useTranslations("modules.builder");
  const supabase = useSupabase();
  const steps = guide?.steps ?? [];
  return (
    <div className="bg-muted/40 rounded-lg border p-3">
      <div className="flex items-start gap-3">
        <Video className="text-primary mt-0.5 size-5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold">{t("recordingGuide")}</p>
          {!guide ? (
            <p className="text-muted-foreground text-[13px]">{t("noGuide")}</p>
          ) : (
            <>
              {guide.setup && <p className="text-[13px]">{guide.setup}</p>}
              {steps.length > 0 && (
                <ol className="text-muted-foreground list-decimal pl-5 text-[13px]">
                  {steps.map((s) => (
                    <li key={s.key}>{s.title}</li>
                  ))}
                </ol>
              )}
              <p className="text-muted-foreground text-[12px]">
                {t("guideLength", { min: guide.min_seconds ?? 0, max: guide.max_seconds ?? 300 })}
                {guide.example_media_id && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      className="text-primary underline-offset-2 hover:underline"
                      onClick={async () => window.open(await signedMediaUrl(supabase, guide.example_media_id!), "_blank", "noopener")}
                    >
                      {t("examplePhoto")}
                    </button>
                  </>
                )}
              </p>
            </>
          )}
        </div>
        {editable && (
          <IconButton label={t("editGuide")} onClick={onEdit}>
            <Pencil />
          </IconButton>
        )}
      </div>
    </div>
  );
}

function GuideDialog({ guide, actions, onClose }: { guide: PracticalGuide | null; actions: ModuleActions; onClose: () => void }) {
  const t = useTranslations("modules.builder");
  const tc = useTranslations("common");
  const supabase = useSupabase();
  const me = useRequiredSession().profile.id;
  const [photo, setPhoto] = useState<File | null>(null);
  const [keepPhoto, setKeepPhoto] = useState(Boolean(guide?.example_media_id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const schema = z
    .object({
      setup: z.string().trim(),
      steps: z.array(z.object({ key: z.string(), title: z.string().trim().min(1), cue: z.string().trim().max(120), hint: z.string().trim() })).max(10),
      min_seconds: z.coerce.number().int().min(0).max(600),
      max_seconds: z.coerce.number().int().min(10).max(1800),
    })
    .refine((v) => v.max_seconds > v.min_seconds, { path: ["max_seconds"], message: t("maxAboveMin") });
  type Values = z.input<typeof schema>;
  const form = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      setup: guide?.setup ?? "",
      steps: (guide?.steps ?? []).map((s) => ({ key: s.key, title: s.title, cue: s.cue ?? "", hint: s.hint ?? "" })),
      min_seconds: guide?.min_seconds ?? 10,
      max_seconds: guide?.max_seconds ?? 300,
    },
  });
  const steps = useFieldArray({ control: form.control, name: "steps" });

  const submit = form.handleSubmit(async (v) => {
    setBusy(true);
    setError(null);
    try {
      const example = photo
        ? await uploadTrainingFile(supabase, photo, "training_image", me)
        : keepPhoto
          ? (guide?.example_media_id ?? null)
          : null;
      // Existing steps keep their key (rubric lines point at it); new ones get one from the title.
      const taken = new Set(v.steps.map((s) => s.key).filter(Boolean));
      const out: PracticalGuide = {
        setup: v.setup || null,
        example_media_id: example,
        steps: v.steps.map((s) => {
          const key = s.key || stepKey(s.title, taken);
          taken.add(key);
          return { key, title: s.title, cue: s.cue || null, hint: s.hint || null };
        }),
        min_seconds: v.min_seconds,
        max_seconds: v.max_seconds,
      };
      const empty = !out.setup && !out.example_media_id && out.steps!.length === 0;
      await actions.saveGuide.mutateAsync(empty ? null : out);
      onClose();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t("recordingGuide")}</DialogTitle>
          </DialogHeader>
          <FormTextarea
            control={form.control}
            name="setup"
            label={t("guideSetup")}
            description={t("guideSetupHint")}
            rows={3}
          />
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("examplePhoto")}</p>
            {keepPhoto && !photo ? (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">{t("examplePhotoKept")}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setKeepPhoto(false)}>
                  {tc("delete")}
                </Button>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <ImagePlus className="text-muted-foreground size-4" />
                <Input type="file" accept="image/*" className="h-9" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
              </label>
            )}
            <FieldDescription>{t("examplePhotoHint")}</FieldDescription>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("guideSteps")}</p>
            <FieldDescription>{t("guideStepsHint")}</FieldDescription>
            {steps.fields.map((f, i) => (
              <div key={f.id} className="flex items-start gap-2 rounded-md border p-2">
                <span className="text-muted-foreground mt-2.5 w-5 text-sm">{i + 1}.</span>
                <div className="flex-1 space-y-2">
                  <FormInput control={form.control} name={`steps.${i}.title`} label={t("stepTitle")} placeholder={t("stepTitlePlaceholder")} />
                  <FormInput
                    control={form.control}
                    name={`steps.${i}.cue`}
                    label={t("stepCue")}
                    description={t("stepCueHint")}
                    maxLength={120}
                  />
                  <FormTextarea control={form.control} name={`steps.${i}.hint`} label={t("stepHint")} rows={3} />
                </div>
                <div className="flex flex-col">
                  <IconButton label={t("moveUp")} disabled={i === 0} onClick={() => steps.move(i, i - 1)}>
                    <ArrowUp />
                  </IconButton>
                  <IconButton label={t("moveDown")} disabled={i === steps.fields.length - 1} onClick={() => steps.move(i, i + 1)}>
                    <ArrowDown />
                  </IconButton>
                  <IconButton label={tc("delete")} danger onClick={() => steps.remove(i)}>
                    <Trash2 />
                  </IconButton>
                </div>
              </div>
            ))}
            {steps.fields.length < 10 && (
              <Button type="button" variant="outline" className="h-9" onClick={() => steps.append({ key: "", title: "", cue: "", hint: "" })}>
                <Plus /> {t("addStep")}
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormInput control={form.control} name="min_seconds" label={t("minSeconds")} type="number" inputMode="numeric" />
            <FormInput control={form.control} name="max_seconds" label={t("maxSeconds")} type="number" inputMode="numeric" />
          </div>
          {error && <p className="text-destructive text-sm">{error}</p>}
          <DialogActions busy={busy} onCancel={onClose} save={tc("save")} cancel={tc("cancel")} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CriterionDialog({
  criterion,
  guide,
  actions,
  onClose,
}: {
  criterion: Criterion | null;
  guide: PracticalGuide | null;
  actions: ModuleActions;
  onClose: () => void;
}) {
  const t = useTranslations("modules.builder");
  const tc = useTranslations("common");
  const schema = z
    .object({
      title: z.string().trim().min(1),
      description: z.string().trim(),
      ai_check_enabled: z.boolean(),
      ai_check_kind: z.enum(["still", "movement"]),
      ai_criteria: z.string().trim(),
      ai_step: z.string().nullable(),
    })
    .refine((v) => !v.ai_check_enabled || v.ai_criteria.length > 0, { path: ["ai_criteria"], message: t("aiCriteriaRequired") });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: criterion?.title ?? "",
      description: criterion?.description ?? "",
      ai_check_enabled: criterion?.ai_check_enabled ?? false,
      ai_check_kind: criterion?.ai_check_kind === "movement" ? "movement" : "still",
      ai_criteria: criterion?.ai_criteria ?? "",
      ai_step: criterion?.ai_step ?? null,
    },
  });
  const aiOn = useWatch({ control: form.control, name: "ai_check_enabled" });
  const kind = useWatch({ control: form.control, name: "ai_check_kind" });
  const submit = form.handleSubmit(async (v) => {
    await actions.saveCriterion.mutateAsync({
      id: criterion?.id,
      title: v.title,
      description: v.description || null,
      ai_check_enabled: v.ai_check_enabled,
      ai_check_kind: v.ai_check_kind,
      ai_criteria: v.ai_criteria || null,
      ai_step: v.ai_check_enabled ? v.ai_step : null,
    });
    onClose();
  });
  const stepOptions = [{ value: null, label: t("wholeVideo") }, ...(guide?.steps ?? []).map((s) => ({ value: s.key, label: s.title }))];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{criterion ? t("editCriterion") : t("addCriterion")}</DialogTitle>
          </DialogHeader>
          <FormInput control={form.control} name="title" label={t("criterion")} placeholder={t("criterionPlaceholder")} autoFocus />
          <FormTextarea control={form.control} name="description" label={t("criterionHow")} rows={2} />
          <div className="space-y-3 rounded-md border p-3">
            <FormCheckbox control={form.control} name="ai_check_enabled" label={t("aiCheckLine")} />
            <FieldDescription>{t("aiCheckLineHint")}</FieldDescription>
            {aiOn && (
              <>
                <FormSelect
                  control={form.control}
                  name="ai_check_kind"
                  label={t("aiKind")}
                  description={t(kind === "movement" ? "aiKindMovementHint" : "aiKindStillHint")}
                  options={[
                    { value: "still", label: t("aiKindStill") },
                    { value: "movement", label: t("aiKindMovement") },
                  ]}
                />
                <FormTextarea
                  control={form.control}
                  name="ai_criteria"
                  label={t("aiCriteria")}
                  description={t("aiCriteriaHint")}
                  rows={3}
                />
                <FormSelect control={form.control} name="ai_step" label={t("aiStep")} description={t("aiStepHint")} options={stepOptions} />
              </>
            )}
          </div>
          <DialogActions busy={actions.saveCriterion.isPending} onCancel={onClose} save={tc("save")} cancel={tc("cancel")} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
