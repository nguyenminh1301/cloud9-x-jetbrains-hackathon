import { Button, Group, Stack, Text, Title } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { useTeams } from '../api/hooks'
import { ErrorHint } from '../scout/TeamColumn'
import { tokens } from '../theme'
import { useRoute } from './router'

/** Shown by Plan and the live series board until both teams are chosen; when the team list cannot load, it shows why instead. */
export function EmptyTeams() {
  const { t } = useTranslation()
  const [, setPage] = useRoute()
  const teams = useTeams()
  if (teams.isError) return <ErrorHint error={teams.error} />
  return (
    <Stack p="xl" gap="xs" align="flex-start" style={{ border: `1px dashed ${tokens.border}`, borderRadius: 6 }}>
      <Title order={2} fz={16}>
        {t('empty.title')}
      </Title>
      <Text c="dimmed">{t('empty.body')}</Text>
      <Group gap="sm" mt="xs">
        <Button onClick={() => setPage('scout')}>{t('empty.goScout')}</Button>
        <Button variant="subtle" color="gray" onClick={() => setPage('start')}>
          {t('empty.watchReplay')}
        </Button>
      </Group>
    </Stack>
  )
}
