import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import Avatar from '../components/ui/Avatar';
import { usePageTitle } from '../hooks/usePageTitle';

const PAGE_SIZE = 15;

const tagFor = (type = '') =>
  type.includes('FAILURE') || type.includes('DELETED') ? 'tag-red'
    : type.includes('CREATED') || type.includes('SUCCESS') || type.includes('COMPLETED') ? 'tag-green'
      : type.includes('ROLE') || type.includes('ASSIGNED') ? 'tag-violet'
        : 'tag-blue';

const fmt = (d) => new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Admin: the organization's audit trail. */
const AuditPage = () => {
  usePageTitle('Audit log');
  const { user } = useAuth();
  const [page, setPage] = useState(0);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['audit', page],
    queryFn: async () => (await api.get(`/audit?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`)).data,
  });

  return (
    <main className="content single">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h1 className="panel-title">Audit log</h1>
            <p className="page-subtitle">Every sign-in, task change and member change in {user.orgName}</p>
          </div>
        </div>

        {isLoading ? (
          <div className="empty"><div className="spinner" style={{ margin: '0 auto' }} /></div>
        ) : logs.length === 0 ? (
          <p className="empty">No activity recorded{page ? ' on this page' : ' yet'}.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Event</th>
                  <th>Details</th>
                  <th>IP address</th>
                </tr>
              </thead>
              <tbody>
                {logs.map(log => (
                  <tr key={log.id}>
                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmt(log.created_at)}</td>
                    <td>
                      {log.actor_email ? (
                        <div className="person">
                          <Avatar name={log.actor_name} email={log.actor_email} />
                          <div>
                            <div className="person-name">{log.actor_name}</div>
                            <div className="small muted">{log.actor_email}</div>
                          </div>
                        </div>
                      ) : <span className="muted">System</span>}
                    </td>
                    <td>
                      <span className={`tag ${tagFor(log.action_type)}`}>
                        {(log.action_type || log.action).replace(/[._]/g, ' ').toLowerCase()}
                      </span>
                    </td>
                    <td className="soft">{log.description || '—'}</td>
                    <td className="mono small muted">{log.ip_address || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination">
          <button className="btn btn-secondary btn-sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}>
            Previous
          </button>
          <span className="muted">Page {page + 1}</span>
          <button className="btn btn-secondary btn-sm" onClick={() => setPage(p => p + 1)} disabled={logs.length < PAGE_SIZE}>
            Next
          </button>
        </div>
      </section>
    </main>
  );
};

export default AuditPage;
