"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { DataTable, type AdminColumn } from "@/components/admin/data-table";
import { MediaImage } from "@/components/admin/media-image";
import { EmptyState, PageHeader, Pill, Section } from "@/components/admin/page";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { friendlyError } from "@/lib/errors";
import { useRequiredSession } from "@/lib/session";

import { findingsOf, parseAreas, stringsOf, useAgreement, useAiChecks, type AgreementRow, type AiCheckRow } from "./api";

const pct = (n: number, of: number) => (of > 0 ? `${Math.round((n / of) * 100)}%` : "–");
const usd = (n: number) => `$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`;

function VerdictPill({ check: c }: { check: Pick<AiCheckRow, "status" | "verdict"> }) {
  const t = useTranslations("aiCheck");
  if (c.status === "failed") return <Pill tone="neutral">{t("failed")}</Pill>;
  if (c.status !== "done") return <Pill tone="neutral">{t("pending")}</Pill>;
  const tone = c.verdict === "clean" ? "primary" : c.verdict === "not_clean" ? "danger" : "warning";
  return <Pill tone={tone}>{t(`verdict.${c.verdict ?? "unsure"}`)}</Pill>;
}

/**
 * How well the AI photo check does: agreement with managers' reviews per item
 * and model (v_ai_check_agreement), cost, and the recent checks with photos.
 * This is what tells HQ when shadow mode is good enough to switch to flag.
 */
