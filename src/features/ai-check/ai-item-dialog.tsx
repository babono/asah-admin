"use client";

import { ImagePlus, Loader2, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { IconButton } from "@/components/admin/icon-button";
import { MediaImage } from "@/components/admin/media-image";
import { useSupabase } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { friendlyError } from "@/lib/errors";
import { useRequiredSession } from "@/lib/session";

import type { Item } from "@/features/checklists/api";

import { MAX_AREAS, MAX_EXAMPLES, areaKey, parseAreas, uploadExamplePhoto, useSetItemAi, type PhotoArea } from "./api";

/**
 * AI photo check settings for one checklist item. Editable at any time, also on
 * a published checklist: they only change how photos are judged and which
 * areas staff are asked to photograph, never the questions themselves.
 */
export function AiItemDialog({ item, templateId, open, onClose }: { item: Item; templateId: string; open: boolean; onClose: () => void }) {
  const t = useTranslations("aiCheck");
  const tc = useTranslations("common");
  const supabase = useSupabase();
  const me = useRequiredSession().profile.id;
  const save = useSetItemAi(templateId);

  const hasPhoto = item.photo_rule !== "none" || item.answer_type === "photo";
  const [enabled, setEnabled] = useState(item.ai_check_enabled);
  const [criteria, setCriteria] = useState(item.ai_criteria ?? "");
  const [supplies, setSupplies] = useState(item.ai_supplies ?? "");
  const [areas, setAreas] = useState<PhotoArea[]>(() => parseAreas(item.ai_views));
  const [uploading, setUploading] = useState<string | null>(null);

  const setArea = (i: number, patch: Partial<PhotoArea>) => setAreas((list) => list.map((a, n) => (n === i ? { ...a, ...patch } : a)));

  const addArea = () =>
    setAreas((list) => [...list, { key: "", label: "", reference_media_ids: [] }]);

  async function addExample(i: number, file: File) {
    setUploading(String(i));
    try {
      const id = await uploadExamplePhoto(supabase, file, me);
      setAreas((list) => list.map((a, n) => (n === i ? { ...a, reference_media_ids: [...a.reference_media_ids, id] } : a)));
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setUploading(null);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // New areas get a key from their name; saved keys never change (results refer to them).
    const keys: string[] = [];
    const clean = areas
      .filter((a) => a.label.trim())
      .map((a) => {
        const key = a.key || areaKey(a.label, [...keys, ...areas.map((x) => x.key).filter(Boolean)]);
        keys.push(key);
        return { ...a, key, label: a.label.trim() };
      });
    try {
      await save.mutateAsync({ itemId: item.id, enabled, criteria, areas: clean, supplies });
      toast.success(t("saved"));
      onClose();
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="text-primary size-5" /> {t("dialogTitle")}
            </DialogTitle>
            <DialogDescription>
              {item.label} · {t("dialogHint")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1">
            <label className="flex items-center gap-3 text-sm font-semibold">
              <Switch checked={enabled} onCheckedChange={setEnabled} disabled={!hasPhoto && !enabled} />
              {t("enabled")}
            </label>
            {!hasPhoto && <FieldDescription className="text-destructive ml-12">{t("needsPhoto")}</FieldDescription>}
          </div>

          <div className="space-y-2">
            <FieldLabel htmlFor="ai-criteria">{t("criteria")}</FieldLabel>
            <Textarea
              id="ai-criteria"
              rows={7}
              value={criteria}
              onChange={(e) => setCriteria(e.target.value)}
              placeholder={t("criteriaPlaceholder")}
            />
            <FieldDescription>{t("criteriaHint")}</FieldDescription>
          </div>

          <div className="space-y-3">
            <div>
              <FieldLabel>{t("areas")}</FieldLabel>
              <FieldDescription>{t("areasHint")}</FieldDescription>
            </div>
            {areas.map((a, i) => (
              <div key={i} className="bg-muted/40 space-y-3 rounded-xl border p-3">
                <div className="flex items-center gap-2">
                  <Input
                    value={a.label}
                    onChange={(e) => setArea(i, { label: e.target.value })}
                    placeholder={t("areaPlaceholder")}
                    aria-label={t("areaName")}
                    maxLength={160}
                  />
                  <IconButton label={tc("delete")} danger onClick={() => setAreas((list) => list.filter((_, n) => n !== i))}>
                    <Trash2 />
                  </IconButton>
                </div>
                <div className="flex flex-wrap gap-2">
                  {a.reference_media_ids.map((id) => (
                    <div key={id} className="relative w-32">
                      <MediaImage mediaId={id} alt={t("example")} className="h-24" />
                      <button
                        type="button"
                        aria-label={tc("delete")}
                        onClick={() => setArea(i, { reference_media_ids: a.reference_media_ids.filter((x) => x !== id) })}
                        className="absolute top-1 right-1 rounded-full bg-black/60 p-1 text-white"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ))}
                  {a.reference_media_ids.length < MAX_EXAMPLES && (
                    <ExampleUpload busy={uploading === String(i)} label={t("addExample")} onFile={(f) => addExample(i, f)} />
                  )}
                </div>
              </div>
            ))}
            {areas.length < MAX_AREAS && (
              <Button type="button" variant="ghost" className="text-primary -ml-2 font-bold" onClick={addArea}>
                <Plus /> {t("addArea")}
              </Button>
            )}
          </div>

          <div className="space-y-2">
            <FieldLabel htmlFor="ai-supplies">{t("supplies")}</FieldLabel>
            <Textarea id="ai-supplies" rows={3} value={supplies} onChange={(e) => setSupplies(e.target.value)} placeholder={t("suppliesPlaceholder")} />
            <FieldDescription>{t("suppliesHint")}</FieldDescription>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" className="h-10" onClick={onClose}>
              {tc("cancel")}
            </Button>
            <Button type="submit" className="h-10 font-bold" disabled={save.isPending || uploading !== null}>
              {save.isPending && <Loader2 className="animate-spin" />}
              {tc("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ExampleUpload({ busy, label, onFile }: { busy: boolean; label: string; onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className="text-primary flex h-24 w-32 flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-[#a9aea9] text-xs font-semibold"
      >
        {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
    </>
  );
}
