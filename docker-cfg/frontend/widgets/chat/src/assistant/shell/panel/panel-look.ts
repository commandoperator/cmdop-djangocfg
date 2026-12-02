/**
 * How the panel sits in the host's shell. One set for the column, the floating window and the phone sheet, so the three surfaces cannot
 * disagree. The values become classes on the surface root; the look itself is `styles/assistant/panel.css`.
 */
export interface PanelLook {
  /** `own` (default): the panel draws its own header. `host`: the header continues the host's header band (`--panel-header-h`, `-bg`, `-fg`, `-border`). */
  header?: 'own' | 'host';
  /** `inherit` (default): the page theme. `light` / `dark`: ui-core's light or dark tokens scoped to the panel, whatever the page is. */
  tone?: 'inherit' | 'light' | 'dark';
  /** `comfortable` (default, today's sizes) or `compact` (a 14px product body: message size, leading and composer from one table). */
  density?: 'comfortable' | 'compact';
}

/** The classes a surface root carries for `look` (always `assistant-panel`). */
export function panelLookClass({ header = 'own', tone = 'inherit', density = 'comfortable' }: PanelLook = {}): string {
  const classes = ['assistant-panel'];
  if (header === 'host') classes.push('chat-header-host');
  if (tone !== 'inherit') classes.push(tone);
  if (density === 'compact') classes.push('chat-density-compact');
  return classes.join(' ');
}
