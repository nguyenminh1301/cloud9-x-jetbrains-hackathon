import i18n from '../i18n'
import type { Locale } from '../i18n'

/** Registers a stub catalogue for a locale synchronously, so a test can switch to it without a lazy import. */
export function addTestCatalogue(locale: Locale, resources: Record<string, unknown>): void {
  i18n.addResourceBundle(locale, 'translation', resources, true, true)
}
