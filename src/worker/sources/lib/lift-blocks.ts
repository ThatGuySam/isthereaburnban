import { BLOCKED_HOSTS } from "./blocked-hosts";

/**
 * Test helper. Runs a reader against its captures as if the blocked list were empty, which is what
 * deleting a line does. Returns the function that restores the list.
 */
export function liftBlocks() {
  const saved = { ...BLOCKED_HOSTS };
  for (const host of Object.keys(BLOCKED_HOSTS)) delete BLOCKED_HOSTS[host];
  return () => { Object.assign(BLOCKED_HOSTS, saved); };
}
