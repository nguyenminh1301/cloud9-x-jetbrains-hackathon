import { Accordion } from '@mantine/core'
import type { ReactNode } from 'react'
import { tokens } from '../theme'

/**
 * A secondary note that stays one line tall until opened: how to read a figure, what a number is measured against.
 * The printed dossier shows the note open (see dossier.css), so the paper never lacks the explanation.
 */
export function Explainer({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Accordion
      variant="unstyled"
      chevronPosition="left"
      // Keep the note in the page, hidden by style only, so print CSS can open it.
      keepMountedMode="display-none"
      styles={{
        control: { padding: '4px 0', fontSize: 12, color: tokens.muted },
        label: { padding: 0 },
        content: { padding: '0 0 4px 22px', fontSize: 12, color: tokens.muted },
      }}
    >
      <Accordion.Item value="note">
        <Accordion.Control>{title}</Accordion.Control>
        <Accordion.Panel className="print-expanded">{children}</Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  )
}
