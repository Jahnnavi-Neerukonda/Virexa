/**
 * Virexa Healthcare Utility - Formatters Module
 */

/**
 * Format ISO date string into readable date (e.g., "Aug 10, 2026").
 */
export function formatDateReadable(dateString) {
  if (!dateString) return 'N/A';
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch (e) {
    return dateString;
  }
}

/**
 * Truncate text string with ellipsis.
 */
export function truncateText(text, maxLength = 100) {
  if (!text || typeof text !== 'string') return '';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
}

/**
 * Format vital sign status badge color.
 */
export function getVitalStatusColor(status) {
  switch (status) {
    case 'Normal':
      return 'badge-emerald';
    case 'High':
    case 'Low':
    case 'Flagged':
      return 'badge-amber';
    default:
      return 'badge-cyan';
  }
}
