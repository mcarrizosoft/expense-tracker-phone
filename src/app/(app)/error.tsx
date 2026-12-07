"use client"

import { AlertCircleIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md items-center">
      <Card className="w-full">
        <CardHeader>
          <AlertCircleIcon className="mb-2 size-6 text-destructive" />
          <CardTitle as="h1">No pudimos cargar esta pantalla</CardTitle>
          <CardDescription>
            Tus datos no fueron modificados. Revisá tu conexión y volvé a intentarlo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button className="w-full" onClick={reset}>Reintentar</Button>
        </CardContent>
      </Card>
    </div>
  )
}
