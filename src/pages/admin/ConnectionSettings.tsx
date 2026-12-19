import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ConnectionStatusDetailed } from '@/components/connection/ConnectionStatus';
import { getConfiguredApiBaseUrl, joinApiUrl } from '@/services/apiUrl';
import { Server, RefreshCw, AlertCircle, CheckCircle, Info } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useWebSocket } from '@/context/WebSocketContext';

/**
 * Read-only connection diagnostics.
 *
 * The API and realtime socket URLs are fixed at build time (VITE_API_URL), so
 * this page no longer pretends to switch servers: an editable form here saved
 * settings that nothing used (and 400'd on the backend). On the desktop app the
 * LAN server is chosen from Settings → Server.
 */
export default function ConnectionSettings() {
  const { profile } = useAuth();
  const { isConnected } = useWebSocket();
  const apiUrl = getConfiguredApiBaseUrl();
  const socketUrl = `${apiUrl}/realtime`;
  const [test, setTest] = useState<{ status: 'idle' | 'testing' | 'success' | 'failed'; message: string }>({
    status: 'idle',
    message: '',
  });

  const handleTest = async () => {
    setTest({ status: 'testing', message: 'Testing connection...' });
    const started = performance.now();
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(joinApiUrl(apiUrl, '/health'), { signal: controller.signal });
      clearTimeout(timeoutId);
      const ms = Math.round(performance.now() - started);
      if (response.ok) {
        setTest({ status: 'success', message: `Server reachable (${ms} ms)` });
      } else {
        setTest({ status: 'failed', message: `Server answered with HTTP ${response.status}` });
      }
    } catch (error) {
      setTest({
        status: 'failed',
        message: error instanceof Error && error.name === 'AbortError'
          ? 'Timed out after 8 seconds'
          : 'Cannot reach the server',
      });
    }
  };

  return (
    <RoleLayout
      title="Connection"
      subtitle="Which server this app talks to, and whether it is reachable"
      role="admin"
      userName={profile?.fullName || profile?.email}
    >
      <div className="max-w-4xl space-y-6">
        <ConnectionStatusDetailed />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-5 w-5" />
              Active server
            </CardTitle>
            <CardDescription>These addresses are read-only.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-[10rem_1fr]">
              <dt className="text-muted-foreground">API address</dt>
              <dd className="break-all font-mono">{apiUrl}</dd>
              <dt className="text-muted-foreground">Live updates</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span className="break-all font-mono">{socketUrl}</span>
                <span className={isConnected ? 'text-success' : 'text-warning'}>
                  {isConnected ? 'Connected' : 'Not connected'}
                </span>
              </dd>
            </dl>

            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={handleTest} disabled={test.status === 'testing'} variant="outline">
                <RefreshCw className={`mr-2 h-4 w-4 ${test.status === 'testing' ? 'animate-spin' : ''}`} />
                Test connection
              </Button>
              {test.status !== 'idle' && (
                <span
                  className={`flex items-center gap-2 text-sm ${
                    test.status === 'success' ? 'text-success' : test.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'
                  }`}
                  role="status"
                >
                  {test.status === 'success' && <CheckCircle className="h-4 w-4" />}
                  {test.status === 'failed' && <AlertCircle className="h-4 w-4" />}
                  {test.message}
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription className="space-y-1 text-sm">
            <p>
              The web app's server address is set when the app is built (<code className="font-mono">VITE_API_URL</code>).
              To point the web app at a different server, rebuild and redeploy it.
            </p>
            <p>On the desktop app, choose a local network server from Settings.</p>
          </AlertDescription>
        </Alert>
      </div>
    </RoleLayout>
  );
}
