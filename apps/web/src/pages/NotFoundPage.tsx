import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-zinc-950 px-4 text-zinc-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.16),transparent_55%)]" />
      <div className="relative flex max-w-md flex-col items-center text-center">
        <div className="mb-5 flex size-16 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-500">
          <Compass className="size-8" />
        </div>
        <div className="text-5xl font-black tracking-tight text-white">404</div>
        <h1 className="mt-3 text-lg font-semibold text-zinc-200">This page doesn’t exist</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">
          The page may have been moved, or the link might be incomplete. Your library is still right where you left it.
        </p>
        <Link to="/" className="btn btn-primary mt-6">
          <ArrowLeft className="size-4" /> Back to library
        </Link>
      </div>
    </div>
  );
}
