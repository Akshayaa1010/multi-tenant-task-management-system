// Mirrors the server's rules in server/routes/tasks.js
export const isOrgAdmin = (user) => user?.role === 'admin' || user?.role === 'super_admin';
export const canCreate = (user) => isOrgAdmin(user) || user?.role === 'member';
export const canEditFully = (user, task) =>
  isOrgAdmin(user) || (user?.role === 'member' && task.created_by === user.userId);
export const canEditStatus = (user, task) =>
  canEditFully(user, task) || (user?.role === 'member' && task.assigned_to === user.userId);

export const STATUSES = [
  { id: 'todo', label: 'To Do' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'done', label: 'Done' },
];

export const PRIORITY_TAG = { high: 'tag-pink', medium: 'tag-orange', low: 'tag-blue' };

/** 'YYYY-MM-DD' → local Date (avoids the UTC off-by-one of new Date('YYYY-MM-DD')). */
export const parseDate = (value) => (value ? new Date(`${value}T00:00:00`) : null);

export const toDateString = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const isOverdue = (task) => {
  if (!task.due_date || task.status === 'done') return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parseDate(task.due_date) < today;
};

export const formatDue = (value) =>
  parseDate(value)?.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
