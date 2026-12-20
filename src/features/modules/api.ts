"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useSupabase } from "@/components/providers";
import type { Enums, Json } from "@/lib/database.types";
import { friendlyError, unwrap } from "@/lib/errors";
import { useRequiredSession } from "@/lib/session";

/**
 * Learning modules (PRD T1-T5). A module is a stable identity; its content
 * lives in numbered versions: draft -> published (one at a time) -> retired.
 * Anyone with module.author creates, edits, deletes and publishes drafts
 * (asah-be 20261215000000_direct_module_publish.sql: no review step).
 * in_review / changes_requested only exist on versions from before that.
 */
export const moduleKeys = {
  all: ["modules"] as const,
  one: (id: string) => ["modules", id] as const,
};

export function useModules() {
  const supabase = useSupabase();
  return useQuery({
    queryKey: moduleKeys.all,
    queryFn: async () => {
      const rows = unwrap(
        await supabase
          .from("modules")
          // module_versions has two FKs to modules (module_id, prerequisite_module_id)
          .select("id, category, archived_at, created_at, module_versions!module_versions_module_id_fkey(id, version, status, title, author_id, updated_at)")
          .order("created_at", { ascending: false }),
      );
      return rows.flatMap((m) => {
        const versions = [...m.module_versions].sort((a, b) => b.version - a.version);
        // A module always has a version; skip one that somehow has none.
        if (!versions[0]) return [];
        return [
          {
            ...m,
            latest: versions[0],
            published: versions.find((v) => v.status === "published") ?? null,
          },
        ];
      });
    },
  });
}
export type ModuleRow = NonNullable<ReturnType<typeof useModules>["data"]>[number];

// ---------------------------------------------------------------- one module

export function useModule(id: string) {
  const supabase = useSupabase();
  return useQuery({
    queryKey: moduleKeys.one(id),
    queryFn: async () => {
      const mod = unwrap(await supabase.from("modules").select("id, category, archived_at, created_by").eq("id", id).single());
      const versions = unwrap(
        await supabase.from("module_versions").select("*").eq("module_id", id).order("version", { ascending: false }),
      );
      const v = versions[0];
      if (!v) throw new Error("This module has no version.");
      const [targets, blocks, quiz, rubric] = await Promise.all([
        supabase.from("module_target_positions").select("position_id").eq("module_id", id),
        supabase
          .from("content_blocks")
          .select("id, sort, type, title, body, media_file_id, media_files(status, duration_seconds, mime_type)")
          .eq("module_version_id", v.id)
          .order("sort"),
        supabase.from("quizzes").select("*").eq("module_version_id", v.id).maybeSingle(),
        supabase.from("rubric_criteria").select("*").eq("module_version_id", v.id).order("sort"),
      ]);
      const quizRow = unwrap(quiz);
      const questions = quizRow
        ? unwrap(
            await supabase
              .from("quiz_questions")
              .select("sort, questions(id, prompt, topic, question_options(id, label, is_correct, sort))")
              .eq("quiz_id", quizRow.id)
              .order("sort"),
          )
            .map((r) => r.questions)
            .filter((q): q is NonNullable<typeof q> => Boolean(q))
            .map((q) => ({ ...q, question_options: [...q.question_options].sort((a, b) => a.sort - b.sort) }))
        : [];
      return {
        module: mod,
        versions,
        version: v,
        editable: v.status === "draft" || v.status === "changes_requested",
        /** Not published yet: can be published or deleted. */
        unpublished: v.status === "draft" || v.status === "changes_requested" || v.status === "in_review",
        targets: new Set(unwrap(targets).map((t) => t.position_id)),
        blocks: unwrap(blocks),
        quiz: quizRow,
        questions,
        rubric: unwrap(rubric),
      };
    },
  });
}
export type ModuleDetail = NonNullable<ReturnType<typeof useModule>["data"]>;
export type Block = ModuleDetail["blocks"][number];
export type Question = ModuleDetail["questions"][number];
export type Criterion = ModuleDetail["rubric"][number];

export type CriterionValues = {
  id?: string;
  title: string;
  description: string | null;
  ai_check_enabled: boolean;
  /** still: visible in one moment; movement: a nod, a bow, turning the head (asah-be 20261214000000). */
  ai_check_kind: "still" | "movement";
  ai_criteria: string | null;
  ai_step: string | null;
};

/** module_versions.practical_guide (asah-be 20261206100000_ai_practical_check.sql). */
/** `cue` is the short line the recorder shows mid-action; `hint` is the full instruction. */
export type GuideStep = { key: string; title: string; cue?: string | null; hint?: string | null };
export type PracticalGuide = {
  setup?: string | null;
  example_media_id?: string | null;
  steps?: GuideStep[];
  min_seconds?: number | null;
  max_seconds?: number | null;
};

export function guideOf(d: ModuleDetail): PracticalGuide | null {
  const g = d.version.practical_guide;
  return g && typeof g === "object" && !Array.isArray(g) ? (g as PracticalGuide) : null;
}

/** "Set the cutlery" -> "set_the_cutlery", unique among `taken`. */
export function stepKey(title: string, taken: Set<string>): string {
  const base = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24) || "step";
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
  return key;
}

