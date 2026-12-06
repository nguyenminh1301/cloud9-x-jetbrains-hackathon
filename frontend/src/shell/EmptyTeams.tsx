import { Button, Group, Stack, Text, Title } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { tokens } from '../theme'
import { useRoute } from './router'

/** Shown by Plan and the live series board until both teams are chosen. */
export function EmptyTeams() {
  const { t } = useTranslation()
  const [, setPage] = useRoute()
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
