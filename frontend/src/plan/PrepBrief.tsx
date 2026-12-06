import { Box, Button, Group, Text } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { useHealth } from '../api/hooks'
import type { BriefRequest } from '../api/types'
import { formatNumber } from '../i18n/format'
import { ErrorHint } from '../scout/TeamColumn'
import { tokens } from '../theme'
import { useBriefWriter } from './BriefContext'

/** Spec F-10: an optional written brief of the scout and the plan, shown only when the server has an API key. */
export function PrepBrief({ request, stale }: { request: BriefRequest; stale: boolean }) {
  const { t, i18n } = useTranslation()
  const health = useHealth()
  // A brief written earlier in this session for this same plan comes back when the page is opened again.
  const brief = useBriefWriter(request)
  const written = brief.brief
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  if (!health.data?.brief) return null

  const write = () => {
    setCopy('idle')
    brief.write()
  }
  const copyText = async () => {
    if (!written) return
    try {
      await navigator.clipboard.writeText(written.text)
      setCopy('copied')
    } catch {
      setCopy('failed')
    }
  }
  // 502: the model's answer was refused by the server's checks or the service failed; its message says which.
  const upstream = brief.error instanceof ApiError && brief.error.status === 502

  return (
    <Box component="section" aria-label={t('plan.brief.section')} style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Group gap={8} px={16} py={10} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Text fw={600}>{t('plan.brief.title')}</Text>
        <Group gap="xs" ml="auto">
          {written && (
            <Button variant="subtle" color="gray" size="xs" onClick={copyText}>
              {copy === 'copied' ? t('plan.brief.copied') : t('plan.brief.copy')}
            </Button>
          )}
          <Button variant="default" size="xs" onClick={write} loading={brief.isPending} disabled={stale}>
            {written || brief.error ? t('plan.brief.writeAgain') : t('plan.brief.write')}
          </Button>
        </Group>
      </Group>
      <Box p={16}>
        {/* The server checks the brief's numbers against English text, so the brief itself stays English. */}
        {i18n.language !== 'en' && (
          <Text c="dimmed" fz="xs" mb={8}>
            {t('plan.brief.englishOnly')}
          </Text>
        )}
        {brief.isPending ? (
          <Text c="dimmed" fz="sm">
            {t('plan.brief.writing')}
          </Text>
        ) : upstream ? (
          <Text c="red" fz="sm" role="alert">
            {t('plan.brief.refused', { message: brief.error?.message })}
          </Text>
        ) : brief.error ? (
          <ErrorHint error={brief.error} />
        ) : written ? (
          <>
            <Text fz="sm" lang="en" style={{ whiteSpace: 'pre-line' }}>
              {written.text}
            </Text>
            <Text c="dimmed" fz="xs" mt={8}>
              {t('plan.brief.credit', { model: written.model, seconds: formatNumber(written.seconds, 1) })}
              {copy === 'failed' && ` ${t('plan.brief.copyBlocked')}`}
            </Text>
          </>
        ) : (
          <Text c="dimmed" fz="sm">
            {t('plan.brief.intro')}
          </Text>
        )}
      </Box>
    </Box>
  )
}
