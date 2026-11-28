import { useCallback, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useTaskEvents } from '../hooks/useTaskEvents';
import { useClickOutside } from '../hooks/useClickOutside';
import { useToast, useConfirm, apiError } from '../components/feedback/FeedbackProvider';
import Icon from '../components/ui/Icon';
import TaskCard from '../components/tasks/TaskCard';
import TaskModal from '../components/tasks/TaskModal';
import BoardSidePanel from '../components/tasks/BoardSidePanel';
import { STATUSES, canCreate, canEditFully, canEditStatus } from '../components/tasks/taskUtils';
import { usePageTitle } from '../hooks/usePageTitle';

const PRIORITY_FILTERS = [
  { id: '', label: 'All priorities' },
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
];

const BoardPage = () => {
  usePageTitle('Tasks');
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [params] = useSearchParams();
  const search = (params.get('q') || '').trim().toLowerCase();

  const [modal, setModal] = useState(null); // { task?, status? }
  const [dragTask, setDragTask] = useState(null);
  const [dropColumn, setDropColumn] = useState(null);
  const [priority, setPriority] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef(null);
  const closeFilter = useCallback(() => setFilterOpen(false), []);
  useClickOutside(filterRef, closeFilter, filterOpen);

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ['tasks'],
    queryFn: async () => (await api.get('/tasks')).data,
  });

  useTaskEvents();

  const visible = useMemo(() => tasks.filter(t =>
    (!priority || t.priority === priority) &&
    (!mineOnly || t.assigned_to === user.userId) &&
    (!search || [t.title, t.description, t.assigned_to_name, t.assigned_to_email]
      .some(v => v?.toLowerCase().includes(search)))
  ), [tasks, priority, mineOnly, search, user.userId]);

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/tasks/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      toast.success('Task deleted.');
    },
    onError: (err) => toast.error(apiError(err, 'Failed to delete the task.')),
  });

  // Drag a card into another column → update its status (optimistically)
  const moveMutation = useMutation({
    mutationFn: ({ task, status }) => api.put(`/tasks/${task.id}`, { status }),
    onMutate: async ({ task, status }) => {
      await queryClient.cancelQueries({ queryKey: ['tasks'] });
      const previous = queryClient.getQueryData(['tasks']);
      queryClient.setQueryData(['tasks'], list => list.map(t => (t.id === task.id ? { ...t, status } : t)));
      return { previous };
    },
    onError: (err, _vars, context) => {
      queryClient.setQueryData(['tasks'], context.previous);
      toast.error(apiError(err, 'Could not move the task.'));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['tasks'] }),
  });

  const handleDelete = async (task) => {
    const ok = await confirm({
      title: 'Delete task?',
      message: `"${task.title}" and its attachments will be permanently deleted.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (ok) deleteMutation.mutate(task.id);
  };

  const onDrop = (status) => (e) => {
    e.preventDefault();
    setDropColumn(null);
    if (dragTask && dragTask.status !== status) moveMutation.mutate({ task: dragTask, status });
    setDragTask(null);
  };

  const filtersActive = priority || mineOnly;

  return (
    <main className="content">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h1 className="panel-title">Tasks</h1>
            {search && <p className="page-subtitle">Showing results for “{params.get('q')}”</p>}
          </div>
          <span className="spacer" />

          <div className="user-menu" ref={filterRef}>
            <button
              className="icon-btn"
              onClick={() => setFilterOpen(o => !o)}
              aria-label="Filter tasks"
              aria-expanded={filterOpen}
              style={filtersActive ? { color: 'var(--primary)', background: 'var(--primary-soft)' } : undefined}
            >
              <Icon name="filter" />
            </button>
            {filterOpen && (
              <div className="dropdown">
                <div className="dropdown-header"><strong>Filter</strong></div>
                {PRIORITY_FILTERS.map(p => (
                  <button key={p.id} className="dropdown-item" onClick={() => setPriority(p.id)} aria-pressed={priority === p.id}>
                    <span style={{ width: 16 }}>{priority === p.id ? '✓' : ''}</span> {p.label}
                  </button>
                ))}
                <div style={{ borderTop: '1px solid var(--border)', margin: '6px 0' }} />
                <button className="dropdown-item" onClick={() => setMineOnly(m => !m)} aria-pressed={mineOnly}>
                  <span style={{ width: 16 }}>{mineOnly ? '✓' : ''}</span> Assigned to me
                </button>
              </div>
            )}
          </div>

          {canCreate(user) && (
            <button className="btn btn-primary" onClick={() => setModal({ status: 'todo' })}>
              Create Task
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="empty"><div className="spinner" style={{ margin: '0 auto' }} /></div>
        ) : (
          <div className="board">
            {STATUSES.map(status => {
              const columnTasks = visible.filter(t => t.status === status.id);
              const canDropHere = dragTask && dragTask.status !== status.id;
              return (
                <div
                  key={status.id}
                  className={`column${dropColumn === status.id ? ' drop-target' : ''}`}
                  onDragOver={(e) => { if (canDropHere) { e.preventDefault(); setDropColumn(status.id); } }}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropColumn(null); }}
                  onDrop={onDrop(status.id)}
                  aria-label={`${status.label} column`}
                >
                  <div className="column-header">
                    <span>{status.label}<span className="column-count">{columnTasks.length}</span></span>
                    {canCreate(user) && (
                      <button className="round-btn" onClick={() => setModal({ status: status.id })} aria-label={`Add task to ${status.label}`}>
                        <Icon name="plus" size={16} />
                      </button>
                    )}
                  </div>

                  {columnTasks.length === 0 && (
                    <div className="column-empty">{dragTask ? 'Drop here' : 'No tasks'}</div>
                  )}

                  {columnTasks.map(task => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      user={user}
                      dragging={dragTask?.id === task.id}
                      onDragStart={setDragTask}
                      onDragEnd={() => { setDragTask(null); setDropColumn(null); }}
                      onEdit={(t) => setModal({ task: t })}
                      onDelete={handleDelete}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <BoardSidePanel user={user} tasks={tasks} />

      {modal && (
        <TaskModal
          task={modal.task}
          initialStatus={modal.status}
          statusOnly={!!modal.task && canEditStatus(user, modal.task) && !canEditFully(user, modal.task)}
          onClose={() => setModal(null)}
        />
      )}
    </main>
  );
};

export default BoardPage;
