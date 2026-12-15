/**
 * The one z-index scale of the player's own surfaces (inside the skin's container). Classes are written whole so Tailwind sees them.
 * Low to high: the picture and its bands (z-[1]/z-[2]) < resting surfaces (pause, end screen, title) < the control bar and what sits
 * just above it (skip intro) < the stage's centre line, which speaks over everything but the controls' menus.
 */
export const LAYER = {
  resting: 'z-20',
  aboveControls: 'z-30',
  stage: 'z-40',
} as const;
