import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NurseTaskList } from '@/components/nurse/NurseTaskList';
import { StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { NEWS2_BAND_LABEL } from '@/lib/earlyWarning';
import { cn } from '@/lib/utils';
import { idOf, isUnderFive, patientName, scoreOf, selectionForDue, wardName, type AnyRec, type Selection, type WorklistTab } from './stationModel';
import type { NurseStation } from './useNurseStation';

interface FirstItem {
  key: string;
  title: string;
  why: string;
  action: string;
  tone: 'critical' | 'warning';
  open: () => void;
}

function greeting(now: number) {
  const h = new Date(now).getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function StationHome({
  station,
  firstName,
  onSelect,
  onTab,
}: {
  station: NurseStation;
  firstName?: string;
  onSelect: (s: Selection) => void;
  onTab: (t: WorklistTab) => void;
}) {
  const { now, triage, beds, overdue, nextHour, highBeds, shift } = station;
  const wards = Array.from(new Set(beds.map((b) => wardName(b.wardType))));

  const first: FirstItem[] = [];
  for (const v of triage.filter((x: AnyRec) => isUnderFive(x))) {
    first.push({
      key: `t:${idOf(v)}`,
      title: `${patientName(v.patientId)} · triage`,
      why: `Child under 5${v.chiefComplaint ? `: ${v.chiefComplaint}` : ''}. Check danger signs first.`,
      action: 'Triage',
      tone: 'critical',
      open: () => {
        onTab('triage');
        onSelect({ kind: 'triage', visitId: idOf(v) });
      },
    });
  }
  for (const b of highBeds.filter((x) => !x.escalatedAt).sort((x, y) => scoreOf(y) - scoreOf(x))) {
    first.push({
      key: `b:${b.id}`,
      title: `${b.bedNumber ? `Bed ${b.bedNumber}` : wardName(b.wardType)} · ${b.name}`,
      why: `NEWS2 ${scoreOf(b)} (${NEWS2_BAND_LABEL[b.latest!.news.band]}). Doctor not told yet.`,
      action: 'Open',
      tone: scoreOf(b) >= 7 ? 'critical' : 'warning',
      open: () => onSelect({ kind: 'bed', admissionId: b.id }),
    });
  }
  for (const d of overdue) {
    first.push({
      key: d.key,
      title: d.title,
      why: `${d.who} · overdue ${Math.round((now - d.dueAt) / 60000)} min`,
      action: d.kind === 'dose' ? 'Give' : 'Record',
      tone: 'warning',
      open: () => onSelect(selectionForDue(d)),
    });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">
            {greeting(now)}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="text-sm text-muted-foreground">
            {[shift.label, wards.length ? wards.join(', ') : null, 'outpatient triage'].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Button variant="outline" className="h-10" onClick={() => onSelect({ kind: 'handover' })}>
          Hand over shift
        </Button>
      </div>

      <StatGrid className="md:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Waiting for vitals" value={triage.length} onClick={() => onTab('triage')} />
        <StatTile label="Tasks overdue" value={overdue.length} tone={overdue.length ? 'critical' : 'default'} onClick={() => onTab('due')} />
        <StatTile label="Due in the next hour" value={nextHour.length} onClick={() => onTab('due')} />
        <StatTile label="NEWS2 5 or more" value={highBeds.length} tone={highBeds.length ? 'warning' : 'default'} onClick={() => onTab('beds')} />
      </StatGrid>

      <NurseTaskList hideWhenEmpty />

      <section className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-2 pt-4">
          <h2 className="text-sm font-semibold">Needs you first</h2>
          <span className="text-xs text-muted-foreground">Sickest and most overdue on top</span>
        </div>
        {first.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">No child under 5 waiting, no high-risk patient and nothing overdue.</p>
        ) : (
          <ul>
            {first.slice(0, 10).map((f) => (
              <li key={f.key} className="border-t">
                <button
                  type="button"
                  onClick={f.open}
                  className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span aria-hidden="true" className={cn('w-1 self-stretch rounded-full', f.tone === 'critical' ? 'bg-critical' : 'bg-warning')} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{f.title}</span>
                    <span className="block text-xs text-muted-foreground">{f.why}</span>
                  </span>
                  <span className="flex shrink-0 items-center text-sm font-medium text-primary">
                    {f.action}
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
