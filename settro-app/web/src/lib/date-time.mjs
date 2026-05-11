/**
 * @typedef {string | Date} DateLike
 */

/**
 * @param {Intl.DateTimeFormatOptions} options
 * @param {string | null | undefined} timeZone
 * @returns {Intl.DateTimeFormatOptions}
 */
function withTimeZone(options, timeZone) {
  if (!timeZone) {
    return options;
  }

  return {
    ...options,
    timeZone,
  };
}

/**
 * @param {DateLike} date
 * @param {string | null | undefined} [timeZone]
 * @returns {string}
 */
export function formatDate(date, timeZone) {
  return new Intl.DateTimeFormat(
    "en-US",
    withTimeZone(
      {
        month: "short",
        day: "numeric",
        year: "numeric",
      },
      timeZone
    )
  ).format(new Date(date));
}

/**
 * @param {DateLike} date
 * @param {string | null | undefined} [timeZone]
 * @returns {string}
 */
export function formatTime(date, timeZone) {
  return new Intl.DateTimeFormat(
    "en-US",
    withTimeZone(
      {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      },
      timeZone
    )
  ).format(new Date(date));
}

/**
 * @param {DateLike} date
 * @param {string | null | undefined} [timeZone]
 * @returns {string}
 */
export function formatDateTime(date, timeZone) {
  return new Intl.DateTimeFormat(
    "en-US",
    withTimeZone(
      {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      },
      timeZone
    )
  ).format(new Date(date));
}

/**
 * @param {DateLike} date
 * @param {string | null | undefined} [timeZone]
 * @returns {string}
 */
export function formatRelativeTime(date, timeZone) {
  const now = new Date();
  const then = new Date(date);
  const diffMs = now.getTime() - then.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;

  return formatDate(date, timeZone);
}
