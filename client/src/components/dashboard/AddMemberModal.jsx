import { useState } from 'react';
import api from '../../api/axios';
import { useToast, apiError } from '../feedback/FeedbackProvider';

/** Admin: create a user in the organization, optionally with starter tasks. */
const AddMemberModal = ({ onClose, onCreated }) => {
  const toast = useToast();
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    allottedTasks: '',
    role: 'member'
  });
  const [status, setStatus] = useState({ loading: false, error: null });

  const update = (field) => (e) => setFormData({ ...formData, [field]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ loading: true, error: null });

    // Parse comma separated tasks
    const tasksArray = formData.allottedTasks.split(',').map(t => t.trim()).filter(Boolean);

    try {
      await api.post('/orgs/invite', {
        username: formData.username,
        email: formData.email,
        password: formData.password,
        role: formData.role,
        allottedTasks: tasksArray
      });
      toast.success(`${formData.username} was added${tasksArray.length ? ` with ${tasksArray.length} task(s)` : ''}.`);
      onCreated?.();
      onClose();
    } catch (err) {
      setStatus({ loading: false, error: apiError(err, 'Failed to add member.') });
    }
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="add-member-title">
      <div className="modal-card">
        <h2 id="add-member-title" className="modal-title">Add member</h2>
        <form onSubmit={handleSubmit}>
          <div className="field-row">
            <div className="field">
              <label htmlFor="member-name">Name</label>
              <input id="member-name" type="text" value={formData.username} onChange={update('username')} className="input" required autoFocus />
            </div>
            <div className="field">
              <label htmlFor="member-role">Role</label>
              <select id="member-role" value={formData.role} onChange={update('role')} className="select">
                <option value="member">Member</option>
                <option value="viewer">Viewer</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="member-email">Email</label>
            <input id="member-email" type="email" value={formData.email} onChange={update('email')} className="input" required />
          </div>
          <div className="field">
            <label htmlFor="member-password">Temporary password</label>
            <input id="member-password" type="password" minLength={8} value={formData.password} onChange={update('password')} className="input" required />
            <p className="hint">At least 8 characters. Share it with them securely.</p>
          </div>
          <div className="field">
            <label htmlFor="member-tasks">Starter tasks (comma separated, optional)</label>
            <textarea
              id="member-tasks"
              value={formData.allottedTasks}
              onChange={update('allottedTasks')}
              className="textarea"
              placeholder="e.g. Design dashboard, Write docs"
            />
          </div>
          {status.error && <p className="form-error">{status.error}</p>}
          <div className="modal-actions">
            <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={status.loading}>
              {status.loading ? 'Adding…' : 'Add member'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddMemberModal;
