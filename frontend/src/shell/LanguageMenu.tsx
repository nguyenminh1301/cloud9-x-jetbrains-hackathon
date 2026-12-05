import { Menu, UnstyledButton } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { LOCALES, LOCALE_NAMES, setLocale, type Locale } from '../i18n'
import { GlobeIcon } from './icons'

/** The interface language: a globe and the current language's name, opening the list of all six. */
export function LanguageMenu() {
  const { t, i18n } = useTranslation()
  const current = (LOCALES.find((locale) => locale === i18n.language) ?? 'en') as Locale
  return (
    <Menu position="top-start" width={200}>
      <Menu.Target>
        <UnstyledButton aria-label={`${t('nav.language')}: ${LOCALE_NAMES[current]}`} px={8} py={6} fz="sm" c="dimmed" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <GlobeIcon />
          {LOCALE_NAMES[current]}
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        {LOCALES.map((locale) => (
          <Menu.Item key={locale} lang={locale} fw={locale === current ? 600 : 400} onClick={() => setLocale(locale)}>
            {LOCALE_NAMES[locale]}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}
