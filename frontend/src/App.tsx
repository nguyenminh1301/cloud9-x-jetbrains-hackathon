import { AppShell, Container, Group, Tabs, Text, Title } from '@mantine/core'

export const RIOT_NOTICE =
  'Fearless Series Planner is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games ' +
  'or anyone officially involved in producing or managing League of Legends.'

export default function App() {
  return (
    <AppShell header={{ height: 64 }} footer={{ height: 56 }} padding="md">
      <AppShell.Header>
        <Container size="xl" h="100%">
          <Group h="100%" justify="space-between">
            <Title order={1} size="h3">
              Fearless Series Planner
            </Title>
            <Text size="sm" c="dimmed">
              Plan a whole Fearless series, not one game
            </Text>
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Main>
        <Container size="xl">
          <Tabs defaultValue="scout" keepMounted={false}>
            <Tabs.List mb="md">
              <Tabs.Tab value="scout">Scout</Tabs.Tab>
              <Tabs.Tab value="method">Method</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="scout">
              <Text c="dimmed">Scout view</Text>
            </Tabs.Panel>
            <Tabs.Panel value="method">
              <Text c="dimmed">Method</Text>
            </Tabs.Panel>
          </Tabs>
        </Container>
      </AppShell.Main>
      <AppShell.Footer>
        <Container size="xl" h="100%">
          <Group h="100%">
            <Text size="xs" c="dimmed">
              {RIOT_NOTICE}
            </Text>
          </Group>
        </Container>
      </AppShell.Footer>
    </AppShell>
  )
}
