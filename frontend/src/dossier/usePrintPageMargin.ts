import { useEffect } from 'react'

/**
 * A page rule cannot be limited to one screen from the stylesheet, so the dossier adds its margin to the document
 * only while it is open. Printing Scout, Plan or the board keeps the browser's own margins.
 */
export const PRINT_PAGE_MARGIN_RULE = '@page { margin: 12mm }'

export function usePrintPageMargin() {
  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = PRINT_PAGE_MARGIN_RULE
    document.head.append(style)
    return () => style.remove()
  }, [])
}
