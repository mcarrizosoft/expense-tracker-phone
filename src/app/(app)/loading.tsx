function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-xl bg-muted ${className}`} />
}

export default function Loading() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-label="Cargando contenido">
      <span className="sr-only" role="status">Cargando contenido…</span>
      <div className="flex items-center justify-between">
        <Skeleton className="size-10" />
        <Skeleton className="h-6 w-36" />
        <Skeleton className="size-10" />
      </div>
      <Skeleton className="h-64 w-full" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-36 w-full" />
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  )
}
