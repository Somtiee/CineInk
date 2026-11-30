"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { ModeBadge } from "./ModeBadge";
import { Wordmark } from "./brand/Logo";
import { ThemeToggle } from "./brand/ThemeToggle";

export const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/studio", label: "Studio" },
  { href: "/read", label: "Reader" },
  { href: "/connect", label: "GPU Connect" },
  { href: "/evidence", label: "GPU Evidence" },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/88 backdrop-blur-md">
      <div className="container-cine flex h-16 items-center gap-6">
        <Link href="/" aria-label="Cineink home" className="shrink-0">
          <Wordmark />
        </Link>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {NAV.map((n) => {
            const active = path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`relative whitespace-nowrap rounded-full px-2.5 py-1.5 text-sm transition hover:text-fg xl:px-3.5 ${active ? "text-fg" : "text-muted"}`}
              >
                {n.label}
                {active && <span aria-hidden className="absolute inset-x-2.5 -bottom-[17px] h-px bg-gold xl:inset-x-3.5" />}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ModeBadge />
          <ThemeToggle />
          <Link href="/dashboard" className="btn-primary hidden min-h-9 whitespace-nowrap px-4 sm:inline-flex lg:hidden xl:inline-flex">
            Enter Studio <ArrowUpRight size={15} />
          </Link>
          <button
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" className="border-t border-line lg:hidden" aria-label="Mobile">
          <ul className="container-cine py-3">
            {NAV.map((n, i) => (
              <li key={n.href}>
                <Link href={n.href} onClick={() => setOpen(false)} className="flex items-baseline gap-4 border-b border-line py-3.5 last:border-0">
                  <span className="font-mono text-[11px] text-muted">{String(i + 1).padStart(2, "0")}</span>
                  <span className="font-display text-2xl">{n.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
