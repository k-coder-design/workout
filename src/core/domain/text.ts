import { DomainError } from './errors'

/**
 * The search form of a name (W11): lowercase, ё → е, runs of spaces collapsed.
 * The same for English and Russian, so "Тяга" finds "тяга" and "ЁЛКА" finds "елка".
 */
export function searchKey(text: string): string {
  return text.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim()
}

/** Trimmed text, or null when empty (docs/DATA_MODEL.md conventions). */
export function cleanText(value: string | null | undefined, field: string, maxLength: number): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') throw new DomainError('VALIDATION', `${field} must be text`)
  const text = value.trim()
  if (text.length > maxLength) throw new DomainError('VALIDATION', `${field} is too long (at most ${maxLength} characters)`)
  return text === '' ? null : text
}

/** Like cleanText, but the field must not be empty; inner runs of spaces become one. */
export function requiredName(value: string, field: string, maxLength: number): string {
  const text = cleanText(typeof value === 'string' ? value.replace(/\s+/g, ' ') : value, field, maxLength)
  if (text === null) throw new DomainError('VALIDATION', `${field} is required`)
  return text
}

/** An https:// address (W10: links open outside the app). */
export function httpsUrl(value: string): string {
  const text = typeof value === 'string' ? value.trim() : ''
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new DomainError('VALIDATION', `"${text}" is not a web address`)
  }
  if (url.protocol !== 'https:') throw new DomainError('VALIDATION', 'Links must start with https://')
  if (text.length > 2000) throw new DomainError('VALIDATION', 'The link is too long')
  return url.href
}
