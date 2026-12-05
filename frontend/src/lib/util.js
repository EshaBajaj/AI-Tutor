export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const fmtWhen = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });

export function greetingFor(name, hour = new Date().getHours()) {
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  return `Good ${part}${name ? `, ${name}` : ''}`;
}
