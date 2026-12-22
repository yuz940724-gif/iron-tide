// Acquire the screen before any renderer creates a backing canvas.
const existing = document.getElementById?.('surface') || document.querySelector?.('canvas');
export const canvas = existing || document.createElement('canvas');
if (!existing) document.body?.appendChild?.(canvas);
