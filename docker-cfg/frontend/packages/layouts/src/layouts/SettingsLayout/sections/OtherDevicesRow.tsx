'use client';

import React, { useState } from 'react';
import { Loader2, MonitorSmartphone } from 'lucide-react';

import { auth } from '@djangocfg/api';
import { Button, SettingRow } from '@djangocfg/ui-core/components';
import { toast } from '@djangocfg/ui-core/hooks';

import { profileLogger } from '../../../utils/logger';
import { useSettingsCopy } from '../i18n';
import type { OtherDevicesOptions } from '../types';

/** "Sign out everywhere else": every other session ends, this device goes on with a new one. */
export const OtherDevicesRow: React.FC<OtherDevicesOptions & { apiKeys?: boolean }> = ({ aiApps = false, note, apiKeys = true }) => {
  const copy = useSettingsCopy().otherDevices;
  const [busy, setBusy] = useState(false);

  const signOutOthers = async () => {
    const sure = await window.dialog.confirm({
      title: copy.confirmTitle,
      message: [copy.confirmText, apiKeys && copy.confirmApiKey, aiApps && copy.confirmAiApps].filter(Boolean).join(' '),
      confirmText: copy.confirm,
      cancelText: copy.cancel,
      variant: 'destructive',
    });
    if (!sure) return;

    setBusy(true);
    try {
      await auth.signOutOthers();
      toast.success(copy.done);
    } catch (error) {
      profileLogger.error('Could not sign out the other devices:', error);
      toast.error(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingRow
      label={copy.title}
      description={note ? <>{copy.hint} {note}</> : copy.hint}
      action={
        <Button variant="outline" size="sm" onClick={signOutOthers} disabled={busy} className="shrink-0" aria-label={`${copy.confirm}: ${copy.title}`}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <MonitorSmartphone className="size-4" />}
          {copy.confirm}
        </Button>
      }
    />
  );
};
