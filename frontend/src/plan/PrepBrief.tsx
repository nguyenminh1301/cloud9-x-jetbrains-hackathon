import { Box, Button, Group, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError } from '../api/client'
import { useBrief, useHealth } from '../api/hooks'
import type { PlanRequest } from '../api/types'
import { ErrorHint } from '../scout/TeamColumn'
import { tokens } from '../theme'


/** Spec F-10: an optional written brief of the scout and the plan, shown only when the server has an API key. */
export function PrepBrief({ request, stale }: { request: PlanRequest; stale: boolean }) {
  const health = useHealth()
  const brief = useBrief()
  const queryClient = useQueryClient()
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  if (!health.data?.brief) return null

  const write = () => {
    setCopy('idle')
    brief.mutate(request, {
      // The server lost its key since the page loaded: hide the feature.
      onError: (error) => {
        if (error instanceof ApiError && error.status === 503) void queryClient.invalidateQueries({ queryKey: ['health'] })
      },
    })
  }
  const copyText = async () => {
    if (!brief.data) return
    try {
      await navigator.clipboard.writeText(brief.data.text)
      setCopy('copied')
    } catch {
      setCopy('failed')
    }
  }
  // 502: the model's answer was refused by the server's checks or the service failed; its message says which.
  const upstream = brief.error instanceof ApiError && brief.error.status === 502

  return (
    <Box component="section" aria-label="Prep brief" style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Group gap={8} px={16} py={10} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Text fw={600}>Prep brief</Text>
        <Group gap="xs" ml="auto">
          {brief.data && (
            <Button variant="subtle" color="gray" size="xs" onClick={copyText}>
              {copy === 'copied' ? 'Copied' : 'Copy'}
            </Button>
          )}
          <Button variant="default" size="xs" onClick={write} loading={brief.isPending} disabled={stale}>
            {brief.data || brief.isError ? 'Write again' : 'Write prep brief'}
          </Button>
        </Group>
      </Group>
      <Box p={16}>
        {brief.isPending ? (
          <Text c="dimmed" fz="sm">
            Writing from the numbers above…
          </Text>
        ) : upstream ? (
          <Text c="red" fz="sm" role="alert">
            No brief was shown: {brief.error?.message}.
          </Text>
        ) : brief.isError ? (
          <ErrorHint error={brief.error} />
        ) : brief.data ? (
          <>
            <Text fz="sm" style={{ whiteSpace: 'pre-line' }}>
              {brief.data.text}
            </Text>
            <Text c="dimmed" fz="xs" mt={8}>
              Written by {brief.data.model} in {brief.data.seconds.toFixed(1)} s from the computed numbers only; every
              number in it appears among them.
              {copy === 'failed' && ' Copying is blocked in this browser: select the text and copy it.'}
            </Text>
          </>
        ) : (
          <Text c="dimmed" fz="sm">
            A short written summary of the scout and this plan, for sharing with the staff.
          </Text>
        )}
      </Box>
    </Box>
  )
}
