import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Search } from 'lucide-react';
import { patientAgeSex, patientDisplayName, type VisitPatientLike } from '@/lib/visitStatus';

/** Global patient search for the clinical top bar. Ctrl/Cmd+K focuses it. */
export function PatientSearchBox() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<VisitPatientLike[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { patientService } = await import('@/services/patientService');
        const list = await patientService.search(q);
        if (!cancelled) setResults(Array.isArray(list) ? (list as VisitPatientLike[]).slice(0, 8) : []);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const goTo = (patient: VisitPatientLike) => {
    const id = patient._id || patient.id;
    setOpen(false);
    setQuery('');
    if (id) navigate(`/patient/${id}`);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    setOpen(false);
    navigate(q ? `/patient/search?q=${encodeURIComponent(q)}` : '/patient/search');
  };

  const showList = open && query.trim().length >= 2;

  return (
    <div ref={containerRef} className="relative w-full max-w-[520px]">
      <form role="search" onSubmit={onSubmit}>
        <label className="flex h-9 items-center gap-2 rounded-md bg-white/10 px-3 text-white focus-within:ring-2 focus-within:ring-white/60">
          <Search className="h-4 w-4 shrink-0 text-white/70" aria-hidden="true" />
          <span className="sr-only">Search patients</span>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Search patients by name, ID or phone"
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-white/60 focus:outline-none"
            aria-expanded={showList}
            aria-controls="clinical-search-results"
            autoComplete="off"
          />
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin text-white/70" aria-label="Searching" />
          ) : (
            <kbd className="hidden rounded border border-white/25 px-1.5 text-xs text-white/70 sm:inline">Ctrl K</kbd>
          )}
        </label>
      </form>
      {showList && (
        <div
          id="clinical-search-results"
          className="absolute left-0 right-0 top-11 z-50 max-h-96 overflow-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {results.length === 0 && !loading && (
            <p className="px-3 py-3 text-sm text-muted-foreground">No patients match. Press Enter for the full search.</p>
          )}
          {results.map((patient) => (
            <button
              key={patient._id || patient.id || patient.patientId}
              type="button"
              onClick={() => goTo(patient)}
              className="flex w-full flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
            >
              <span className="text-sm font-medium">{patientDisplayName(patient)}</span>
              <span className="text-xs text-muted-foreground">
                {[patientAgeSex(patient), patient.patientId].filter(Boolean).join(' · ')}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