export function AiChecksPage() {
  const t = useTranslations("aiCheck");
  const tn = useTranslations("nav");
  const [days, setDays] = useState(7);
  const checks = useAiChecks(days);
  const agreement = useAgreement();

  const totals = useMemo(() => {
    const list = checks.data ?? [];
    const done = list.filter((c) => c.status === "done");
    return {
      checked: done.length,
      flagged: done.filter((c) => c.verdict === "not_clean").length,
      unsure: done.filter((c) => c.verdict === "unsure").length,
      failed: list.filter((c) => c.status === "failed").length,
      cost: list.reduce((s, c) => s + Number(c.cost_usd ?? 0), 0),
    };
  }, [checks.data]);

  return (
    <>
      <PageHeader
        breadcrumb={tn("aksi")}
        title={t("pageTitle")}
        subtitle={t("pageSubtitle")}
        actions={
          <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
            <SelectTrigger className="h-10 w-40 bg-white" aria-label={t("period")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[1, 7, 30].map((d) => (
                <SelectItem key={d} value={String(d)}>
                  {t("lastDays", { days: d })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label={t("statChecked")} value={totals.checked} />
        <Stat label={t("statFlagged")} value={totals.flagged} />
        <Stat label={t("statUnsure")} value={totals.unsure} />
        <Stat label={t("statFailed")} value={totals.failed} alert={totals.failed > 0} />
        <Stat label={t("statCost")} value={usd(totals.cost)} />
      </div>

      <Section title={t("agreementTitle")} trailing={<span className="text-muted-foreground text-[13px]">{t("agreementHint")}</span>}>
        {agreement.isPending ? (
          <Loader2 className="text-primary mx-auto my-6 size-6 animate-spin" />
        ) : agreement.isError ? (
          <EmptyState>{friendlyError(agreement.error)}</EmptyState>
        ) : (
          <AgreementTable rows={agreement.data} />
        )}
      </Section>

      <Section title={t("recentTitle")}>
        {checks.isPending ? (
          <Loader2 className="text-primary mx-auto my-6 size-6 animate-spin" />
        ) : checks.isError ? (
          <EmptyState>{friendlyError(checks.error)}</EmptyState>
        ) : (
          <ChecksTable rows={checks.data} />
        )}
      </Section>
    </>
  );
}

function Stat({ label, value, alert }: { label: string; value: string | number; alert?: boolean }) {
  return (
    <div className={`bg-card rounded-2xl border px-4 py-3 ${alert ? "border-destructive/40 bg-danger-soft" : ""}`}>
      <p className={`text-2xl font-extrabold ${alert ? "text-destructive" : ""}`}>{value}</p>
      <p className="text-muted-foreground text-xs font-semibold">{label}</p>
    </div>
  );
}

function AgreementTable({ rows }: { rows: AgreementRow[] }) {
  const t = useTranslations("aiCheck");
  const columns = useMemo<AdminColumn<AgreementRow>[]>(
    () => [
      { id: "item", header: t("colItem"), enableSorting: false, cell: ({ row }) => <span className="font-semibold">{row.original.label}</span> },
      {
        id: "model",
        header: t("colModel"),
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-muted-foreground text-xs">
            {row.original.model} · {row.original.promptVersion}
          </span>
        ),
      },
      { id: "checked", header: t("colChecked"), enableSorting: false, cell: ({ row }) => row.original.checked },
      { id: "reviewed", header: t("colReviewed"), enableSorting: false, cell: ({ row }) => row.original.reviewed },
      {
        id: "agreed",
        header: t("colAgreed"),
        enableSorting: false,
        cell: ({ row }) => <span className="font-bold">{pct(row.original.agreed, row.original.reviewed)}</span>,
      },
      { id: "falseFlags", header: t("colFalseFlags"), enableSorting: false, cell: ({ row }) => row.original.falseFlags },
      { id: "misses", header: t("colMisses"), enableSorting: false, cell: ({ row }) => row.original.misses },
      { id: "unsure", header: t("colUnsure"), enableSorting: false, cell: ({ row }) => row.original.unsure },
      { id: "cost", header: t("colCost"), enableSorting: false, cell: ({ row }) => usd(row.original.costUsd) },
    ],
    [t],
  );
  return <DataTable columns={columns} data={rows} minWidth={760} empty={t("noChecks")} />;
}

function ChecksTable({ rows }: { rows: AiCheckRow[] }) {
  const t = useTranslations("aiCheck");
  const locale = useLocale();
  const session = useRequiredSession();
  const [open, setOpen] = useState<AiCheckRow | null>(null);
  const when = useMemo(() => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }), [locale]);

  const columns = useMemo<AdminColumn<AiCheckRow>[]>(
    () => [
      { id: "when", header: t("colWhen"), enableSorting: false, cell: ({ row }) => when.format(new Date(row.original.created_at)) },
      { id: "outlet", header: t("colOutlet"), enableSorting: false, cell: ({ row }) => session.outlets.get(row.original.outlet_id)?.name ?? "–" },
      { id: "item", header: t("colItem"), enableSorting: false, cell: ({ row }) => row.original.checklist_items?.label ?? "–" },
      {
        id: "verdict",
        header: t("colVerdict"),
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <VerdictPill check={row.original} />
            {row.original.confidence != null && row.original.status === "done" && (
              <span className="text-muted-foreground text-xs">{Math.round(Number(row.original.confidence) * 100)}%</span>
            )}
            {stringsOf(row.original.supplies_missing).length > 0 && <Pill tone="info">{t("restock")}</Pill>}
          </div>
        ),
      },
      {
        id: "review",
        header: t("colReview"),
        enableSorting: false,
        cell: ({ row }) =>
          row.original.review_verdict ? (
            <Pill tone={row.original.review_verdict === row.original.verdict ? "primary" : "warning"}>
              {t(`verdict.${row.original.review_verdict}`)}
            </Pill>
          ) : (
            <span className="text-muted-foreground">–</span>
          ),
      },
      { id: "mode", header: t("colMode"), enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground text-xs">{t(`mode.${row.original.mode}`)}</span> },
    ],
    [t, when, session.outlets],
  );

  return (
    <>
      <DataTable columns={columns} data={rows} minWidth={760} onRowClick={setOpen} empty={t("noChecks")} />
      {open && <CheckDialog check={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CheckDialog({ check: c, onClose }: { check: AiCheckRow; onClose: () => void }) {
  const t = useTranslations("aiCheck");
  const session = useRequiredSession();
  const findings = findingsOf(c);
  const areas = parseAreas(c.views_snapshot);
  const missingAreas = stringsOf(c.views_missing).map((k) => areas.find((a) => a.key === k)?.label ?? k);
  const groups = [
    { key: "problem", title: t("problems"), list: findings.filter((f) => f.status === "problem") },
    { key: "ok", title: t("looksOk"), list: findings.filter((f) => f.status === "ok") },
    { key: "not_visible", title: t("notVisible"), list: findings.filter((f) => f.status === "not_visible") },
  ].filter((g) => g.list.length > 0);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {c.checklist_items?.label} <VerdictPill check={c} />
          </DialogTitle>
          <DialogDescription>
            {session.outlets.get(c.outlet_id)?.name} · {c.model ?? "–"} · {c.prompt_version}
            {c.cost_usd != null && ` · $${Number(c.cost_usd).toFixed(4)}`}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-2">
          {stringsOf(c.media_file_ids).map((id) => (
            <MediaImage key={id} mediaId={id} alt={c.checklist_items?.label ?? ""} className="h-56" />
          ))}
        </div>

        {c.last_error && <p className="bg-danger-soft text-destructive rounded-xl px-3 py-2 text-sm">{c.last_error}</p>}
        {missingAreas.length > 0 && (
          <p className="bg-warning-soft text-warning rounded-xl px-3 py-2 text-sm font-semibold">{t("areasMissing", { areas: missingAreas.join(", ") })}</p>
        )}
        {stringsOf(c.supplies_missing).length > 0 && (
          <p className="bg-info-soft text-info rounded-xl px-3 py-2 text-sm font-semibold">
            {t("restockItems", { items: stringsOf(c.supplies_missing).join(", ") })}
          </p>
        )}

        {groups.map((g) => (
          <div key={g.key} className="space-y-1.5">
            <p className="text-sm font-extrabold">{g.title}</p>
            <ul className="divide-y rounded-xl border">
              {g.list.map((f, i) => (
                <li key={i} className="px-3 py-2">
                  <p className="text-sm font-semibold">{f.criterion}</p>
                  {f.note && <p className="text-muted-foreground text-[13px]">{f.note}</p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {findings.length === 0 && stringsOf(c.reasons).length > 0 && (
          <ul className="list-disc pl-5 text-sm">
            {stringsOf(c.reasons).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}

        {c.review_verdict && (
          <div className="rounded-xl border px-3 py-2 text-sm">
            <span className="font-bold">{t("managerSaid", { verdict: t(`verdict.${c.review_verdict}`) })}</span>
            {c.review_note && <span className="text-muted-foreground"> · “{c.review_note}”</span>}
          </div>
        )}
        {(c.issue_id || c.restock_issue_id) && (
          <Link href="/issues" className="text-primary text-sm font-bold">
            {t("openIssues")}
          </Link>
        )}
      </DialogContent>
    </Dialog>
  );
}
