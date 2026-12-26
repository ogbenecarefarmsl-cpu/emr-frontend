import { useId, useState, type KeyboardEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { COMMON_DIAGNOSES, vitalsSentence, type NoteDraft, type VitalReading } from './encounterUtils';

interface SoapNoteProps {
  note: NoteDraft;
  onChange: (patch: Partial<NoteDraft>) => void;
  complaint?: string;
  vitals: VitalReading[];
  vitalsWhen?: string;
  readOnly?: boolean;
  /** Earlier diagnoses for this patient, offered first */
  suggestions?: string[];
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
        {hint && <span className="font-normal text-muted-foreground"> · {hint}</span>}
      </label>
      {children}
    </div>
  );
}

export function SoapNote({ note, onChange, complaint, vitals, vitalsWhen, readOnly, suggestions = [] }: SoapNoteProps) {
  const base = useId();
  const [dxInput, setDxInput] = useState('');

  const addDiagnosis = (value: string) => {
    const text = value.trim();
    if (!text) return;
    if (!note.diagnoses.some((d) => d.toLowerCase() === text.toLowerCase())) onChange({ diagnoses: [...note.diagnoses, text] });
    setDxInput('');
  };
  const removeDiagnosis = (value: string) => onChange({ diagnoses: note.diagnoses.filter((d) => d !== value) });

  const onDxKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addDiagnosis(dxInput);
    }
  };

  const filter = dxInput.trim().toLowerCase();
  const offered = Array.from(new Set([...suggestions, ...COMMON_DIAGNOSES]))
    .filter((d) => !note.diagnoses.includes(d))
    .filter((d) => !filter || d.toLowerCase().includes(filter))
    .slice(0, filter ? 8 : 6);

  const insertVitals = () => {
    const line = `Vitals${vitalsWhen ? ` (${vitalsWhen})` : ''}: ${vitalsSentence(vitals)}.`;
    onChange({ objective: note.objective ? `${line}\n${note.objective}` : line });
  };

  return (
    <div className="space-y-5">
      <Field id={`${base}-s`} label="History" hint={complaint ? `complaint: ${complaint}` : undefined}>
        <Textarea
          id={`${base}-s`}
          rows={3}
          value={note.subjective}
          readOnly={readOnly}
          onChange={(e) => onChange({ subjective: e.target.value })}
          placeholder="Onset, duration, associated symptoms, medicines already taken"
          className="min-h-[88px] text-base md:text-sm"
        />
      </Field>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`${base}-o`} className="text-sm font-semibold">
            Examination
          </label>
          {vitals.length > 0 && !readOnly && (
            <Button type="button" variant="ghost" size="sm" className="h-10 text-primary" onClick={insertVitals}>
              Add triage vitals to note
            </Button>
          )}
        </div>
        {vitals.length > 0 ? (
          <p className="text-xs text-muted-foreground tabular-nums">
            {vitalsWhen ? `${vitalsWhen}: ` : 'Triage: '}
            {vitals.map((v, i) => (
              <span key={v.key}>
                {i > 0 && ', '}
                <span className={cn(v.flag && 'font-semibold text-critical')}>
                  {v.label} {v.value} {v.unit}
                  {v.flag && ` (${v.flag.toLowerCase()})`}
                </span>
              </span>
            ))}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">No vitals recorded at triage.</p>
        )}
        <Textarea
          id={`${base}-o`}
          rows={3}
          value={note.objective}
          readOnly={readOnly}
          onChange={(e) => onChange({ objective: e.target.value })}
          placeholder="General appearance, systems examined, findings"
          className="min-h-[88px] text-base md:text-sm"
        />
      </div>

      <div className="space-y-2">
        <label htmlFor={`${base}-dx`} className="text-sm font-semibold">
          Diagnosis <span className="font-normal text-muted-foreground">· needed to finish the visit</span>
        </label>
        {note.diagnoses.length > 0 && (
          <ul aria-label="Diagnoses" className="flex flex-wrap gap-2">
            {note.diagnoses.map((d) => (
              <li key={d} className="inline-flex h-10 items-center gap-1 rounded-md border border-primary bg-accent pl-3 pr-1 text-sm font-medium text-accent-foreground">
                {d}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => removeDiagnosis(d)}
                    aria-label={`Remove ${d}`}
                    className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!readOnly && (
          <>
            <div className="flex gap-2">
              <input
                id={`${base}-dx`}
                value={dxInput}
                onChange={(e) => setDxInput(e.target.value)}
                onKeyDown={onDxKey}
                placeholder="Type a diagnosis, then press Enter"
                className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
              />
              <Button type="button" variant="outline" className="h-10" onClick={() => addDiagnosis(dxInput)} disabled={!dxInput.trim()}>
                Add
              </Button>
            </div>
            {offered.length > 0 && (
              <div className="flex flex-wrap gap-2" aria-label="Suggested diagnoses">
                {offered.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => addDiagnosis(d)}
                    className="inline-flex h-10 items-center gap-1 rounded-md border bg-card px-3 text-sm text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    {d}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <Field id={`${base}-a`} label="Assessment">
        <Textarea
          id={`${base}-a`}
          rows={2}
          value={note.assessment}
          readOnly={readOnly}
          onChange={(e) => onChange({ assessment: e.target.value })}
          placeholder="Clinical reasoning, differentials, severity"
          className="min-h-[64px] text-base md:text-sm"
        />
      </Field>

      <Field id={`${base}-p`} label="Plan and advice">
        <Textarea
          id={`${base}-p`}
          rows={2}
          value={note.plan}
          readOnly={readOnly}
          onChange={(e) => onChange({ plan: e.target.value })}
          placeholder="Advice given, follow-up, warning signs to return"
          className="min-h-[64px] text-base md:text-sm"
        />
        {!readOnly && (
          <p className="text-xs text-muted-foreground">This is a note only; nobody is alerted. For care someone must give, add an order or a nurse instruction below.</p>
        )}
      </Field>
    </div>
  );
}
