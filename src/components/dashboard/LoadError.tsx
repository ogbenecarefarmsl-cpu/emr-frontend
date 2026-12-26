import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { apiErrorMessage } from '@/lib/apiError';

interface LoadErrorProps {
  title: string;
  error?: unknown;
  onRetry?: () => void;
}

/** Shown when a query fails, so a failed load never looks like an empty list. */
export function LoadError({ title, error, onRetry }: LoadErrorProps) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <AlertTriangle className="mb-3 h-6 w-6 text-critical" aria-hidden />
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">
        {apiErrorMessage(error, 'Check the connection and try again.')}
      </p>
      {onRetry && (
        <Button variant="outline" className="mt-4 h-10 gap-2" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" aria-hidden />
          Retry
        </Button>
      )}
    </div>
  );
}

export default LoadError;
