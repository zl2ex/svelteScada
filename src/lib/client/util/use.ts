export { commitOrRevert, type CommitOrRevertOptions } from "./commitOrRevert";

/**
 * Focuses and selects an input when it mounts.
 *
 * @param node - input or textarea element to focus
 * @param [enabled] - focusing when true (defaults to true)
 */
export function focusOnMount(
  node: HTMLInputElement | HTMLTextAreaElement,
  enabled: boolean = true,
) {
  if (!enabled) return;
  node.focus();
  requestAnimationFrame(() => node.select());
}
