import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, PanelLeftClose, PanelLeftOpen, Loader2, ArrowRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { OfflineIndicator } from '@/components/offline/OfflineIndicator';
import { UserRole } from '@/types/lis';

interface HeaderProps {
  title: string;
  subtitle?: string;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  role?: UserRole;
}

export function Header({ title, subtitle, sidebarCollapsed, onToggleSidebar, role }: HeaderProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setFocused(true);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { patientService } = await import('@/services/patientService');
        const list = await patientService.search(query.trim());
        setResults(Array.isArray(list) ? list : []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  const handleSubmitSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = query.trim();
    setFocused(false);
    if (!q) {
      navigate('/patient/search');
      return;
    }
    navigate(`/patient/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <header className="bg-white/95 backdrop-blur-xs border-b border-slate-200 px-5 h-14 flex items-center justify-between sticky top-0 z-30">
      <div className="min-w-0 flex items-center gap-3">
        {onToggleSidebar && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex h-8 w-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            onClick={onToggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </Button>
        )}
        <div className="min-w-0">
          <h1 className="text-base font-bold tracking-tight text-slate-900 truncate">{title}</h1>
          {subtitle && (
            <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
          )}
        </div>
        {role === 'nurse' && (
          <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200/80 text-[11px] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Active Session
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 flex-shrink-0">
        {/* Connection status */}
        <div className="hidden md:block">
          <OfflineIndicator />
        </div>

        {/* Live Global Patient Lookup */}
        <div ref={containerRef} className="relative hidden lg:block">
          <form onSubmit={handleSubmitSearch} className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <Input
              ref={searchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setFocused(true)}
              placeholder="Search patient (name, PID, phone)…"
              className="pl-8 pr-12 w-72 h-9 rounded-lg bg-slate-50 border-slate-200 focus:bg-white focus:border-teal-600 text-xs transition-colors"
            />
            {loading ? (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-slate-400" />
            ) : (
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-400">
                ⌘K
              </kbd>
            )}
          </form>

          {focused && query.trim().length >= 2 && (
            <div className="absolute right-0 top-11 w-80 rounded-xl border bg-card shadow-lg z-50 overflow-hidden">
              {results.length === 0 ? (
                <div className="p-3 text-xs text-muted-foreground text-center">
                  {loading ? 'Searching registry…' : 'No matching patients found'}
                </div>
              ) : (
                <ScrollArea className="max-h-72">
                  <div className="divide-y">
                    {results.slice(0, 7).map((p: any) => {
                      const pid = p.id || p._id;
                      const fullName = [p.firstName, p.lastName].filter(Boolean).join(' ').trim() || 'Unnamed Patient';
                      return (
                        <button
                          key={pid || p.patientId}
                          type="button"
                          onClick={() => {
                            setFocused(false);
                            setQuery('');
                            navigate(`/patient/${pid}`);
                          }}
                          className="w-full px-3 py-2.5 text-left hover:bg-muted/50 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground truncate">{fullName}</p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              <span className="font-mono">{p.patientId || 'MRN N/A'}</span>
                              {p.age ? ` · ${p.age}y` : ''}
                              {p.phone ? ` · ${p.phone}` : ''}
                            </p>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </ScrollArea>
              )}
              <button
                type="button"
                onClick={() => handleSubmitSearch()}
                className="w-full border-t bg-muted/30 px-3 py-2 text-[11px] font-medium text-primary hover:bg-muted/60 text-center"
              >
                Open full search for &ldquo;{query.trim()}&rdquo;
              </button>
            </div>
          )}
        </div>

        {/* Mobile search trigger */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => navigate('/patient/search')}
          className="lg:hidden h-9 w-9"
          title="Search patients"
        >
          <Search className="w-4 h-4" />
        </Button>
      </div>
    </header>
  );
}
