import { useTranslation } from 'react-i18next'
import { PageHeader } from '../shell/PageHeader'

/** The page a new visitor lands on. */
export function StartView() {
  const { t } = useTranslation()
  return <PageHeader title={t('start.title')} subtitle="" />
}
