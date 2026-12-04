import { MantineProvider, createTheme } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

export const theme = createTheme({
  primaryColor: 'cyan',
  defaultRadius: 'md',
  fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
})

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, retry: false, refetchOnWindowFocus: false } },
  })
}

interface ProvidersProps {
  children: ReactNode
  client?: QueryClient
  /** "test" turns off Mantine transitions and portals, which jsdom cannot run. */
  env?: 'default' | 'test'
}

export function Providers({ children, client, env = 'default' }: ProvidersProps) {
  return (
    <MantineProvider theme={theme} defaultColorScheme="dark" env={env}>
      <QueryClientProvider client={client ?? makeQueryClient()}>{children}</QueryClientProvider>
    </MantineProvider>
  )
}
