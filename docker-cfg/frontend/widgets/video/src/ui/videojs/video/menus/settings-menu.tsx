/** @jsxImportSource react */

import { useContext, type ComponentProps } from 'react';

import { CaptionsSubmenu } from '../../ui/captions-submenu';
import { PlaybackRateSubmenu } from '../../ui/playback-rate-submenu';
import { QualityMenu } from '../../ui/quality-menu';
import { SettingsMenu } from '../../ui/settings-menu';
import { ExtraMenuEntries } from '../../../extra-menus';
import { ExtraSettings, QualitySlot } from '../../../extra-settings';
import { qualityRow } from '../../../../core/qualitySlot';

export type VideoSettingsMenuProps = Omit<NonNullable<ComponentProps<typeof SettingsMenu>>, 'children'>;

export function VideoSettingsMenu(props: VideoSettingsMenuProps = {}) {
  return (
    <SettingsMenu {...props}>
      {useContext(ExtraSettings)}
      {qualityRow(useContext(QualitySlot), <QualityMenu />)}
      <ExtraMenuEntries />
      <PlaybackRateSubmenu />
      <CaptionsSubmenu />
    </SettingsMenu>
  );
}