export function useQuestionBank(enabled: boolean) {
  const supabase = useSupabase();
  return useQuery({
    queryKey: ["questions"],
    enabled,
    queryFn: async () =>
      unwrap(await supabase.from("questions").select("id, prompt, topic").is("archived_at", null).order("topic").order("prompt")),
  });
}

function useModuleMutation<V, R = unknown>(moduleId: string | null, fn: (v: V) => Promise<R>, success?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      if (success) toast.success(success);
      void qc.invalidateQueries({ queryKey: moduleKeys.all, exact: true });
      if (moduleId) void qc.invalidateQueries({ queryKey: moduleKeys.one(moduleId) });
    },
    onError: (e) => toast.error(friendlyError(e)),
  });
}

export function useCreateModule() {
  const supabase = useSupabase();
  return useModuleMutation(null, async (v: { title: string; category: string }) => {
    // One call, so a dropped connection cannot leave a module without a version.
    return unwrap(await supabase.rpc("create_module", { p_title: v.title, p_category: v.category }));
  });
}

export type DetailsValues = {
  title: string;
  category: string;
  summary: string | null;
  estimated_minutes: number | null;
  certificate_valid_days: number | null;
  prerequisite_module_id: string | null;
  requires_retraining: boolean;
};

export function useModuleActions(d: ModuleDetail, msgs: Record<"saved" | "published" | "deleted" | "newVersion", string>) {
  const supabase = useSupabase();
  const me = useRequiredSession().profile.id;
  const id = d.module.id;
  const versionId = d.version.id;

  const saveDetailsFn = async (v: DetailsValues) => {
    const { category, ...version } = v;
    unwrap(await supabase.from("modules").update({ category }).eq("id", id));
    unwrap(await supabase.from("module_versions").update(version).eq("id", versionId));
  };
  const saveDetails = useModuleMutation(id, saveDetailsFn, msgs.saved);

  /**
   * Saves the details (when still editable) and publishes: the previous
   * published version is retired, open assignments move to this one, and
   * people are reassigned if retraining is needed.
   */
  const publish = useModuleMutation(
    id,
    async (details: DetailsValues | null) => {
      if (details) await saveDetailsFn(details);
      unwrap(await supabase.rpc("publish_module_version", { p_version: versionId }));
    },
    msgs.published,
  );

  /** Deletes this unpublished version; "module" when it was the only one and the module went too. */
  const deleteDraft = useModuleMutation(
    id,
    async () => unwrap(await supabase.rpc("delete_module_draft", { p_version: versionId })) as "module" | "version",
    msgs.deleted,
  );

  const toggleTarget = useModuleMutation(id, async (v: { positionId: string; on: boolean }) =>
    v.on
      ? unwrap(await supabase.from("module_target_positions").insert({ module_id: id, position_id: v.positionId }))
      : unwrap(await supabase.from("module_target_positions").delete().eq("module_id", id).eq("position_id", v.positionId)),
  );

  /** Copies the latest version (blocks, quiz, questions, rubric) into a new draft (T5). */
  const newVersion = useModuleMutation(
    id,
    async () => {
      const src = d.version;
      const nv = unwrap(
        await supabase
          .from("module_versions")
          .insert({
            module_id: id,
            version: src.version + 1,
            status: "draft",
            title: src.title,
            summary: src.summary,
            prerequisite_module_id: src.prerequisite_module_id,
            estimated_minutes: src.estimated_minutes,
            certificate_valid_days: src.certificate_valid_days,
            practical_guide: src.practical_guide,
            author_id: me,
          })
          .select("id")
          .single(),
      ).id;
      if (d.blocks.length) {
        unwrap(
          await supabase.from("content_blocks").insert(
            d.blocks.map((b) => ({ module_version_id: nv, sort: b.sort, type: b.type, title: b.title, body: b.body, media_file_id: b.media_file_id })),
          ),
        );
      }
      if (d.rubric.length) {
        unwrap(
          await supabase
            .from("rubric_criteria")
            .insert(
              d.rubric.map((r) => ({
                module_version_id: nv,
                title: r.title,
                description: r.description,
                sort: r.sort,
                ai_check_enabled: r.ai_check_enabled,
                ai_check_kind: r.ai_check_kind,
                ai_criteria: r.ai_criteria,
                ai_step: r.ai_step,
              })),
            ),
        );
      }
      if (d.quiz) {
        const { id: _id, module_version_id: _v, ...settings } = d.quiz;
        const q = unwrap(await supabase.from("quizzes").insert({ ...settings, module_version_id: nv }).select("id").single());
        if (d.questions.length) {
          unwrap(await supabase.from("quiz_questions").insert(d.questions.map((x, i) => ({ quiz_id: q.id, question_id: x.id, sort: i }))));
        }
      }
    },
    msgs.newVersion,
  );

  // ---- content blocks (editable versions only; RLS enforces it too)
  const nextSort = () => Math.max(0, ...d.blocks.map((b) => b.sort)) + 1;

  const addBlock = useModuleMutation(id, async (v: { type: Enums<"content_block_type">; title: string | null; body?: string | null; media_file_id?: string | null }) =>
    unwrap(await supabase.from("content_blocks").insert({ module_version_id: versionId, sort: nextSort(), ...v })),
  );
  const updateBlock = useModuleMutation(id, async (v: { id: string; title: string | null; body?: string | null; media_file_id?: string | null }) => {
    const { id: blockId, ...patch } = v;
    return unwrap(await supabase.from("content_blocks").update(patch).eq("id", blockId));
  });
  /** (version, sort) is unique: park one block while swapping. */
  const moveBlock = useModuleMutation(id, async (v: { a: Block; b: Block }) => {
    unwrap(await supabase.from("content_blocks").update({ sort: -1 }).eq("id", v.a.id));
    unwrap(await supabase.from("content_blocks").update({ sort: v.a.sort }).eq("id", v.b.id));
    unwrap(await supabase.from("content_blocks").update({ sort: v.b.sort }).eq("id", v.a.id));
  });
  const deleteBlock = useModuleMutation(id, async (blockId: string) =>
    unwrap(await supabase.from("content_blocks").delete().eq("id", blockId)),
  );

  // ---- quiz
  const createQuiz = useModuleMutation(id, async () => unwrap(await supabase.from("quizzes").insert({ module_version_id: versionId })));
  const updateQuiz = useModuleMutation(
    id,
    async (v: { pass_mark_pct: number; max_attempts: number | null; question_count: number | null; time_limit_seconds: number | null; randomize: boolean }) =>
      unwrap(await supabase.from("quizzes").update(v).eq("id", d.quiz!.id)),
    msgs.saved,
  );
  /**
   * Questions live in a shared bank. Options are updated in place, so quiz
   * attempts that point at them stay valid.
   */
  const saveQuestion = useModuleMutation(
    id,
    async (v: { id?: string; prompt: string; options: { id?: string; label: string; is_correct: boolean }[] }) => {
      let qid = v.id;
      if (qid) {
        unwrap(await supabase.from("questions").update({ prompt: v.prompt }).eq("id", qid));
      } else {
        qid = unwrap(
          await supabase.from("questions").insert({ prompt: v.prompt, topic: d.module.category, created_by: me }).select("id").single(),
        ).id;
        unwrap(await supabase.from("quiz_questions").insert({ quiz_id: d.quiz!.id, question_id: qid, sort: d.questions.length }));
      }
      const existing = d.questions.find((q) => q.id === qid)?.question_options ?? [];
      const keep = new Set(v.options.map((o) => o.id).filter(Boolean));
      for (const old of existing) {
        if (!keep.has(old.id)) unwrap(await supabase.from("question_options").delete().eq("id", old.id));
      }
      for (const [i, o] of v.options.entries()) {
        if (o.id) {
          unwrap(await supabase.from("question_options").update({ label: o.label, is_correct: o.is_correct, sort: i }).eq("id", o.id));
        } else {
          unwrap(await supabase.from("question_options").insert({ question_id: qid, label: o.label, is_correct: o.is_correct, sort: i }));
        }
      }
    },
    msgs.saved,
  );
  const removeQuestion = useModuleMutation(id, async (questionId: string) =>
    unwrap(await supabase.from("quiz_questions").delete().eq("quiz_id", d.quiz!.id).eq("question_id", questionId)),
  );
  const addFromBank = useModuleMutation(id, async (ids: string[]) =>
    unwrap(
      await supabase
        .from("quiz_questions")
        .insert(ids.map((qid, i) => ({ quiz_id: d.quiz!.id, question_id: qid, sort: d.questions.length + i }))),
    ),
  );

  // ---- practical test rubric
  const saveCriterion = useModuleMutation(id, async (v: CriterionValues) => {
    const values = {
      title: v.title,
      description: v.description,
      ai_check_enabled: v.ai_check_enabled,
      ai_check_kind: v.ai_check_kind,
      ai_criteria: v.ai_criteria,
      ai_step: v.ai_step,
    };
    return v.id
      ? unwrap(await supabase.from("rubric_criteria").update(values).eq("id", v.id))
      : unwrap(await supabase.from("rubric_criteria").insert({ ...values, module_version_id: versionId, sort: d.rubric.length }));
  });
  /** How the trainee films the test; null clears it. */
  const saveGuide = useModuleMutation(
    id,
    async (guide: PracticalGuide | null) =>
      unwrap(await supabase.from("module_versions").update({ practical_guide: guide as Json }).eq("id", versionId)),
    msgs.saved,
  );
  const deleteCriterion = useModuleMutation(id, async (criterionId: string) =>
    unwrap(await supabase.from("rubric_criteria").delete().eq("id", criterionId)),
  );

  return {
    saveDetails, publish, deleteDraft, toggleTarget, newVersion,
    addBlock, updateBlock, moveBlock, deleteBlock,
    createQuiz, updateQuiz, saveQuestion, removeQuestion, addFromBank,
    saveCriterion, deleteCriterion, saveGuide,
  };
}
export type ModuleActions = ReturnType<typeof useModuleActions>;
