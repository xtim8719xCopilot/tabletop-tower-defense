/**
 * Device — a single touch/coarse-pointer detection used to tailor input hints (tap vs. click
 * wording, gesture instructions) and the render-quality tier for phones/tablets. Coarse-pointer is
 * the standards-based signal; touch-point count is a fallback for browsers that misreport it.
 */
export const IS_TOUCH: boolean =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches === true || navigator.maxTouchPoints > 0);
