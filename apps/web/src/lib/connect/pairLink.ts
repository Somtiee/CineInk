/**
 * One-click pairing: CINEINK Connect opens `<site>/connect#pair=ABCD-EFGH`. The code is in the URL
 * fragment, which browsers never send to any server. The page reads it once and removes it from the
 * address bar before pairing.
 */
export function readPairFragment(hash: string): string | null {
  const m = /^#pair=([A-Z0-9]{4}-?[A-Z0-9]{4})$/i.exec(hash.trim());
  return m ? m[1].toUpperCase() : null;
}
