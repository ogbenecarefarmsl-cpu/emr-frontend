import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { usePrinterContext } from '@/context/PrinterContext';
import { usbPrinterService } from '@/services/usbPrinterService';
import { btPrinterService } from '@/services/bluetoothPrinterService';
import { buildReceiptESCPOS, buildTestReceiptESCPOS } from '@/utils/escpos';
import { Panel } from '@/components/dashboard/DashboardKit';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Printer,
  Usb,
  Bluetooth,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  TestTube2,
  Info,
} from 'lucide-react';
import { toast } from 'sonner';
import { useMyBranch } from '@/hooks/useBranch';

export default function PrinterSetup() {
  const { profile } = useAuth();
  const { data: branch } = useMyBranch();
  const {
    settings,
    updateThermalSettings,
    thermalDevice,
    thermalConnected,
    webUsbSupported,
    btDevice,
    btConnected,
    btSupported,
    btReconnecting,
    btReconnectAttempt,
    connectThermalPrinter,
    disconnectThermalPrinter,
    connectBtPrinter,
    disconnectBtPrinter,
    reconnectBtPrinter,
  } = usePrinterContext();

  const [connectingThermal, setConnectingThermal] = useState(false);
  const [disconnectingThermal, setDisconnectingThermal] = useState(false);
  const [connectingBt, setConnectingBt] = useState(false);
  const [disconnectingBt, setDisconnectingBt] = useState(false);
  const [testPrintingThermal, setTestPrintingThermal] = useState(false);
  const [testPrintingBt, setTestPrintingBt] = useState(false);
  const [showZadigGuide, setShowZadigGuide] = useState(false);

  const handleConnect = async () => {
    setConnectingThermal(true);
    try {
      await connectThermalPrinter();
      toast.success('Thermal printer connected successfully');
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : null) ?? 'Failed to connect printer';
      if (msg.includes('No device selected')) {
        toast.info('No device was selected');
      } else if (msg.startsWith('ACCESS_DENIED')) {
        setShowZadigGuide(true);
        toast.error(
          'Access denied — the USB driver needs to be replaced. Ask your admin to run the Zadig setup.',
          { duration: 8000 },
        );
      } else {
        toast.error(msg);
      }
    } finally {
      setConnectingThermal(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnectingThermal(true);
    try {
      await disconnectThermalPrinter();
      toast.success('Printer disconnected');
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : null) ?? 'Failed to disconnect printer';
      toast.error(msg);
    } finally {
      setDisconnectingThermal(false);
    }
  };

  const handleBtConnect = async () => {
    setConnectingBt(true);
    try {
      await connectBtPrinter();
      toast.success('Bluetooth printer connected successfully');
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : null) ?? 'Failed to connect Bluetooth printer';
      if (msg?.includes('User cancelled')) {
        toast.info('Bluetooth pairing cancelled');
      } else {
        toast.error(msg || 'Failed to connect Bluetooth printer');
      }
    } finally {
      setConnectingBt(false);
    }
  };

  const handleBtDisconnect = async () => {
    setDisconnectingBt(true);
    try {
      await disconnectBtPrinter();
      toast.success('Bluetooth printer disconnected');
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : null) ?? 'Failed to disconnect';
      toast.error(msg);
    } finally {
      setDisconnectingBt(false);
    }
  };

  const handleBtReconnect = async () => {
    try {
      const ok = await reconnectBtPrinter();
      if (ok) {
        toast.success('Bluetooth printer reconnected');
      } else {
        toast.info('Could not reconnect automatically. Select your printer from the list.');
      }
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : null) ?? 'Reconnect failed';
      if (msg?.includes('User cancelled')) {
        toast.info('Reconnect cancelled');
      } else {
        toast.error(msg);
      }
    }
  };

  const handleTestPrint = async () => {
    setTestPrintingThermal(true);
    try {
      if (!thermalConnected) {
        const ok = await usbPrinterService.autoConnect();
        if (!ok) throw new Error('Printer not connected. Please connect first.');
      }
      const bytes = buildTestReceiptESCPOS(branch);
      await usbPrinterService.print(bytes);
      toast.success('Test receipt sent to USB printer');
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : null) ?? 'Test print failed';
      toast.error(msg);
    } finally {
      setTestPrintingThermal(false);
    }
  };

  const handleBtTestPrint = async () => {
    setTestPrintingBt(true);
    try {
      if (!btConnected) {
        const ok = await btPrinterService.autoConnect();
        if (!ok) throw new Error('Bluetooth printer not connected. Please connect first.');
      }
      const bytes = buildTestReceiptESCPOS(branch);
      await btPrinterService.print(bytes);
      toast.success('Test receipt sent to Bluetooth printer');
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : null) ?? 'Test print failed';
      toast.error(msg);
    } finally {
      setTestPrintingBt(false);
    }
  };

  const deviceLabel = thermalDevice
    ? thermalDevice.productName
      ? `${thermalDevice.productName} (${thermalDevice.manufacturerName ?? ''})`.trim().replace(/\s+/g, ' ')
      : `VID:${thermalDevice.vendorId.toString(16).toUpperCase().padStart(4, '0')} PID:${thermalDevice.productId.toString(16).toUpperCase().padStart(4, '0')}`
    : null;

  const statusBadge = (connected: boolean) => (
    <Badge variant={connected ? 'success' : 'neutral'}>
      {connected ? (
        <><CheckCircle2 className="mr-1 h-3 w-3" aria-hidden /> Connected</>
      ) : (
        <><XCircle className="mr-1 h-3 w-3" aria-hidden /> Disconnected</>
      )}
    </Badge>
  );

  return (
    <RoleLayout
      title="Printer setup"
      subtitle="Connect the receipt printer on this computer"
      role="receptionist"
      userName={profile?.fullName}
    >
      <div className="mx-auto max-w-2xl space-y-4">
        {/* Bluetooth thermal printer */}
        <Panel
          title="Bluetooth thermal printer"
          description="58 mm / 80 mm Bluetooth thermal"
          icon={Bluetooth}
          actions={statusBadge(btConnected)}
          bodyClassName="space-y-4"
        >
          {btDevice && (
            <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
              <Printer className="h-4 w-4 shrink-0" aria-hidden />
              <span className="truncate">{btDevice.name}</span>
            </div>
          )}

          {!btSupported && (
            <Alert className="border-critical/30 bg-critical/10 text-critical">
              <AlertTriangle className="h-4 w-4 !text-critical" />
              <AlertDescription>
                This browser cannot use Bluetooth printers. Open the app in{' '}
                <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>.
              </AlertDescription>
            </Alert>
          )}

          {btReconnecting && !btConnected && (
            <Alert className="border-info/30 bg-info/10">
              <RefreshCw className="h-4 w-4 animate-spin !text-info" />
              <AlertDescription>
                Reconnecting to printer{btReconnectAttempt > 0 ? ` (attempt ${btReconnectAttempt})` : ''}…
                If this takes too long, click <strong>Connect Bluetooth</strong> to pair again.
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap gap-2">
            {!btConnected ? (
              <>
                <Button className="h-10" onClick={handleBtConnect} disabled={!btSupported || connectingBt || btReconnecting}>
                  {connectingBt ? (
                    <><RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden />Pairing…</>
                  ) : (
                    <><Bluetooth className="mr-2 h-4 w-4" aria-hidden />Connect Bluetooth</>
                  )}
                </Button>
                {btDevice && (
                  <Button
                    variant="outline"
                    className="h-10"
                    onClick={handleBtReconnect}
                    disabled={!btSupported || btReconnecting}
                  >
                    {btReconnecting ? (
                      <><RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden />Reconnecting{btReconnectAttempt > 0 ? ` (attempt ${btReconnectAttempt})` : ''}…</>
                    ) : (
                      <><RefreshCw className="mr-2 h-4 w-4" aria-hidden />Reconnect</>
                    )}
                  </Button>
                )}
              </>
            ) : (
              <Button variant="outline" className="h-10" onClick={handleBtDisconnect} disabled={disconnectingBt}>
                {disconnectingBt ? (
                  <><RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden />Disconnecting…</>
                ) : (
                  <><XCircle className="mr-2 h-4 w-4" aria-hidden />Disconnect</>
                )}
              </Button>
            )}

            <Button
              variant="outline"
              className="h-10"
              onClick={handleBtTestPrint}
              disabled={testPrintingBt || !btConnected}
            >
              {testPrintingBt ? (
                <><RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden />Printing…</>
              ) : (
                <><TestTube2 className="mr-2 h-4 w-4" aria-hidden />Test print</>
              )}
            </Button>
          </div>
        </Panel>

        {/* USB thermal printer */}
        <Panel
          title="USB thermal printer"
          description="Xprinter · 80 mm USB thermal"
          icon={Usb}
          actions={statusBadge(thermalConnected)}
          bodyClassName="space-y-4"
        >
          {deviceLabel && (
            <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
              <Printer className="h-4 w-4 shrink-0" aria-hidden />
              <span className="truncate">{deviceLabel}</span>
            </div>
          )}

          {!webUsbSupported && (
            <Alert className="border-critical/30 bg-critical/10 text-critical">
              <AlertTriangle className="h-4 w-4 !text-critical" />
              <AlertDescription>
                This browser cannot use USB printers. Open the app in{' '}
                <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>.
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap gap-2">
            {!thermalConnected ? (
              <Button className="h-10" onClick={handleConnect} disabled={!webUsbSupported || connectingThermal}>
                {connectingThermal ? (
                  <><RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden />Connecting…</>
                ) : (
                  <><Usb className="mr-2 h-4 w-4" aria-hidden />Connect USB</>
                )}
              </Button>
            ) : (
              <Button variant="outline" className="h-10" onClick={handleDisconnect} disabled={disconnectingThermal}>
                {disconnectingThermal ? (
                  <><RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden />Disconnecting…</>
                ) : (
                  <><XCircle className="mr-2 h-4 w-4" aria-hidden />Disconnect</>
                )}
              </Button>
            )}

            <Button
              variant="outline"
              className="h-10"
              onClick={handleTestPrint}
              disabled={testPrintingThermal || !thermalConnected}
            >
              {testPrintingThermal ? (
                <><RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden />Printing…</>
              ) : (
                <><TestTube2 className="mr-2 h-4 w-4" aria-hidden />Test print</>
              )}
            </Button>
          </div>

          <Accordion
            type="single"
            collapsible
            value={showZadigGuide ? 'setup' : undefined}
            onValueChange={v => setShowZadigGuide(v === 'setup')}
          >
            <AccordionItem value="setup" className="border-b-0">
              <AccordionTrigger className={`text-left text-sm ${showZadigGuide ? 'text-critical' : ''}`}>
                <span className="flex items-center gap-2">
                  <Info className={`h-4 w-4 shrink-0 ${showZadigGuide ? 'text-critical' : 'text-muted-foreground'}`} aria-hidden />
                  {showZadigGuide
                    ? 'Action required: replace the USB driver (see steps below)'
                    : 'Having trouble connecting via USB? See setup instructions'}
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <div className="space-y-3 pt-1 text-sm text-muted-foreground">
                  <p>
                    Windows installs a USB printer driver by default that{' '}
                    <strong>blocks WebUSB access</strong>. The driver must be replaced
                    with WinUSB using the free <strong>Zadig</strong> tool.
                  </p>
                  <ol className="list-inside list-decimal space-y-1 pl-2">
                    <li>Download Zadig from <strong>zadig.akeo.ie</strong></li>
                    <li>Connect the Xprinter via USB and power it on</li>
                    <li>Open Zadig → <em>Options → List All Devices</em></li>
                    <li>Select <strong>Xprinter</strong> from the dropdown</li>
                    <li>In the driver box on the right, choose <strong>WinUSB</strong></li>
                    <li>Click <strong>Replace Driver</strong> and wait ~30 s</li>
                    <li>Return here and click <strong>Connect USB</strong></li>
                  </ol>
                  <Alert className="border-warning/30 bg-warning/10">
                    <AlertTriangle className="h-4 w-4 !text-warning" />
                    <AlertDescription>
                      This only needs to be done once per computer. After replacing the
                      driver, the browser can talk directly to the printer — no print
                      dialog needed.
                    </AlertDescription>
                  </Alert>
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </Panel>

        {/* Shared settings */}
        <Panel title="Receipt settings" flush>
          <div className="divide-y">
            <div className="flex items-center justify-between gap-4 p-4">
              <div className="space-y-0.5">
                <Label htmlFor="thermal-enabled" className="text-sm font-medium">
                  Enable thermal printing
                </Label>
                <p className="text-xs text-muted-foreground">
                  Print receipts directly to thermal printer
                </p>
              </div>
              <Switch
                id="thermal-enabled"
                checked={settings.thermal.enabled}
                onCheckedChange={(checked) => updateThermalSettings({ enabled: checked })}
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-4">
              <div className="space-y-0.5">
                <Label htmlFor="thermal-copies" className="text-sm font-medium">
                  Number of copies
                </Label>
                <p className="text-xs text-muted-foreground">
                  1 = patient copy only, 2 = patient + clinic copy
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  variant={settings.thermal.copies === 1 ? 'default' : 'outline'}
                  className="h-10 w-10 tabular-nums"
                  onClick={() => updateThermalSettings({ copies: 1 })}
                >
                  1
                </Button>
                <Button
                  variant={settings.thermal.copies === 2 ? 'default' : 'outline'}
                  className="h-10 w-10 tabular-nums"
                  onClick={() => updateThermalSettings({ copies: 2 })}
                >
                  2
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 p-4">
              <div className="space-y-0.5">
                <Label htmlFor="thermal-auto" className="text-sm font-medium">
                  Auto-print on payment
                </Label>
                <p className="text-xs text-muted-foreground">
                  Automatically print receipts when payment is confirmed
                </p>
              </div>
              <Switch
                id="thermal-auto"
                checked={settings.thermal.autoPrintOnPayment}
                onCheckedChange={(checked) => updateThermalSettings({ autoPrintOnPayment: checked })}
              />
            </div>
          </div>
        </Panel>
      </div>
    </RoleLayout>
  );
}
