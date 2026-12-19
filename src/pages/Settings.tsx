import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSync } from '@/context/SyncContext';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Shield,
  Database,
  Tag,
  Printer,
  FileEdit,
  FileCheck,
  Wifi,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowRight,
  type LucideIcon,
} from 'lucide-react';

const isDesktopApp = () => typeof window !== 'undefined' && Boolean((window as any).electronAPI?.setServerUrl);

export default function Settings() {
  const { connectionMode, lanBackendUrl, setServerUrl, isApiReachable } = useSync();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [serverIp, setServerIp] = useState(lanBackendUrl || '');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleTestConnection = async () => {
    const url = serverIp.trim();
    if (!url) return;
    // Ensure it starts with http
    const fullUrl = url.startsWith('http') ? url : `http://${url}`;
    setTesting(true);
    setTestResult(null);
    const error = await setServerUrl(fullUrl);
    setTesting(false);
    if (error) {
      setTestResult({ ok: false, msg: error });
    } else {
      setTestResult({ ok: true, msg: 'Connected successfully!' });
    }
  };

  // Every card opens a real, working settings page (the old cards were static mocks).
  const settingsSections: Array<{ id: string; title: string; description: string; icon: LucideIcon; to: string }> = [
    { id: 'branches', title: 'Branches & APIs', description: 'Branch details, LIS and CAF connections', icon: Building2, to: '/admin/branches' },
    { id: 'staff', title: 'Staff & roles', description: 'User accounts, roles and branch assignment', icon: Shield, to: '/admin/users' },
    { id: 'pricing', title: 'Service pricing', description: 'Consultation and service fees per branch', icon: Tag, to: '/admin/service-pricing' },
    { id: 'printers', title: 'Printers', description: 'Receipt and label printer setup', icon: Printer, to: '/admin/printers' },
    { id: 'templates', title: 'Report templates', description: 'Lab report and letter layouts', icon: FileEdit, to: '/admin/report-template' },
    { id: 'audit', title: 'Audit logs', description: 'Who changed what, and when', icon: FileCheck, to: '/admin/audit-logs' },
    { id: 'backups', title: 'Backups', description: 'Daily database backups and downloads', icon: Database, to: '/admin?tab=admin_system' },
    { id: 'connection', title: 'Connection', description: 'Server address and live-update status', icon: Wifi, to: '/admin/connection-settings' },
  ];

  return (
    <RoleLayout title="System settings" subtitle="Where each part of the system is configured" role="admin" userName={profile?.fullName}>
      <div className="max-w-4xl">
        {/* Server Connection (desktop app only: the web build's server is fixed at build time) */}
        {isDesktopApp() && (
        <div className="bg-card border rounded-lg p-6 mb-6">
          <div className="flex items-center gap-2 mb-4">
            <Wifi className="w-5 h-5 text-primary" />
            <h2 className="font-semibold text-lg">Server Connection</h2>
            <span className={`ml-auto text-xs px-2 py-1 rounded-full ${
              connectionMode === 'online' ? 'bg-status-normal/15 text-status-normal' :
              connectionMode === 'lan-only' ? 'bg-primary/10 text-primary' :
              'bg-status-critical/15 text-status-critical'
            }`}>
              {connectionMode === 'online' ? 'Online' : connectionMode === 'lan-only' ? 'LAN Connected' : 'Offline'}
            </span>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            If the app can't find the server automatically, enter the server IP address here.
            Both machines must be on the same WiFi network.
          </p>
          <div className="flex gap-3 items-start">
            <div className="flex-1">
              <label className="text-sm font-medium text-muted-foreground">Server Address</label>
              <Input
                className="mt-1"
                placeholder="e.g. 192.168.1.100:3000"
                value={serverIp}
                onChange={(e) => { setServerIp(e.target.value); setTestResult(null); }}
              />
              {isApiReachable && lanBackendUrl && (
                <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  Currently connected to {lanBackendUrl}
                </p>
              )}
            </div>
            <Button
              className="mt-6"
              onClick={handleTestConnection}
              disabled={testing || !serverIp.trim()}
            >
              {testing ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              {testing ? 'Testing…' : 'Connect'}
            </Button>
          </div>
          {testResult && (
            <div className={`mt-3 flex items-center gap-2 text-sm ${testResult.ok ? 'text-green-600' : 'text-red-600'}`}>
              {testResult.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
              {testResult.msg}
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-3">
            Tip: On the server computer, find its IP with <code>ipconfig</code> (Windows) or <code>ifconfig</code> (Mac/Linux).
            The default port is <code>3000</code>.
          </p>
        </div>
        )}

        {/* Settings Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {settingsSections.map(section => (
            <button
              type="button"
              key={section.id}
              onClick={() => navigate(section.to)}
              className="bg-card border rounded-lg p-5 text-left hover:shadow-md hover:border-foreground/20 transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-start gap-4">
                <div className="p-3 rounded-lg bg-primary/10">
                  <section.icon className="w-6 h-6 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{section.title}</h3>
                  <p className="text-sm text-muted-foreground mt-1">{section.description}</p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </div>
            </button>
          ))}
        </div>
      </div>
    </RoleLayout>
  );
}
