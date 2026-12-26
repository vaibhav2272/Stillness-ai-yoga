import { siteConfig } from "@/config/site";

export function PublicFooter() {
  return (
    <footer className="border-t border-border-soft bg-surface/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-slate-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <p>{siteConfig.name} — Base layout scaffold</p>
        <p>Calm, responsive wellness architecture for clients, coaches &amp; admins.</p>
      </div>
    </footer>
  );
}
