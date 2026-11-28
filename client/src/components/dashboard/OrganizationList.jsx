import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Icon from '../ui/Icon';
import Avatar from '../ui/Avatar';
import DeleteOrganizationModal from './DeleteOrganizationModal';

/** Super admin: table of tenants, with a delete action. */
const OrganizationList = ({ orgs, ownOrgId, emptyText = 'No organizations.' }) => {
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(null); // holds the org object to delete

  if (!orgs.length) return <p className="empty">{emptyText}</p>;

  return (
    <>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Organization</th>
              <th>Admin</th>
              <th>Users</th>
              <th>Created</th>
              <th className="actions"><span className="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {orgs.map(o => (
              <tr key={o.id}>
                <td>
                  <div className="person">
                    <div className="org-icon" style={{ width: 36, height: 36, background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                      <Icon name="building" size={18} />
                    </div>
                    <span className="person-name">{o.name}</span>
                  </div>
                </td>
                <td>
                  {o.admin_email ? (
                    <div className="person">
                      <Avatar name={o.admin_name} email={o.admin_email} />
                      <div>
                        <div>{o.admin_name}</div>
                        <div className="small muted">{o.admin_email}</div>
                      </div>
                    </div>
                  ) : <span className="muted">No admin</span>}
                </td>
                <td>{o.user_count}</td>
                <td className="muted">{new Date(o.created_at).toLocaleDateString()}</td>
                <td className="actions">
                  {o.id !== ownOrgId && (
                    <button className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(o)}>
                      <Icon name="trash" size={14} /> Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {confirmDelete && (
        <DeleteOrganizationModal
          org={confirmDelete}
          onClose={() => setConfirmDelete(null)}
          onSuccess={() => {
            setConfirmDelete(null);
            queryClient.invalidateQueries({ queryKey: ['admin-organizations'] });
            queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
          }}
        />
      )}
    </>
  );
};

export default OrganizationList;
