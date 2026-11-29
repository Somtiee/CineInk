import Link from "next/link";
import { Wordmark } from "./brand/Logo";

const COLS = [
  { h: "Studio", links: [["/dashboard", "Enter Studio"], ["/read", "Comic Reader"], ["/dashboard", "Library"]] },
  { h: "Transparency", links: [["/evidence", "GPU Evidence"], ["/#live-demo", "Live vs demo"], ["/about", "Credits & licences"]] },
  { h: "Showcase", links: [["/#showcase", "The Lantern Cartographer"], ["/#faq", "FAQ"]] },
];

export function SiteFooter() {
  return (
    <footer className="no-print mt-24 border-t border-line">
      <div className="container-cine grid gap-12 py-14 md:grid-cols-[1.3fr_2fr]">
        <div>
          <Wordmark />
          <p className="mt-4 max-w-xs font-display text-2xl leading-tight text-muted">From imagination to motion.</p>
          <p className="mt-6 max-w-sm text-sm text-muted">
            An independent production studio for original stories. Cineink isn’t affiliated with or endorsed by Vast.ai or any model provider.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {COLS.map((c) => (
            <div key={c.h}>
              <p className="label mb-3">{c.h}</p>
              <ul className="space-y-2 text-sm">
                {c.links.map(([href, label]) => (
                  <li key={href}>
                    <Link href={href} className="text-fg/85 transition hover:text-gold">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-line">
        <div className="container-cine flex flex-wrap items-center justify-between gap-4 py-5 text-xs text-muted">
          <p>© 2026 Cineink · Original stories and characters only · Open models credited on the About page</p>
          <a href="#main" className="hover:text-gold">Back to top ↑</a>
        </div>
      </div>
    </footer>
  );
}
