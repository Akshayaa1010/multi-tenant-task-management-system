import { useState } from 'react';
import api from '../../api/axios';
import { useToast, apiError } from '../feedback/FeedbackProvider';

/**
 * Confirms and executes permanent deletion of an organization.
 * The user has to type the organization's name to enable the button.
 */
const DeleteOrganizationModal = ({ org, onClose, onSuccess }) => {
  const toast = useToast();
  const [status, setStatus] = useState({ loading: false, error: null });
  const [confirmed, setConfirmed] = useState('');

  const handleDelete = async () => {
    setStatus({ loading: true, error: null });
    try {
      await api.delete(`/admin/organizations/${org.id}`);
      toast.success(`"${org.name}" was deleted.`);
      onSuccess();
    } catch (err) {
      setStatus({ loading: false, error: apiError(err, 'Deletion failed. Please try again.') });
    }
  };

  const isConfirmed = confirmed.trim() === org.name;
  const users = Number(org.user_count);

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="delete-org-title">
      <div className="modal-card narrow">
        <h2 id="delete-org-title" className="modal-title" style={{ color: 'var(--red)' }}>Delete organization</h2>

        <p className="soft" style={{ marginBottom: 20 }}>
          This permanently deletes <strong>{org.name}</strong>, its {users} user{users !== 1 ? 's' : ''},
          all their tasks and all audit logs. <strong>This cannot be undone.</strong>
        </p>

        <div className="field">
          <label htmlFor="delete-confirm-input">
            Type <strong>{org.name}</strong> to confirm
          </label>
          <input
            id="delete-confirm-input"
            type="text"
            value={confirmed}
            onChange={e => setConfirmed(e.target.value)}
            placeholder={org.name}
            className="input"
            autoFocus
          />
        </div>

        {status.error && <p className="form-error">{status.error}</p>}

        <div className="modal-actions">
          <button onClick={onClose} disabled={status.loading} className="btn btn-secondary">Cancel</button>
          <button onClick={handleDelete} disabled={!isConfirmed || status.loading} className="btn btn-danger">
            {status.loading ? 'Deleting…' : 'Delete permanently'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeleteOrganizationModal;
