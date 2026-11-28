// Initials avatar with a stable colour per person.
const COLORS = ['#7048e8', '#2f6fed', '#f0841f', '#d4389f', '#12a46b', '#0ea5b7', '#b45309', '#6366f1'];

const initials = (text = '?') => {
  const words = text.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((words[0]?.[0] || '?') + (words[1]?.[0] || '')).toUpperCase();
};

const colorFor = (text = '') => {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
};

const Avatar = ({ name, email, size, title }) => {
  const label = name || email || '?';
  return (
    <span
      className={`avatar${size === 'lg' ? ' avatar-lg' : ''}`}
      style={{ background: colorFor(email || label) }}
      title={title || label}
    >
      {initials(label)}
    </span>
  );
};

export default Avatar;
