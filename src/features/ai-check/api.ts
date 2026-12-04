"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSupabase } from "@/components/providers";
import type { Json, Tables } from "@/lib/database.types";
import { unwrap } from "@/lib/errors";
import { MEDIA_BUCKET } from "@/lib/storage-upload";
import type { Supabase } from "@/lib/supabase/client";

import { keys as checklistKeys } from "@/features/checklists/api";

/**
 * AI photo check (asah-be 20261128/20261203/20261204 migrations).
 * - Item settings go through set_checklist_item_ai(): allowed at any time, also
 *   on a published checklist (the questions staff answer stay frozen).
 * - Example photos are media kind 'ai_reference' under ai-reference/.
 * - Results are read from ai_photo_checks and v_ai_check_agreement (HQ can read them).
 */

export type PhotoArea = { key: string; label: string; reference_media_ids: string[] };
export type AiVerdict = "clean" | "not_clean" | "unsure";
export type AiFinding = { criterion: string; status: "ok" | "problem" | "not_visible"; note?: string };

export const MAX_AREAS = 6;
export const MAX_EXAMPLES = 3;

export function parseAreas(v: Json | null | undefined): PhotoArea[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((a) => {
    if (!a || typeof a !== "object" || Array.isArray(a)) return [];
    const { key, label, reference_media_ids: refs } = a as Record<string, Json>;
    if (typeof key !== "string" || typeof label !== "string") return [];
    return [{ key, label, reference_media_ids: Array.isArray(refs) ? refs.filter((r): r is string => typeof r === "string") : [] }];
  });
}

/** "Bilik toilet: kloset" -> "bilik_toilet"; unique among `taken`. Keys are stored with results, so they never change once saved. */
export function areaKey(label: string, taken: string[]): string {
  const base =
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 24) || "area";
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
}

export function useSetItemAi(templateId: string) {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { itemId: string; enabled: boolean; criteria: string; areas: PhotoArea[]; supplies: string }) =>
      unwrap(
        await supabase.rpc("set_checklist_item_ai", {
          p_item: v.itemId,
          p_enabled: v.enabled,
          p_criteria: v.criteria,
          p_views: v.areas as unknown as Json,
          p_supplies: v.supplies,
        }),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: checklistKeys.one(templateId) });
      void qc.invalidateQueries({ queryKey: checklistKeys.all });
    },
  });
}

/** Uploads an example photo for a photo area; returns its media id. */
export async function uploadExamplePhoto(supabase: Supabase, file: File, uploadedBy: string): Promise<string> {
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "jpg";
  const key = `ai-reference/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(key, file, { contentType: file.type || "image/jpeg" });
  if (error) throw error;
  const row = unwrap(
    await supabase
      .from("media_files")
      .insert({
        bucket: MEDIA_BUCKET,
        object_key: key,
        kind: "ai_reference",
        mime_type: file.type || null,
        size_bytes: file.size,
        status: "ready",
        uploaded_by: uploadedBy,
      })
      .select("id")
      .single(),
  );
  return row.id;
}

// ---------------------------------------------------------------- results

const CHECK_SELECT =
  "id, created_at, outlet_id, item_id, status, mode, verdict, confidence, photo_usable, right_area, reasons, findings, " +
  "views_missing, views_snapshot, supplies_missing, media_file_ids, issue_id, restock_issue_id, review_verdict, review_note, " +
  "reviewed_at, model, prompt_version, cost_usd, latency_ms, last_error, checklist_items(label)";

export type AiCheckRow = Pick<
  Tables<"ai_photo_checks">,
  | "id"
  | "created_at"
  | "outlet_id"
  | "item_id"
  | "status"
  | "mode"
  | "verdict"
  | "confidence"
  | "photo_usable"
  | "right_area"
  | "reasons"
  | "findings"
  | "views_missing"
  | "views_snapshot"
  | "supplies_missing"
  | "media_file_ids"
  | "issue_id"
  | "restock_issue_id"
  | "review_verdict"
  | "review_note"
  | "reviewed_at"
  | "model"
  | "prompt_version"
  | "cost_usd"
  | "latency_ms"
  | "last_error"
> & { checklist_items: { label: string } | null };

export function useAiChecks(days: number) {
  const supabase = useSupabase();
  return useQuery({
    queryKey: ["ai-checks", days],
    queryFn: async () => {
      const since = new Date(Date.now() - days * 86_400_000).toISOString();
      const rows = unwrap(
        await supabase.from("ai_photo_checks").select(CHECK_SELECT).gte("created_at", since).order("created_at", { ascending: false }).limit(500),
      );
      return rows as unknown as AiCheckRow[];
    },
  });
}

export const findingsOf = (c: AiCheckRow): AiFinding[] =>
  Array.isArray(c.findings) ? (c.findings as unknown as AiFinding[]).filter((f) => f && typeof f.criterion === "string") : [];

export const stringsOf = (v: Json | null): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : []);

/** Agreement with managers, per item and model, summed over outlets. */
export type AgreementRow = {
  itemId: string;
  label: string;
  model: string;
  promptVersion: string;
  checked: number;
  reviewed: number;
  agreed: number;
  falseFlags: number;
  misses: number;
  unsure: number;
  costUsd: number;
};

export function useAgreement() {
  const supabase = useSupabase();
  return useQuery({
    queryKey: ["ai-agreement"],
    queryFn: async () => {
      const rows = unwrap(await supabase.from("v_ai_check_agreement").select("*"));
      const ids = [...new Set(rows.map((r) => r.item_id).filter((id): id is string => !!id))];
      const items = ids.length ? unwrap(await supabase.from("checklist_items").select("id, label").in("id", ids)) : [];
      const labels = new Map(items.map((i) => [i.id, i.label]));
      const out = new Map<string, AgreementRow>();
      for (const r of rows) {
        const k = `${r.item_id}|${r.model}|${r.prompt_version}`;
        const a = out.get(k) ?? {
          itemId: r.item_id ?? "",
          label: labels.get(r.item_id ?? "") ?? "–",
          model: r.model ?? "–",
          promptVersion: r.prompt_version ?? "–",
          checked: 0,
          reviewed: 0,
          agreed: 0,
          falseFlags: 0,
          misses: 0,
          unsure: 0,
          costUsd: 0,
        };
        a.checked += r.checked ?? 0;
        a.reviewed += r.reviewed ?? 0;
        a.agreed += r.agreed ?? 0;
        a.falseFlags += r.false_flags ?? 0;
        a.misses += r.misses ?? 0;
        a.unsure += r.unsure ?? 0;
        a.costUsd += Number(r.cost_usd ?? 0);
        out.set(k, a);
      }
      return [...out.values()].sort((x, y) => y.checked - x.checked);
    },
  });
}
