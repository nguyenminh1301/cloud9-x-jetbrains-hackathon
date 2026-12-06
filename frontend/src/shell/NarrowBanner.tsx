import { Button, Group, Text } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

const KEY = 'fsp.narrowBannerDismissed'

const wasDismissed = () => {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Warns on screens narrower than 900 pixels that the app is built for a desktop browser; dismissal lasts the session. */
export function NarrowBanner() {
  const { t } = useTranslation()
  const narrow = useMediaQuery('(max-width: 899px)')
  const [dismissed, setDismissed] = useState(wasDismissed)
  if (!narrow || dismissed) return null
  const dismiss = () => {
    try {
      sessionStorage.setItem(KEY, '1')
    } catch {
      // The banner just returns on the next visit when storage is blocked.
    }
    setDismissed(true)
  }
  return (
    <Group role="status" className="narrow-banner" gap="sm" px={16} py={8} wrap="nowrap" style={{ width: '100%', background: '#2b2410', borderBottom: '1px solid #6b5416' }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d29922" strokeWidth="2" aria-hidden="true">
        <path d="M12 3 2 20h20z" />
        <path d="M12 10v4M12 17h.01" />
      </svg>
      <Text fz="sm" style={{ flex: 1 }}>
        {t('banner.narrow')}
      </Text>
      <Button variant="subtle" color="gray" size="compact-sm" onClick={dismiss}>
        {t('banner.dismiss')}
      </Button>
    </Group>
  )
}
