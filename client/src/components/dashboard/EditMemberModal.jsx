import { useState } from 'react';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useToast, apiError } from '../feedback/FeedbackProvider';

/** Admin: change a member's name, email or role. */
const EditMemberModal = ({ member, onClose, onSaved }) => {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const isSelf = currentUser?.userId === member.id;

  const [formData, setFormData] = useState({
    name: member.name || '',
    email: member.email || '',
    role: member.role
  });
  const [status, setStatus] = useState({ loading: false, error: null });

  const update = (field) => (e) => setFormData({ ...formData, [field]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ loading: true, error: null });
    try {
      await api.patch(`/orgs/members/${member.id}`, formData);
      toast.success('Member updated.');
      onSaved?.();
      onClose();
    } catch (err) {
      setStatus({ loading: false, error: apiError(err, 'Update failed.') });
    }
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="edit-member-title">
      <div className="modal-card narrow">
        <h2 id="edit-member-title" className="modal-title">Edit member</h2>
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="edit-name">Full name</label>
            <input id="edit-name" type="text" value={formData.name} onChange={update('name')} className="input" required autoFocus />
          </div>
          <div className="field">
            <label htmlFor="edit-email">Email</label>
            <input id="edit-email" type="email" value={formData.email} onChange={update('email')} className="input" required />
          </div>
          <div className="field">
            <label htmlFor="edit-role">Role</label>
            <select id="edit-role" value={formData.role} onChange={update('role')} className="select" disabled={isSelf}>
              <option value="member">Member</option>
              <option value="viewer">Viewer</option>
              <option value="admin">Admin</option>
            </select>
            {isSelf && <p className="hint">You can&apos;t change your own role.</p>}
          </div>
          {status.error && <p className="form-error">{status.error}</p>}
          <div className="modal-actions">
            <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={status.loading}>
              {status.loading ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EditMemberModal;
