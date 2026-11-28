import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast, useConfirm, apiError } from '../components/feedback/FeedbackProvider';
import Icon from '../components/ui/Icon';
import Avatar from '../components/ui/Avatar';
import { Tile } from '../components/tasks/BoardSidePanel';
import AddMemberModal from '../components/dashboard/AddMemberModal';
import EditMemberModal from '../components/dashboard/EditMemberModal';
import { usePageTitle } from '../hooks/usePageTitle';

const ROLE_TAG = { super_admin: 'tag-pink', admin: 'tag-violet', member: 'tag-blue', viewer: 'tag-gray' };

/** Admin: list, add, edit and remove the organization's users. */
const MembersPage = () => {
  usePageTitle('Members');
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [params] = useSearchParams();
  const search = (params.get('q') || '').trim().toLowerCase();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);

  const { data: members = [], isLoading } = useQuery({
    queryKey: ['members'],
    queryFn: async () => (await api.get('/orgs/members')).data,
  });

  const visible = useMemo(() => members.filter(m =>
    !search || [m.name, m.email, m.role].some(v => v?.toLowerCase().includes(search))
  ), [members, search]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['members'] });
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
  };

  const handleDelete = async (member) => {
    const ok = await confirm({
      title: `Remove ${member.name || member.email}?`,
      message: 'Tasks assigned to them become unassigned. Tasks they created are kept.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;

    try {
      await api.delete(`/orgs/members/${member.id}`);
      toast.success(`${member.name || member.email} was removed.`);
      refresh();
    } catch (err) {
      toast.error(apiError(err, 'Failed to delete user.'));
    }
  };

  const count = (role) => members.filter(m => m.role === role).length;

  return (
    <main className="content">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h1 className="panel-title">Members</h1>
            <p className="page-subtitle">People in {user.orgName}</p>
          </div>
          <span className="spacer" />
          <button className="btn btn-primary" onClick={() => setAdding(true)}>Add Member</button>
        </div>

        {isLoading ? (
          <div className="empty"><div className="spinner" style={{ margin: '0 auto' }} /></div>
        ) : visible.length === 0 ? (
          <p className="empty">{search ? 'No members match your search.' : 'No members yet.'}</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Joined</th>
                  <th className="actions"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map(m => (
                  <tr key={m.id}>
                    <td>
                      <div className="person">
                        <Avatar name={m.name} email={m.email} size="lg" />
                        <div>
                          <div className="person-name">{m.name || '—'}{m.id === user.userId && <span className="muted"> (you)</span>}</div>
                          <div className="small muted">{m.email}</div>
                        </div>
                      </div>
                    </td>
                    <td><span className={`tag ${ROLE_TAG[m.role] || 'tag-gray'}`}>{m.role.replace('_', ' ')}</span></td>
                    <td className="muted">{new Date(m.created_at).toLocaleDateString()}</td>
                    <td className="actions">
                      {m.role !== 'super_admin' && (
                        <>
                          <button className="icon-btn" onClick={() => setEditing(m)} aria-label={`Edit ${m.name || m.email}`} title="Edit">
                            <Icon name="edit" size={18} />
                          </button>
                          {m.id !== user.userId && (
                            <button className="icon-btn" style={{ color: 'var(--red)' }} onClick={() => handleDelete(m)} aria-label={`Remove ${m.name || m.email}`} title="Remove">
                              <Icon name="trash" size={18} />
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <aside className="side-panel">
        <section className="panel">
          <h2 className="section-title" style={{ marginBottom: 14 }}>Team</h2>
          <div className="tiles">
            <Tile label="Total" value={members.length} color="blue" />
            <Tile label="Admins" value={count('admin')} color="orange" />
            <Tile label="Members" value={count('member')} color="pink" />
            <Tile label="Viewers" value={count('viewer')} color="violet" />
          </div>
          <p className="hint" style={{ marginTop: 16 }}>
            Admins manage members and see every task. Members create tasks and update the ones assigned to them. Viewers are read-only.
          </p>
        </section>
      </aside>

      {adding && <AddMemberModal onClose={() => setAdding(false)} onCreated={refresh} />}
      {editing && <EditMemberModal member={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </main>
  );
};

export default MembersPage;
