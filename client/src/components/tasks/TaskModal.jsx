import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import api from '../../api/axios';
import { useToast, apiError } from '../feedback/FeedbackProvider';
import { STATUSES, parseDate, toDateString } from './taskUtils';

/**
 * Create / edit a task. With `statusOnly`, assignees who didn't create the
 * task can only move it between columns (the server enforces the same rule).
 */
const TaskModal = ({ task, statusOnly, initialStatus = 'todo', onClose }) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { register, handleSubmit, control, formState: { errors } } = useForm({
    defaultValues: task
      ? { ...task, assigned_to: task.assigned_to || '', description: task.description || '', due_date: parseDate(task.due_date) }
      : { status: initialStatus, priority: 'medium', due_date: null, assigned_to: '' }
  });

  const { data: members } = useQuery({
    queryKey: ['members'],
    queryFn: async () => (await api.get('/orgs/members')).data,
    enabled: !statusOnly,
  });

  const mutation = useMutation({
    mutationFn: (data) => {
      if (statusOnly) return api.put(`/tasks/${task.id}`, { status: data.status });

      const formData = new FormData();
      formData.append('title', data.title);
      formData.append('description', data.description || '');
      formData.append('status', data.status);
      formData.append('priority', data.priority);
      formData.append('assigned_to', data.assigned_to || '');
      formData.append('due_date', data.due_date ? toDateString(data.due_date) : '');
      for (const file of data.attachments || []) formData.append('attachments', file);

      const config = { headers: { 'Content-Type': 'multipart/form-data' } };
      return task ? api.put(`/tasks/${task.id}`, formData, config) : api.post('/tasks', formData, config);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      toast.success(task ? 'Task updated.' : 'Task created.');
      onClose();
    },
    onError: (err) => toast.error(apiError(err, 'Failed to save task. Please check your inputs and try again.')),
  });

  const statusSelect = (
    <div className="field">
      <label htmlFor="task-status">Status</label>
      <select id="task-status" {...register('status')} className="select">
        {STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
    </div>
  );

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="task-modal-title">
      <div className="modal-card">
        <h2 id="task-modal-title" className="modal-title">
          {statusOnly ? 'Update status' : task ? 'Edit task' : 'Create task'}
        </h2>

        <form onSubmit={handleSubmit(data => mutation.mutate(data))}>
          {statusOnly ? (
            <>
              <p className="task-title" style={{ marginBottom: 16 }}>{task.title}</p>
              {statusSelect}
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="task-title">Title</label>
                <input id="task-title" {...register('title', { required: 'Title is required' })} className="input" autoFocus />
                {errors.title && <p className="form-error">{errors.title.message}</p>}
              </div>

              <div className="field">
                <label htmlFor="task-description">Description</label>
                <textarea id="task-description" {...register('description')} className="textarea" />
              </div>

              <div className="field-row">
                {statusSelect}
                <div className="field">
                  <label htmlFor="task-priority">Priority</label>
                  <select id="task-priority" {...register('priority')} className="select">
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label htmlFor="task-assignee">Assign to</label>
                  <select id="task-assignee" {...register('assigned_to')} className="select">
                    <option value="">Unassigned</option>
                    {members?.map(m => <option key={m.id} value={m.id}>{m.name || m.email}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="task-due">Deadline</label>
                  <Controller
                    control={control}
                    name="due_date"
                    render={({ field }) => (
                      <DatePicker
                        id="task-due"
                        selected={field.value}
                        onChange={(date) => field.onChange(date)}
                        className="input"
                        placeholderText="Select a date"
                        dateFormat="yyyy-MM-dd"
                        minDate={task ? undefined : new Date()}
                        isClearable
                      />
                    )}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="task-files">Attachments (PDF, Excel, images · up to 5)</label>
                <input id="task-files" type="file" multiple accept=".pdf,.xls,.xlsx,.png,.jpg,.jpeg" {...register('attachments')} className="input" />
                {task?.attachments?.length > 0 && <p className="hint">New files are added to the existing ones.</p>}
              </div>
            </>
          )}

          <div className="modal-actions">
            <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving…' : 'Save task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TaskModal;
